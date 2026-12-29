# DB 스키마 — 새 환경을 세우는 유일한 출처

> 2026-08-18 작성 · 2026-08-23 실행 순서 재확인. 이전에는 `scripts/sql/` 에 있었고, 그 폴더가 `.gitignore` 범위와 엉켜 **두 번 사고**를 냈다.
> 여기 있는 것은 **버리면 안 되는 것**이라 `scripts/`(일회성 습작 전용)와 분리했다.

## 🔴 왜 이 폴더가 따로 있나

`mfds_pills` 의 DDL 이 한때 `sync-mfds-pills.mjs` **주석 안에만** 있었고 그 파일은 `sync-*` 로 무시되고 있었다.
인증 MVP 가 **빈 Supabase 프로젝트를 새로 세웠을 때** 테이블이 따라오지 못했고,
약품 식별 1순위 경로가 dev 에서 조용히 죽어 있었다(2026-08-17 발견).
`url_cache` 도 같은 형태로 **약 45일간** 없는 채였고 매 요청이 유료 스크래퍼를 태웠다.

→ **스키마의 출처는 코드 주석이나 문서 본문이 아니라 실행 가능한 `.sql` 파일이다.**

## 실행 순서 (새 Supabase 프로젝트)

Supabase → SQL Editor 에 **전문을 붙여넣고 Run**. 순서를 지킬 것.

