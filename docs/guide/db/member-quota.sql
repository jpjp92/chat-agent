-- ============================================================================
-- 델타 — 회원 등급·모델 계열별 하루 한도 (PLAN_MEMBERS_ONLY_261222)
--
-- aux-quota.sql 다음에 실행. 🔴 **앱 배포보다 먼저.** 여러 번 실행해도 안전(if not exists · create or replace).
--
-- 무엇:
--   §1 profiles.plan        — free(기본) · pro · admin. 사용자는 못 바꾼다(컬럼 GRANT — auth-mvp-guest-limit.sql §2 그대로)
--   §2 plan_limits          — 등급 × 종류 → 하루 횟수(null = 무제한). 🔒 **값은 이 파일에 없다** — 공개 저장소라
--                              숫자는 저장소 밖에서 넣는다(insert … on conflict do update). 값이 없으면 RPC 가 'unconfigured'
--   §3 chat_usage           — 사용자 · 날짜(KST) · 계열(gpt·gemini) · 횟수
--   §4 consume_chat_quota   — 확인·차감을 한 문장으로(원자적 조건부 upsert). admin 은 세지 않는다
--   §5 refund_chat_quota    — 서버 오류로 답을 못 받은 턴 되돌리기. **service_role 만** 부른다(사용자가 직접 불러 한도를 되돌리지 못하게)
--   §6 get_chat_quota       — 오늘 남은 횟수(계정 메뉴)
--   §7 consume_aux_quota    — 보조 라우트 한도를 회원에게도(등급별, plan_limits 의 fetch_url·drug_image·showtimes·title)
--
-- 위협 모델은 tts-quota.sql·aux-quota.sql 과 같다: 테이블은 RLS on·정책 없음, 함수는 security definer·search_path 비움,
--   종류는 화이트리스트, 판정에 쓰는 is_guest·plan 은 사용자가 못 쓰는 컬럼.
-- ============================================================================


-- ── §1. 등급 ────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists plan text not null default 'free';
do $$ begin
  alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'pro', 'admin'));
exception when duplicate_object then null; end $$;

-- 사용자가 고칠 수 있는 컬럼은 이름·아바타뿐 — plan 이 새로 생겨도 열리지 않게 다시 못박는다
revoke update on public.profiles from authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
-- 등급 지정(관리자, SQL Editor): update public.profiles set plan = 'pro' where id = '<uuid>';


-- ── §2. 한도 값 ─────────────────────────────────────────────────────────────
create table if not exists public.plan_limits (
  plan text not null check (plan in ('free', 'pro', 'admin')),
  kind text not null check (kind in ('chat_gpt', 'chat_gemini', 'fetch_url', 'drug_image', 'showtimes', 'title')),
  daily_limit integer check (daily_limit is null or daily_limit >= 0),  -- null = 무제한
  updated_at timestamptz not null default now(),
  primary key (plan, kind)
);
-- 12-25 'title'(대화 제목 생성) 추가 — 이미 있는 표에도
alter table public.plan_limits drop constraint if exists plan_limits_kind_check;
alter table public.plan_limits add constraint plan_limits_kind_check
  check (kind in ('chat_gpt', 'chat_gemini', 'fetch_url', 'drug_image', 'showtimes', 'title'));
alter table public.plan_limits enable row level security;
revoke all on public.plan_limits from anon, authenticated;
-- 값 넣기(저장소 밖 SQL): insert into public.plan_limits (plan, kind, daily_limit) values ('free','chat_gpt', <n>), …
--   on conflict (plan, kind) do update set daily_limit = excluded.daily_limit, updated_at = now();


-- ── §3. 채팅 사용량 ─────────────────────────────────────────────────────────
create table if not exists public.chat_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  family text not null check (family in ('gpt', 'gemini')),
  calls integer not null default 0 check (calls >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day, family)
);
alter table public.chat_usage enable row level security;
revoke all on public.chat_usage from anon, authenticated;


