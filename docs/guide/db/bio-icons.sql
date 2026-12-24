-- bio_icons — 생물학 시각화용 아이콘(실루엣·세포·분자) 버킷 + 메타데이터 테이블
-- 계획: docs/plans/viz/PLAN_BIO_DIAGRAM_261129.md §4 · 후보: docs/plans/viz/PLAN_BIO_DIAGRAM_261129.icons.json
--
-- 왜 파일은 버킷, 정보는 테이블인가
--   외부 링크(PhyloPic·GitHub raw)를 바로 띄우면 그쪽 장애·주소 변경·라이선스 변경이 곧 우리 장애가 되고,
--   SVG 를 정리(스크립트·외부 참조 제거)할 수도 없다 → 파일은 정리한 사본을 우리 버킷에.
--   아이콘은 계속 늘린다 → 이름(한국어·영어·학명)으로 고르고 라이선스를 추적할 테이블.
--
-- 적용(멱등 — 여러 번 실행해도 안전):
--   ① 이 파일을 Supabase SQL Editor 에서 실행 — 버킷과 테이블을 함께 만든다
--   ② 아이콘 적재: `node docs/guide/db/sync-bio-icons.mjs`(`--dry-run` 가능) — 매니페스트 → SVG 받기·정리 → 버킷 업로드 → 테이블 upsert

-- ── 버킷 ───────────────────────────────────────────────────────────────────
-- 공개 읽기(렌더러가 <img>/<use> 로 바로 쓴다). 쓰기 정책은 두지 않는다 → service_role 만 올린다.
-- 사용자 업로드 버킷(chat-imgs 등)과 분리 — 사용자가 이 버킷에 쓸 경로가 없어야 한다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bio-icons', 'bio-icons', true, 1048576, array['image/svg+xml', 'image/png', 'application/json'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ── 테이블 ─────────────────────────────────────────────────────────────────
create table if not exists public.bio_icons (
  id            text primary key,                 -- 'cervus-elaphus', 'simple-cell1' — 블록에서 쓰는 키
  name_ko       text not null,                    -- '붉은사슴'
  name_en       text,                             -- 'red deer'
  sci_name      text,                             -- 'Cervus elaphus' (생물일 때)
  aliases       text[] not null default '{}',     -- 검색어 — '사슴', 'deer', '말벌', 'wasp' …
  kind          text not null check (kind in ('organism', 'cell', 'molecule', 'plant', 'other')),
  storage_path  text not null,                    -- 'phylopic/cervus-elaphus.svg' (bio-icons 버킷 안)
  source        text not null check (source in ('phylopic', 'bioicons', 'nih-bioart', 'servier', 'own')),
  source_page   text not null,                    -- 원본 페이지(라이선스 재확인용)
  license       text not null check (license in ('CC0-1.0', 'PDM-1.0', 'MIT', 'CC-BY-4.0', 'CC-BY-3.0')),
  license_url   text not null,
  author        text,
  attribution   text,                             -- CC BY 일 때 카드에 표기할 문구
  original_sha256 text,                           -- 받은 원본 해시 — 상류가 바뀌었는지 비교
  checked_at    date not null,                    -- 라이선스를 마지막으로 확인한 날
  active        boolean not null default true,    -- 내릴 때 행을 지우지 않고 끈다
  created_at    timestamptz not null default now()
);

-- NC(비상업)·SA(동일조건)는 license check 에 없다 → 들어오지 못한다. CC BY 는 attribution 이 있어야.
alter table public.bio_icons drop constraint if exists bio_icons_attribution_required;
alter table public.bio_icons add constraint bio_icons_attribution_required
  check (license not like 'CC-BY%' or attribution is not null);

create index if not exists idx_bio_icons_aliases on public.bio_icons using gin (aliases);
create index if not exists idx_bio_icons_kind on public.bio_icons (kind) where active;

-- RLS 켜고 정책 없음 — 서버(service_role)만 읽고 쓴다(url_cache·mfds_pills 와 같은 판단).
-- 렌더러는 테이블이 아니라 버킷 공개 URL 로 파일을 받는다.
alter table public.bio_icons enable row level security;

-- ── 검증 ───────────────────────────────────────────────────────────────────
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'bio-icons';
-- select count(*), count(*) filter (where active) from public.bio_icons;
-- select license, count(*) from public.bio_icons group by 1;
