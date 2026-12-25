-- ============================================================================
-- 대시보드용 뷰 — 하루 요약·비용·한도 압박·저장 용량 (12-25)
--
-- admin-members.sql · member-quota.sql · aux-quota.sql · model-usage.sql 다음에 실행. 읽기만 하는 뷰라 데이터는 바뀌지 않는다.
-- 여러 번 실행해도 안전. 앱은 쓰지 않는다 — 배포와 순서 없음.
--
-- 🔴 숫자만 — 이메일·이름·계정 id·대화·파일 이름을 넣지 않는다(나중에 모니터링 화면에 그대로 연결할 수 있게).
--    API 로 노출되지 않는 admin 스키마에 두고 권한을 회수한다(이유는 admin-members.sql 머리말).
-- 🔒 한도 값과 단가는 여기에 없다 — 한도는 비율로만 보이고, 단가는 저장소 밖 SQL 이 만든 admin.model_cost_daily 에서 온다.
--
-- 보기:  select * from admin.daily_overview;     -- 최근 90일, 하루 한 줄
--        select * from admin.cost_overview;      -- 날짜 × 환경
--        select * from admin.quota_pressure;     -- 최근 30일, 날짜 × 등급 × 종류
--        select * from admin.storage_overview;   -- 지금 크기
-- ============================================================================

create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;


-- ── 하루 요약(회원만) ───────────────────────────────────────────────────────
-- 남아 있는 대화로 센다 — 대화를 지우면 지난 날짜의 숫자도 줄어든다. 조용한 날도 0 으로 한 줄.
create or replace view admin.daily_overview as
with today as (select (now() at time zone 'Asia/Seoul')::date as d),
days as (select generate_series(d - 89, d, interval '1 day')::date as day from today),
since as (select (d - 89)::timestamp at time zone 'Asia/Seoul' as t from today),
msg as (
  select (m.created_at at time zone 'Asia/Seoul')::date as day, s.user_id, m.role, m.end_state,
         jsonb_typeof(m.grounding_sources) = 'array' and m.grounding_sources <> '[]'::jsonb as sourced
    from public.chat_messages m
    join public.chat_sessions s on s.id = m.session_id
    join public.profiles p on p.id = s.user_id and p.is_guest = false
   where m.created_at >= (select t from since)
), per_day as (
  select day,
         count(distinct user_id) filter (where role = 'user')                as active_members,
         count(*) filter (where role = 'user')                               as questions,
         count(*) filter (where role = 'assistant')                          as answers,
         count(*) filter (where role = 'assistant' and sourced)              as answers_sourced,
         count(*) filter (where role = 'assistant' and end_state = 'stopped') as cut_stopped,  -- 사용자가 멈춤
         count(*) filter (where role = 'assistant' and end_state = 'length')  as cut_length,   -- 길이 상한
         count(*) filter (where role = 'assistant' and end_state = 'filter')  as cut_filter,   -- 공급자 필터
         count(*) filter (where role = 'assistant' and end_state = 'stream')  as cut_stream    -- 연결 끊김
    from msg group by day
), chats as (
  select (s.created_at at time zone 'Asia/Seoul')::date as day, count(*) as new_chats
    from public.chat_sessions s join public.profiles p on p.id = s.user_id and p.is_guest = false
   where s.created_at >= (select t from since) group by 1
)
select d.day,
       coalesce(x.active_members, 0) as active_members,
       coalesce(c.new_chats, 0)      as new_chats,
       coalesce(x.questions, 0)      as questions,
       coalesce(x.answers, 0)        as answers,
       round(100.0 * x.answers_sourced / nullif(x.answers, 0), 1) as sourced_pct,  -- 답이 없는 날은 null
       coalesce(x.cut_stopped, 0)    as cut_stopped,
       coalesce(x.cut_length, 0)     as cut_length,
       coalesce(x.cut_filter, 0)     as cut_filter,
       coalesce(x.cut_stream, 0)     as cut_stream
  from days d left join per_day x on x.day = d.day left join chats c on c.day = d.day
 order by d.day desc;