-- ── §4. 채팅 한 턴 차감 ─────────────────────────────────────────────────────
-- 반환: { allowed, reason, used, limit }
--   reason: 'ok' | 'admin' | 'unlimited' | 'unauthenticated' | 'guest' | 'invalid' | 'unconfigured' | 'quota'
create or replace function public.consume_chat_quota(p_family text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  guest boolean;
  user_plan text;
  daily_limit integer;
  found_limit boolean;
  today date := (now() at time zone 'Asia/Seoul')::date;
  used integer;
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
  end if;
  if p_family is null or p_family not in ('gpt', 'gemini') then
    return jsonb_build_object('allowed', false, 'reason', 'invalid');
  end if;

  select coalesce(p.is_guest, true), p.plan into guest, user_plan from public.profiles p where p.id = uid;
  if guest is null or guest then
    return jsonb_build_object('allowed', false, 'reason', 'guest');
  end if;
  if user_plan = 'admin' then
    return jsonb_build_object('allowed', true, 'reason', 'admin');
  end if;

  select l.daily_limit, true into daily_limit, found_limit
    from public.plan_limits l where l.plan = user_plan and l.kind = 'chat_' || p_family;
  if found_limit is null then
    return jsonb_build_object('allowed', false, 'reason', 'unconfigured');
  end if;
  if daily_limit is null then
    return jsonb_build_object('allowed', true, 'reason', 'unlimited');
  end if;
  if daily_limit <= 0 then
    return jsonb_build_object('allowed', false, 'reason', 'quota', 'used', 0, 'limit', daily_limit);
  end if;

  -- 여유가 있으면 더하고 없으면 아무것도 안 한다 — 동시 요청도 행 잠금으로 직렬화
  insert into public.chat_usage as u (user_id, day, family, calls)
  values (uid, today, p_family, 1)
  on conflict (user_id, day, family) do update
     set calls = u.calls + 1, updated_at = now()
   where u.calls + 1 <= daily_limit
  returning u.calls into used;

  if used is null then
    return jsonb_build_object('allowed', false, 'reason', 'quota', 'used', daily_limit, 'limit', daily_limit);
  end if;
  return jsonb_build_object('allowed', true, 'reason', 'ok', 'used', used, 'limit', daily_limit);
end;
$$;
revoke execute on function public.consume_chat_quota(text) from public, anon;
grant execute on function public.consume_chat_quota(text) to authenticated;


-- ── §5. 되돌리기(서버만) ────────────────────────────────────────────────────
create or replace function public.refund_chat_quota(p_user uuid, p_family text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chat_usage
     set calls = calls - 1, updated_at = now()
   where user_id = p_user and family = p_family
     and day = (now() at time zone 'Asia/Seoul')::date and calls > 0;
$$;
revoke execute on function public.refund_chat_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_chat_quota(uuid, text) to service_role;


-- ── §6. 오늘 남은 횟수 ──────────────────────────────────────────────────────
-- 반환: { plan, gpt: { used, limit }, gemini: { used, limit } } — limit null = 무제한
create or replace function public.get_chat_quota()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select p.id, p.plan from public.profiles p where p.id = auth.uid() and p.is_guest = false),
  fam(family) as (values ('gpt'), ('gemini'))
  select case when (select id from me) is null then null else jsonb_build_object(
    'plan', (select plan from me),
    'gpt', (select jsonb_build_object('used', coalesce(u.calls, 0), 'limit', case when me.plan = 'admin' then null else l.daily_limit end)
              from me left join public.plan_limits l on l.plan = me.plan and l.kind = 'chat_gpt'
              left join public.chat_usage u on u.user_id = me.id and u.family = 'gpt' and u.day = (now() at time zone 'Asia/Seoul')::date),
    'gemini', (select jsonb_build_object('used', coalesce(u.calls, 0), 'limit', case when me.plan = 'admin' then null else l.daily_limit end)
              from me left join public.plan_limits l on l.plan = me.plan and l.kind = 'chat_gemini'
              left join public.chat_usage u on u.user_id = me.id and u.family = 'gemini' and u.day = (now() at time zone 'Asia/Seoul')::date)
  ) end;
$$;
revoke execute on function public.get_chat_quota() from public, anon;
grant execute on function public.get_chat_quota() to authenticated;


-- ── §7. 보조 라우트 한도 — 회원에게도 ───────────────────────────────────────
-- 게스트 분기는 aux-quota.sql 그대로(게스트 제거 배포 뒤엔 서버가 401 로 먼저 막는다).
-- 회원: admin 무제한 · plan_limits 값이 없으면 지금처럼 통과('member') · 있으면 그 수로 센다.
create or replace function public.consume_aux_quota(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  guest boolean;
  user_plan text;
  today date := (now() at time zone 'Asia/Seoul')::date;
  daily_limit integer;
  found_limit boolean;
  used integer;
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
  end if;
  if p_kind is null or p_kind not in ('fetch_url', 'drug_image', 'showtimes', 'title') then
    return jsonb_build_object('allowed', false, 'reason', 'invalid');
  end if;

  select coalesce(p.is_guest, true), p.plan into guest, user_plan from public.profiles p where p.id = uid;
  if guest is null or guest then
    -- 🔧 게스트 하루 한도(캐시 미스 호출 수) — aux-quota.sql 과 같은 값
    daily_limit := case p_kind when 'fetch_url' then 20 when 'drug_image' then 60 when 'showtimes' then 20 else 0 end;
  else
    if user_plan = 'admin' then
      return jsonb_build_object('allowed', true, 'reason', 'admin');
    end if;
    select l.daily_limit, true into daily_limit, found_limit
      from public.plan_limits l where l.plan = user_plan and l.kind = p_kind;
    if found_limit is null or daily_limit is null then
      return jsonb_build_object('allowed', true, 'reason', 'member');
    end if;
  end if;
  -- 첫 호출은 아래 insert 가 조건 없이 통과시키므로 0 은 여기서 막는다
  if daily_limit <= 0 then
    return jsonb_build_object('allowed', false, 'reason', 'quota', 'used', 0, 'limit', daily_limit);
  end if;

  insert into public.aux_usage as u (user_id, day, kind, calls)
  values (uid, today, p_kind, 1)
  on conflict (user_id, day, kind) do update
     set calls = u.calls + 1, updated_at = now()
   where u.calls + 1 <= daily_limit
  returning u.calls into used;

  if used is null then
    return jsonb_build_object('allowed', false, 'reason', 'quota', 'used', daily_limit, 'limit', daily_limit);
  end if;
  return jsonb_build_object('allowed', true, 'reason', 'ok', 'used', used, 'limit', daily_limit);
end;
$$;
revoke execute on function public.consume_aux_quota(text) from public, anon;
grant execute on function public.consume_aux_quota(text) to authenticated;


-- ── 적용 후 확인 ────────────────────────────────────────────────────────────
-- 컬럼: select plan, count(*) from public.profiles group by plan;              -- 전부 free
-- 사용자가 plan 을 못 고치는지(회원 토큰): update profiles set plan='admin' where id=auth.uid();  -- permission denied
-- 값: select * from public.plan_limits order by plan, kind;
-- 회원 토큰: select public.consume_chat_quota('gpt');   -- {"allowed":true,"used":1,...}
--            select public.get_chat_quota();
-- 사용자가 되돌리기를 못 부르는지(회원 토큰): select public.refund_chat_quota(auth.uid(), 'gpt');  -- permission denied
-- 오늘 사용량(관리자): select family, count(*), sum(calls) from public.chat_usage
--   where day = (now() at time zone 'Asia/Seoul')::date group by family;
