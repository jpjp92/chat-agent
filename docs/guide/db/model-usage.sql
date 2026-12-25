-- ============================================================================
-- 델타 — 모델 사용량 하루 합계 (PLAN_MODEL_USAGE_261225)
--
-- 🔴 **앱 배포보다 먼저** 실행. 여러 번 실행해도 안전(if not exists · create or replace).
--
-- 한 줄 = 날짜(KST) × 환경 × 모델 × 용도 × 키 × 고른 계열. 사용자·대화·질문은 넣지 않는다.
-- 비용은 저장하지 않는다 — 단가는 저장소 밖 조회 쿼리에서 곱한다(지난 날짜도 다시 계산할 수 있게).
-- 쓰기는 서버(service_role)의 RPC 한 곳뿐. 테이블은 RLS on · 정책 없음.
-- ============================================================================

create table if not exists public.model_usage_daily (
  day date not null,
  env text not null check (env in ('production', 'preview', 'development')),
  provider text not null check (provider in ('gemini', 'openai')),
  model text not null check (length(model) <= 80),
  purpose text not null check (length(purpose) <= 40),
  key_kind text not null check (key_kind in ('paid', 'free')),
  family text not null check (family in ('gpt', 'gemini', 'none')),
  calls bigint not null default 0,
  rate_limited bigint not null default 0,   -- 429
  errors bigint not null default 0,         -- 429 가 아닌 실패(중지·시간 초과 포함)
  unmetered bigint not null default 0,      -- 청구됐을 수 있는데 토큰을 모르는 호출
  input_tokens bigint not null default 0,   -- 캐시 포함
  cached_tokens bigint not null default 0,  -- input 가운데 캐시에서 읽은 것(싸다)
  cache_write_tokens bigint not null default 0,  -- input 가운데 캐시에 새로 쓴 것(GPT — 일반 입력보다 비싸다)
  output_tokens bigint not null default 0,  -- 답만(생각 제외)
  thought_tokens bigint not null default 0, -- 생각 — 출력 단가로 청구된다
  search_calls bigint not null default 0,   -- 검색이 실제로 돈 호출
  search_queries bigint not null default 0, -- 그 안의 검색 횟수
  updated_at timestamptz not null default now(),
  primary key (day, env, provider, model, purpose, key_kind, family)
);
-- 먼저 만든 표(12-25 첫 판)에 빠진 칸
alter table public.model_usage_daily add column if not exists cache_write_tokens bigint not null default 0;
alter table public.model_usage_daily enable row level security;
revoke all on public.model_usage_daily from anon, authenticated;

-- 요청 하나의 호출 묶음을 더한다. 있는 줄에 더하므로 동시에 와도 잃지 않는다.
-- 묶음 안의 같은 줄은 먼저 합친다 — 한 문장이 같은 줄을 두 번 고치면 오류가 난다.
create or replace function public.record_model_usage(p_env text, p_rows jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.model_usage_daily as d
    (day, env, provider, model, purpose, key_kind, family,
     calls, rate_limited, errors, unmetered, input_tokens, cached_tokens, cache_write_tokens, output_tokens, thought_tokens, search_calls, search_queries)
  select (now() at time zone 'Asia/Seoul')::date, p_env, r.provider, r.model, r.purpose, r.key_kind, r.family,
     sum(coalesce(r.calls, 0)), sum(coalesce(r.rate_limited, 0)), sum(coalesce(r.errors, 0)), sum(coalesce(r.unmetered, 0)),
     sum(coalesce(r.input_tokens, 0)), sum(coalesce(r.cached_tokens, 0)), sum(coalesce(r.cache_write_tokens, 0)), sum(coalesce(r.output_tokens, 0)), sum(coalesce(r.thought_tokens, 0)),
     sum(coalesce(r.search_calls, 0)), sum(coalesce(r.search_queries, 0))
    from jsonb_to_recordset(p_rows) as r(
      provider text, model text, purpose text, key_kind text, family text,
      calls bigint, rate_limited bigint, errors bigint, unmetered bigint,
      input_tokens bigint, cached_tokens bigint, cache_write_tokens bigint, output_tokens bigint, thought_tokens bigint,
      search_calls bigint, search_queries bigint)
   group by r.provider, r.model, r.purpose, r.key_kind, r.family
   order by r.provider, r.model, r.purpose, r.key_kind, r.family  -- 잠그는 순서를 같게(교착 방지)
  on conflict (day, env, provider, model, purpose, key_kind, family) do update set
    calls = d.calls + excluded.calls,
    rate_limited = d.rate_limited + excluded.rate_limited,
    errors = d.errors + excluded.errors,
    unmetered = d.unmetered + excluded.unmetered,
    input_tokens = d.input_tokens + excluded.input_tokens,
    cached_tokens = d.cached_tokens + excluded.cached_tokens,
    cache_write_tokens = d.cache_write_tokens + excluded.cache_write_tokens,
    output_tokens = d.output_tokens + excluded.output_tokens,
    thought_tokens = d.thought_tokens + excluded.thought_tokens,
    search_calls = d.search_calls + excluded.search_calls,
    search_queries = d.search_queries + excluded.search_queries,
    updated_at = now();
$$;

revoke execute on function public.record_model_usage(text, jsonb) from public, anon, authenticated;
grant execute on function public.record_model_usage(text, jsonb) to service_role;

-- ── 적용 후 확인 ────────────────────────────────────────────────────────────
-- select has_function_privilege('authenticated', 'public.record_model_usage(text, jsonb)', 'execute');  -- false
-- select * from public.model_usage_daily order by updated_at desc limit 20;                             -- 배포 전이면 0행