| # | 파일 | 무엇 | 비고 |
|---|---|---|---|
| 1 | `auth-mvp-schema.sql` | `profiles` · `chat_sessions` · `chat_messages` | 기본 3개 테이블 |
| 2 | `auth-mvp-storage-buckets.sql` | `chat-imgs` · `chat-videos` · `chat-docs` | 공개 버킷 |
| 3 | `storage-user-prefix-rls.sql` | Storage RLS (`uid/` prefix 강제) | 🔴 **코드 배포보다 먼저** — 순서를 바꾸면 업로드가 전부 거부된다 |
| 4 | `url-cache.sql` | URL 본문 캐시 | RLS 켜고 **정책 없음**(service_role 전용, 공유 캐시) |
| 5 | `mfds-pills.sql` | 약품 낱알식별 테이블 | RLS 동일. 각인 GIN 인덱스가 핵심. 끝의 `alter … add column print_front/print_back`(2026-11-29)은 기존 DB 에도 실행 후 재동기화 |
| 6 | `node docs/guide/db/sync-mfds-pills.mjs` | 약품 데이터 적재 (~25,000행) | 아래 참조 |
| 7 | `tts-quota.sql` | `/api/speech` 회원 일일 한도 + 게스트 차단 | 🔴 **코드 배포보다 먼저** — 없으면 `/api/speech` 가 500(fail-closed). 비용이 오디오 길이에 비례해 **호출 수가 아니라 글자 수**로 센다 |
| 8 | `session-activity.sql` | 메시지 저장 시 세션 `updated_at` 갱신 트리거 + 기존 데이터 1회 보정 | 사이드바 "마지막 대화 순". 여러 번 실행해도 안전 |
| 9 | `aux-quota.sql` | 보조 라우트(fetch-url·sync-drug-image·showtimes) 게스트 일일 한도 | 🔴 **코드 배포보다 먼저** — 없으면 게스트 요청이 503. RLS 켜고 정책 없음, RPC 만. **12 를 실행한 뒤에는 다시 실행하지 않는다**(회원 한도가 풀린다) |
| 10 | `chat-messages-trace-id.sql` | `chat_messages.trace_id`(턴 ID) + 부분 인덱스 | 🔴 **코드 배포보다 먼저** — 없으면 메시지 저장이 실패. 12-19 부터 운영도 dev Supabase 라 한 번(옛 운영 DB 는 보관만). 1~9 를 새로 세웠다면 1 에 이미 들어 있어 건너뛰어도 되고, 다시 실행해도 안전 |
| 11 | `bio-icons.sql` | 생물학 시각화 아이콘 — 버킷 `bio-icons`(공개 읽기·1MB·SVG/PNG/JSON) + `bio_icons` 메타 테이블(이름·학명·별칭·라이선스·저장 경로) | RLS 켜고 정책 없음(서버만). 라이선스는 CC0·PDM·MIT·CC BY 만 들어가고 CC BY 는 출처 문구 필수. 계획 [PLAN_BIO_DIAGRAM_261129](../../plans/viz/PLAN_BIO_DIAGRAM_261129.md) |
| 12 | `member-quota.sql` | 회원 등급(`profiles.plan` free·pro·admin) · `plan_limits` · `chat_usage` · 채팅 한도 RPC(차감·되돌리기·남은 횟수) · 보조 라우트 한도를 회원에게도 | 🔴 **코드 배포보다 먼저** + 한도 **값은 저장소 밖 SQL** 로 넣는다(공개 저장소라 숫자를 두지 않음). 값이 없으면 채팅이 막힌다. 12-25 종류 `title`(제목 생성) 추가 — 기존 DB 는 전체를 다시 실행. 계획 [PLAN_MEMBERS_ONLY_261222](../../plans/auth/PLAN_MEMBERS_ONLY_261222.md) |
| 13 | `admin-members.sql` | 관리용 뷰 `admin.members`(정식 회원)·`admin.anon_summary`(익명 요약)·`admin.usage_daily`(최근 14일 사용량) | 앱은 안 씀, SQL Editor 전용. 이메일을 조인하므로 **API 에 노출 안 되는 `admin` 스키마**에 두고 권한 회수 — Exposed schemas 에 넣지 말 것 |
| 14 | `chat-messages-end-state.sql` | `chat_messages.end_state` — 끝까지 오지 않은 답 표시 | 배포와 순서 없음(없으면 표시만 빠짐). 1 에 이미 들어 있다 |
| 15 | `model-usage.sql` | `model_usage_daily`(모델·용도·키별 하루 합계) + `record_model_usage()` | 🔴 **배포보다 먼저.** 없어도 답은 정상, 집계만 빠진다. 단가·사용자 정보 없음 |
| 16 | `chat-messages-attachment-paths.sql` | `chat_messages.attachment_paths` — 메시지에 올린 파일 전부. 대화를 지울 때 파일도 지운다 | 배포와 순서 없음(없으면 기록만 빠진다 — 되도록 먼저). 1 에 이미 들어 있다 |
| 17 | `admin-dashboard.sql` | 대시보드용 뷰 `admin.daily_overview`(하루 요약)·`cost_overview`(비용)·`quota_pressure`(한도 압박)·`storage_overview`(용량) | 읽기만, 배포와 순서 없음. 숫자만(개인정보·한도 값·단가 없음). 비용 뷰는 저장소 밖 단가 SQL 이 만든 `admin.model_cost_daily` 가 있을 때만 만들어진다 |
| 18 | `hira-hospitals.sql` → `node --env-file=.env.local docs/guide/db/sync-hira-hospitals.mjs "<폴더>"` | 심평원 전국 병원 목록 사본(약 8만 행). 분기마다 [파일](https://www.data.go.kr/data/15051059/fileData.do)을 받아 다시 적재 | 배포와 순서 없음(없으면 심평원 API 로 찾는다). RLS 켜고 정책 없음 |
| — | `db-health.sql` | DB 전체 점검(모든 스키마의 표·크기·권한·정책·인덱스·함수) | **읽기만.** 결과 JSON 한 칸. 결과 파일은 저장소에 넣지 않는다 |
| — | `backup-db.mjs` | 표 전부·계정 목록·첨부를 내 PC(`reference/now/db-backup/`, git 제외)로 받기 | **읽기만.** 무료 요금제는 자동 백업이 없다. 지우기 전·한 달에 한 번: `node --env-file=.env.local docs/guide/db/backup-db.mjs` |

인증 컷오버(프로덕션)는 `auth-mvp-preflight-prod.sql` → `auth-mvp-cutover-prod.sql` → `auth-mvp-verify-prod.sql` 순서를
따로 탄다. `auth-mvp-sync-trigger.sql` · `auth-mvp-identity-sync.sql` · `auth-mvp-guest-limit.sql` 은 그 부속이다.

## 약품 데이터 적재

```bash
node docs/guide/db/sync-mfds-pills.mjs --count     # 총 건수만 확인
node docs/guide/db/sync-mfds-pills.mjs --dry-run   # API 연결·파싱만
node docs/guide/db/sync-mfds-pills.mjs             # 전체 동기화
```

필요 env: `MFDS_API_KEY` · `MFDS_API_ENDPOINT` · `SUPABASE_URL` · `SUPABASE_KEY`(service_role).

> 🔴 **마지막 줄을 자르지 말 것.** `완료: N건 저장, M건 오류, K건 배치내중복` 이 유일한 검증 지점이다.
> 2026-08-17 에 `| tail -40` 으로 이 줄을 날려 **3,000건 누락을 못 보고 한 바퀴를 더 돌았다.**
> 배치 **안**에 같은 `item_seq` 가 둘 이상이면 Postgres 가 문장 전체를 거부해
> **정상 499건이 같이 날아간다** — 그 방어가 스크립트에 들어 있다.

## 알아둘 것 — 각인 커버리지 8.7%

`mark_code_front_anal`(각인 텍스트)을 가진 행은 **25,345 중 2,214** 뿐이다(2026-08-18 실측).
23,121행은 각인 텍스트·이미지가 **둘 다 없다**. 상류 MFDS 낱알식별 API 의 한계지 적재 버그가 아니다.
→ 각인 검색은 원리적으로 8.7% 만 덮으므로, 나머지는 색상·모양 후보 또는 **웹 폴백**으로 간다.
그래서 "각인 없음"과 "정보 없음"을 **구분해서 표시**해야 한다(`server/agent/nodes/pill-messages.ts`).

관련: [REF_DB](../REF_DB.md) · [PLAN_PRIORITY_260817](../../plans/roadmap/PLAN_PRIORITY_260817.md)
