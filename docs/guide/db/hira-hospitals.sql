-- hira_hospitals — 심평원 「전국 병의원 및 약국 현황」 파일의 병원 목록 사본 (병원 카드 1순위 조회)
--
-- 왜: 심평원 실시간 API 가 자주 응답하지 않고, 답해도 한 번에 200곳만 받아 큰 병원이 빠졌다 → DEV_261229 §8~§10
-- 원본: https://www.data.go.kr/data/15051059/fileData.do (분기 갱신, 공공누리 1유형 — 출처 표시)
--
-- 적용(멱등):
--   ① 이 파일을 Supabase SQL Editor 에서 실행
--   ② 적재: node --env-file=.env.local docs/guide/db/sync-hira-hospitals.mjs "<받은 폴더>" (--dry-run 가능)
--   표가 없거나 비어 있으면 앱은 심평원 API → 카카오 순서로 찾는다.

create table if not exists public.hira_hospitals (
  ykiho     text primary key,             -- 암호화요양기호
  name      text not null,
  cl_code   text not null,                -- 종별코드
  cl_name   text not null,
  sido_cd   text not null,                -- 옛 광주(240000)는 전남광주(360000)로 맞춘다
  sggu_name text not null,                -- '강남구' · '부산강서구' · '성남분당구'
  dong      text,
  address   text not null,
  phone     text,
  url       text,
  opened    date,
  doctors   integer not null default 0,
  lat       double precision,
  lon       double precision,
  subjects  text[] not null default '{}', -- 진료과목코드
  as_of     date not null                 -- 파일 기준일
);

-- 늘 시도로 거르고 의사 수 순으로 읽는다. 시군구·진료과는 그 안에서 거른다(가장 큰 서울이 약 2만 행)
create index if not exists idx_hira_hospitals_sido_doctors on public.hira_hospitals (sido_cd, doctors desc);

-- 공개 자료지만 쓰기가 열리면 병원 정보를 바꿔칠 수 있다 → 정책 없이 RLS 를 켜고 서버 키만 쓴다
alter table public.hira_hospitals enable row level security;
revoke all on public.hira_hospitals from anon, authenticated;
grant select, insert, update, delete on public.hira_hospitals to service_role;

-- 확인: select as_of, count(*) from public.hira_hospitals group by 1;
--       select pg_size_pretty(pg_total_relation_size('public.hira_hospitals'));
