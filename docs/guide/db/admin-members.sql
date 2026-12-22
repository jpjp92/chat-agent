-- ============================================================================
-- 관리용 뷰 — 회원 목록·익명 계정 요약·하루 사용량 (12-22)
--
-- member-quota.sql 다음에 실행. 앱은 쓰지 않는다 — SQL Editor 에서만 본다. 여러 번 실행해도 안전(create or replace).
--
-- 🔴 public 스키마에 두지 않는 이유: public 은 Supabase API(PostgREST)로 노출된다. auth.users(이메일)를 조인한
--    뷰가 public 에 있으면 anon·authenticated 가 읽을 수 있게 될 수 있다(Supabase 보안 검사 'auth_users_exposed').
--    → 노출 안 되는 admin 스키마 + 사용 권한을 postgres 외에 모두 회수. Dashboard → API → Exposed schemas 에 admin 을 넣지 말 것.
--
-- 보기:  select * from admin.members;          -- 정식 회원, 최근 대화 순
--        select * from admin.anon_summary;     -- 익명 계정 수·활동
--        select * from admin.usage_daily;      -- 최근 14일 계열별 사용량(KST)
-- ============================================================================

create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;


-- ── 정식 회원 ───────────────────────────────────────────────────────────────
create or replace view admin.members as
select u.email,
       coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb)          as providers,
       p.display_name,
       p.plan,
       (u.created_at      at time zone 'Asia/Seoul')::timestamp(0)         as created_kst,
       (u.last_sign_in_at at time zone 'Asia/Seoul')::timestamp(0)         as last_sign_in_kst,
       s.chats,
       (s.last_chat at time zone 'Asia/Seoul')::timestamp(0)               as last_chat_kst,
       m.questions,
       m.questions_30d,
       coalesce(q.gpt_today, 0)                                            as gpt_today,
       coalesce(q.gemini_today, 0)                                         as gemini_today,
       u.id
  from auth.users u
  join public.profiles p on p.id = u.id and p.is_guest = false
  left join lateral (
    select count(*) as chats, max(cs.updated_at) as last_chat
      from public.chat_sessions cs where cs.user_id = u.id
  ) s on true
  left join lateral (
    select count(*)                                                        as questions,
           count(*) filter (where cm.created_at > now() - interval '30 days') as questions_30d
      from public.chat_sessions cs
      join public.chat_messages cm on cm.session_id = cs.id and cm.role = 'user'
     where cs.user_id = u.id
  ) m on true
  left join lateral (
    select sum(c.calls) filter (where c.family = 'gpt')    as gpt_today,
           sum(c.calls) filter (where c.family = 'gemini') as gemini_today
      from public.chat_usage c
     where c.user_id = u.id and c.day = (now() at time zone 'Asia/Seoul')::date
  ) q on true
 order by s.last_chat desc nulls last;


-- ── 익명 계정 요약 ──────────────────────────────────────────────────────────
create or replace view admin.anon_summary as
select count(*)                                                                as total,
       count(*) filter (where u.last_sign_in_at > now() - interval '7 days')   as signin_7d,
       count(*) filter (where u.last_sign_in_at > now() - interval '30 days')  as signin_30d,
       count(*) filter (where exists (select 1 from public.chat_sessions cs where cs.user_id = u.id)) as with_chats,
       (min(u.created_at) at time zone 'Asia/Seoul')::timestamp(0)             as oldest_kst
  from auth.users u
 where u.is_anonymous;


-- ── 하루 사용량(최근 14일) ──────────────────────────────────────────────────
create or replace view admin.usage_daily as
select c.day,
       c.family,
       count(distinct c.user_id)                                as users,
       sum(c.calls)                                             as calls,
       sum(c.calls) filter (where p.plan = 'free')              as free_calls,
       sum(c.calls) filter (where p.plan = 'pro')               as pro_calls
  from public.chat_usage c
  join public.profiles p on p.id = c.user_id
 where c.day > (now() at time zone 'Asia/Seoul')::date - 14
 group by c.day, c.family
 order by c.day desc, c.family;


revoke all on all tables in schema admin from public, anon, authenticated;


-- ── 적용 후 확인 ────────────────────────────────────────────────────────────
-- select * from admin.members;
-- 노출 안 되는지(아무 회원 토큰으로 REST 호출): GET /rest/v1/members  →  404 또는 406(스키마 없음)
-- 권한: select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'admin';
--       -- postgres(소유자)만 나와야 한다