-- ── 비용(달러, 세금 전) ─────────────────────────────────────────────────────
-- 단가 뷰(admin.model_cost_daily)가 없는 DB 에서는 이것만 건너뛴다.
-- 공급자 콘솔과 맞출 때는 env 를 가르지 말고 합친다 — 로컬·Preview 도 같은 키를 쓴다. 콘솔 날짜는 KST 가 아니다.
do $do$ begin
  if to_regclass('admin.model_cost_daily') is null then
    raise notice 'admin.model_cost_daily 가 없어 cost_overview 를 건너뜀';
    return;
  end if;
  execute $view$
    create or replace view admin.cost_overview as
    select day, env,
           sum(calls)                                                        as calls,
           coalesce(sum(token_usd + search_usd), 0)                          as usd,
           coalesce(sum(token_usd), 0)                                       as token_usd,
           coalesce(sum(search_usd), 0)                                      as search_usd,
           coalesce(sum(token_usd + search_usd) filter (where provider = 'openai'), 0) as openai_usd,
           coalesce(sum(token_usd + search_usd) filter (where provider = 'gemini'), 0) as gemini_usd,
           coalesce(sum(calls) filter (where key_kind = 'free'), 0)          as free_key_calls,
           round(100.0 * sum(rate_limited) filter (where key_kind = 'paid') / nullif(sum(calls) filter (where key_kind = 'paid'), 0), 1) as paid_429_pct,
           round(100.0 * sum(errors) / nullif(sum(calls), 0), 1)             as error_pct,
           round(100.0 * sum(unmetered) / nullif(sum(calls), 0), 1)          as unmetered_pct,   -- 5 를 넘으면 실제보다 적게 나온다
           coalesce(sum(calls) filter (where token_usd is null), 0)          as unpriced_calls   -- 0 이 아니면 단가표에 없는 모델이 있다
      from admin.model_cost_daily
     group by day, env
     order by day desc, env
  $view$;
end $do$;


-- ── 한도 압박 ───────────────────────────────────────────────────────────────
-- 하루 한도의 80% 를 넘긴 사람·다 쓴 사람 수. admin·무제한은 없다. 지난 날짜도 **지금** 한도로 잰다.
create or replace view admin.quota_pressure as
with used as (
  select user_id, day, 'chat_' || family as kind, calls from public.chat_usage
  union all
  select user_id, day, kind, calls from public.aux_usage
)
select u.day, p.plan, u.kind,
       count(*)                                                    as members,
       count(*) filter (where u.calls >= l.daily_limit * 0.8)      as near_limit,   -- 다 쓴 사람 포함
       count(*) filter (where u.calls >= l.daily_limit)            as at_limit,
       round(max(100.0 * u.calls / nullif(l.daily_limit, 0)))::int as max_pct
  from used u
  join public.profiles p on p.id = u.user_id and p.is_guest = false and p.plan <> 'admin'
  join public.plan_limits l on l.plan = p.plan and l.kind = u.kind and l.daily_limit is not null
 where u.day > (now() at time zone 'Asia/Seoul')::date - 30 and u.calls > 0
 group by u.day, p.plan, u.kind
 order by u.day desc, max_pct desc nulls last;


-- ── 저장 용량 ───────────────────────────────────────────────────────────────
-- 표의 items 는 통계 어림값이다(정확한 행 수를 세려면 표를 다 읽어야 한다). 작은 표는 수십 행 어긋날 수 있다(url_cache 실제 65 · 통계 42).
-- 맞추려면 `analyze public.<표>;` — 데이터는 바뀌지 않는다. 크기(bytes)는 정확하다. pg_class.reltuples 는 쓰지 않는다 —
-- 작은 표는 분석 전이라 -1 로 남아 있다(12-25 운영에서 url_cache 65행이 0 으로 보였다).
create or replace view admin.storage_overview as
with sizes as (
  select 1 as ord, 'database' as area, 'total' as name, null::bigint as items, pg_database_size(current_database()) as bytes
  union all
  select 2, 'files', 'total', count(*), coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o
  union all
  select 3, 'bucket', o.bucket_id, count(*), coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o group by o.bucket_id
  union all
  select 4, 'table', c.relname::text, st.n_live_tup, pg_total_relation_size(c.oid)
    from pg_class c left join pg_stat_all_tables st on st.relid = c.oid
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
)
select area, name, items, bytes, pg_size_pretty(bytes) as size from sizes order by ord, bytes desc;


revoke all on all tables in schema admin from public, anon, authenticated;


-- ── 적용 후 확인 ────────────────────────────────────────────────────────────
select 'daily_overview' as view, count(*) as rows from admin.daily_overview       -- 90
union all select 'quota_pressure', count(*) from admin.quota_pressure
union all select 'storage_overview', count(*) from admin.storage_overview
union all select case when to_regclass('admin.cost_overview') is null then 'cost_overview (없음 — 단가 뷰 먼저)' else 'cost_overview' end, null;
