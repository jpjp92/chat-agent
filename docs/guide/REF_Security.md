# Security Reference (보안 아키텍처 · 방어 경계)

> 작성일: 2026-12-16 KST · 기준 브랜치: `dev` (`Next.js 16.5.2`)
> 관련 계획: [PLAN_SECURITY_CACHE_261204](../plans/security/PLAN_SECURITY_CACHE_261204.md) · [PLAN_SECURITY_HARDENING_261215](../plans/security/PLAN_SECURITY_HARDENING_261215.md)

AXVI Agent의 서버·클라이언트·의존성 보안 경계와 검증 하니스를 한곳에 정리한다.

---

## 1. 인증·인가·응답 헤더 경계

- **라우트 인증 (`lib/supabase/route.ts`)**: 유료 외부 호출이나 `service_role` 쓰기를 수행하는 API(`/api/fetch-url`, `/api/sync-drug-image`, `/api/parse-document`, `/api/chat`, `/api/speech` 등)는 핸들러 최상단에서 `requireProfile()`로 세션을 검증하고 `consumeAuxQuota()`로 보조 호출 할당량을 차감한다.
- **회원 전용·하루 한도 (12-22, [PLAN_MEMBERS_ONLY_261222](../plans/auth/PLAN_MEMBERS_ONLY_261222.md))**: `requireProfile()` 은 정식 회원만 통과(`is_guest` 는 401 `auth_required`) — 익명 계정을 찍어 내 한도를 우회하는 길이 없다. 채팅은 등급(`profiles.plan`, 사용자 쓰기 불가 컬럼) × 고른 모델 계열로 `consume_chat_quota` RPC(원자적 조건부 upsert)가 한 턴씩 차감. 🔴 **fail-closed** — RPC 실패·한도 값 없음이면 503(admin 만 통과), 보조 라우트도 RPC 실패 시 503(예외: 대화 제목은 한도 **초과**만 막고 질문 앞부분을 제목으로 — DEV_261225 §21): 설정 누락·SQL 보다 먼저 배포가 유료 모델 무제한으로 이어지지 않게. 되돌리기 `refund_chat_quota` 는 **service_role 만** 실행(사용자가 직접 한도를 되돌리지 못함), 서버 오류로 답을 못 받고 실제로 차감된 턴에만 한 번 — **답 글이 한 글자라도 나간 턴(스트리밍 조각 포함)은 되돌리지 않는다**(일부를 받고 한도는 안 깎이는 길 차단, 12-23 보안 검토). 한도 값은 DB `plan_limits`(RLS on·정책 없음)에만 — 공개 저장소에 숫자 없음. 관리용 뷰는 API 에 노출 안 되는 `admin` 스키마([admin-members.sql](db/admin-members.sql), 이메일 조인).
- **첨부 파일 삭제 (12-25, [DEV_261225 §22](../logs/2026/12/DEV_261225.md))**: 대화를 지우면 그 대화에 올린 파일도 지운다(`server/attachment-files.ts`). 사용자 권한 클라이언트로만 — 남의 폴더는 Storage RLS 가 막고, service_role 은 쓰지 않는다. 다른 대화에 나오는 파일과 확인하지 못한 파일은 남긴다. 로그엔 개수만.
- **응답 캐시 헤더 (`next.config.ts`)**: `/api/*` 전체에 기본 `Cache-Control: private, no-store`를 부여해 공유 프록시·CDN에 개인 응답이 남지 않게 한다(공개 이미지 프록시 `/api/proxy-image`와 공개 지도 키 `/api/map-key`만 예외).
- **Storage 경로·덮어쓰기 차단**:
  - `/api/parse-document`: `STORAGE_PATH_RE`(`${uid}/${timestamp}_${safeBaseName}.ext`)로 경로 traversal(`..`·중첩 슬래시) 차단.
  - `/api/sync-drug-image`: 공용 약품 이미지 캐시(`drug-cache/<md5>.jpg`)는 `upsert: false`로 최초 저장 이후 덮어쓰기를 금지한다.

---

## 2. SSRF 및 DNS 재바인딩(TOCTOU) 방어

- **공용 방어 모듈 (`server/ssrf.ts`)**: `/api/fetch-url`, `/api/proxy-image`, `/api/sync-drug-image` 전체가 `safeFetch` 또는 `drugFetch`를 경유한다.
  - **`assertPublicUrl`**: `http:`/`https:` 스킴만 허용, URL 내 계정정보(`user:pass@`) 거부, IPv4·IPv6 바이트 단위 판정으로 루프백·사설 대역(`10/8`, `172.16/12`, `192.168/16`, `100.64/10`, `fc00::/7`, `fe80::/10`, `::ffff:127.0.0.1`, NAT64/6to4)·클라우드 메타데이터(`169.254.169.254`, `metadata.google.internal`) 차단, 호스트명 DNS 해석 결과 전체 검증.
  - **리다이렉트 재검사**: `redirect: 'manual'`로 hop마다(최대 5회) `assertPublicUrl`을 다시 실행.
  - **DNS 재바인딩(TOCTOU) 방어**: `undici`의 `Agent({ connect: { lookup: createSafeLookup() } })`로 소켓 연결 시점에 DNS 결과를 `isBlockedIp`로 재검증하고 통과한 IP를 그대로 연결에 전달한다. 원본 호스트명이 유지되므로 HTTPS TLS SNI와 `Host` 헤더 검증이 깨지지 않는다.
- **약품 이미지 허용 목록 (`server/drug-image-hosts.ts`)**: `drugFetch`는 `safeFetch` 실행 후 최종 도착 호스트(`res.url`)가 허용 도메인(`nedrug.mfds.go.kr`, `pstatic.net`, `connectdi.com`, `terms.naver.com`, `health.kr`)인지 재확인한다.

---

## 3. 외부 응답 본문 크기·시간 제한 및 파일 형식 검증

- **바이트 상한 (`lib/image-bytes.ts`)**:
  - `readCapped(res, max)`: `Content-Length`가 상한 초과 시 본문을 읽지 않고 스트림 취소(`ImageTooLargeError`), 헤더 미지정·위조 시 읽는 도중 초과 즉시 `reader.cancel()`·`releaseLock()`으로 중단.
  - 이미지·HTML 기본 상한 `10MB`(`MAX_IMAGE_BYTES`), `/api/fetch-url` 직접·스크래퍼·YouTube 경로 상한 `30MB`(`MAX_DIRECT_BYTES`).
- **본문 읽기까지 타임아웃 유지**:
  - `/api/sync-drug-image`: 모든 외부 요청·fallback을 `downloadDrugResponse`로 통일하고 `AbortSignal.any([stepSignal, deadline])`로 본문 읽기 완료까지 단계별 제한(5·8·10·12s)과 함수 실행 예산(60s)을 공유한다.
  - `/api/fetch-url`: 직접 요청·ScrapingBee·browserless·YouTube(`isYouTubeHost` 호스트 판별) 모두 `finally`에서 타이머를 해제한다.
- **이미지 바이트 스니핑 (`sniffImageType`)**: 상류 `Content-Type` 헤더를 신뢰하지 않고 바이트 시그니처(JPEG·PNG·GIF·WebP)만 허용해 SVG·HTML 스크립트 실행을 차단한다. `/api/proxy-image`는 `X-Content-Type-Options: nosniff`를 부여한다.

---

## 4. 공유 캐시·로그·추적(LangSmith) 민감정보 보호

- **공유 URL 캐시 제외 (`lib/url-cache-policy.ts`)**: `isShareableCacheUrl`이 서명·토큰(`token`, `code`, `X-Amz-Signature`, `X-Goog-Signature`, `Expires`, `Signature` 등)이나 계정정보가 포함된 URL을 걸러 공유 `url_cache` 읽기·쓰기에서 제외한다.
- **로그 정제 (`lib/safe-log.ts`)**:
  - `logUrlHost(raw)`: URL 경로·쿼리·인증정보를 버리고 호스트명만 기록.
  - `logErrorCode(error)`: 외부 예외의 원문 메시지·중첩 `cause`를 버리고 `ABORTED` / `TIMEOUT` / `UPSTREAM_ERROR`로 축소.
  - `/api/fetch-url`·`/api/sync-drug-image` 로그에 외부 본문 `sample`이나 예외 원문을 남기지 않는다.
- **LangSmith 추적 정리 (`server/agent/tracing.ts`)**:
  - 기본 숨김 모드에서는 입출력 `{}`·오류 이름만 전송.
  - dev 원문 모드에서도 이메일·전화·카드·주민번호·API 키·JWT·Storage 서명 URL을 마스킹하고, 외부 오류 상세는 오류 이름만 남기며, 의료·법률·약물·첨부 턴은 루트 종료 시 숨김 처리한다.

---

## 5. 클라이언트 XSS·링크·수식 안전 경계

- **출처 링크 검증 (`lib/source-meta.ts`)**: `isSafeHttpUrl`로 `http:`/`https:` 스킴만 허용해 `javascript:`·`data:` 링크를 차단한다(`SourceBar`, `SourcePreviewSheet`, `SourcePreviewPopover` 공용).
- **수학 그래프 파서 (`lib/mathplot/`)**: `eval`·`new Function` 없이 순수 재귀 하강 파서로 수식을 계산하고, 좌표·눈금 상한(`±1e6`, 100개)으로 무한 루프를 차단한다.
- **KaTeX (`components/ChatMessage.tsx`)**: `rehype-katex` 기본 옵션(`trust: false`) 유지.

---

## 6. 운영 의존성 보안 현황 (2026-12-16 기준)

| 패키지 | 조치 / 상태 | 근거 |
|---|---|---|
| `next` | **`16.4.6 → 16.5.2` 패치 완료** (12-16) | 12-15 공식 보안 릴리스(`GHSA-4f2j-f7g9-g3gf`·`GHSA-rq6j-fh97-5944` 등), `npm audit --omit=dev` Next.js 0건 |
| `markdown-it` · `linkify-it` | **`14.3.4` · `5.0.4` 패치 완료** (12-15) | `GHSA-gfr2-rv44-r23c` 해소 |
| `hono` · `@hono/node-server` | **`4.13.27` · `2.1.12` 패치 완료** (12-15) | moderate 2건 해소 |
| `undici` | **`8.14.1` 도입** (12-15) | SSRF TOCTOU 방어, 신규 경고 0건 |
| `kordoc` 내부 `zod` | **override `^4.6.7`** (12-19, [DEV_261219 §12](../logs/2026/12/DEV_261219.md)) | `kordoc/dist/index.js`가 `zod` 미import(`cli`/`mcp` 전용) — 그래도 경고를 닫으려 zod 4 로 강제, HWPX 파싱 확인 |
| `gaxios → rimraf → glob/minimatch` | **해결** (12-25) | `gaxios` 7.3.1 이 `rimraf` 줄기를 뺐다. 같은 날 lint 도구 쪽 `minimatch`·`semver` 도 올려 audit moderate 0 |
| `katex` | **보류** (audit low 4) | `trust: false` 기본값 + 기존 prototype pollution 선행 조건 + `0.19.1` breaking |

- **후속 보류 범위**: 공개 첨부 Storage 버킷 전환·DB 권한 세분화는 AWS 이전 계획에 따른다.

---

## 7. 보안 회귀 하니스

| 하니스 | 검증 범위 |
|---|---|
| `tests/test-ssrf.mts` | IPv4/IPv6 우회 21종, `assertPublicUrl`, 리다이렉트 hop 재검사, `undici` `connect.lookup` DNS 재바인딩 차단(로컬 서버 도달 0회) — 39건 |
| `tests/test-security-cache.mts` | 이미지 시그니처 스니핑(SVG/HTML 거부), `readCapped`, 공유 URL 캐시 토큰 제외, `private, no-store` 헤더, 예외 원문 비노출 — 30건 |
| `tests/test-security-downloads.mts` | 과대 `Content-Length`, 길이 미지정 과대 스트림 취소, 본문 지연 중 abort, `safe-log` 인증정보 마스킹, `fetch-url` 무제한 `.text()` 금지 |
| `tests/test-tracing.mts` | LangSmith 숨김/원문 모드 민감정보 마스킹, 오류 상세 제외, 민감 의도·첨부 턴 보류/숨김 — 111건 |
| `tests/test-route-auth.mts` | 주요 API 라우트 `requireProfile` 인증 배선 |
| `tests/test-member-quota.mts` | 회원 전용 401·한도 429·확인 불가 503(fail-closed, admin 통과)·되돌리기 조건과 service_role 전용·로그인 복귀 경로 제한·공개 저장소 한도 숫자 없음 |
| `tests/test-storage-name.mts` | Storage 파일명·경로 정규화 및 traversal 차단 |
| `tests/test-source-meta.mts` | 출처 링크 `http(s)` 전용 검증 및 발췌문 HTML 태그 정제 |

---

## 8. 공개 저장소 점검 (2026-12-20, [DEV_261220 §1](../logs/2026/12/DEV_261220.md))

저장소는 **public** 이다. 점검은 읽기 전용, 비밀값은 앞 몇 글자만 확인했다.

| 축 | 결과 |
|---|---|
| 비밀값 — 현재 파일 | 실제 키 0건(`AIza…`·`sk-…`·JWT·`sb_secret_`·`ghp_`·`lsv2_`·개인키·공공데이터/카카오/Jina 모양) — `.env.example` 은 자리표시자만 |
| 비밀값 — **git 이력 전체**(1,073 커밋, 모든 브랜치) | 실제 키 0건 — 걸린 것은 `your…` 자리표시자·`serviceKey=${PHARM_KEY}` 템플릿·URL 인코딩 한글 |
| GitHub | secret scanning·**push protection 켜짐** · Actions 기본 토큰 `read`, `verify.yml` `contents: read` · main 보호(PR 필수·필수 체크 `verify`) |
| 무시 목록 | `.env*`(예시만 추적)·`*.pem`·`.vercel/`·`.claude/`·`reference/`·`tests/manual/data/`·`tests/manual/fixtures/`·`scripts/`·`docs/SECURITY_VERIFICATION.md` · `AGENTS.md` 는 `.git/info/exclude` |
| 배포 주소 | Vercel `chat-agent`·`chat-agent-legacy` 모두 "커스텀 도메인 외 전부 Vercel 로그인"(`all_except_custom_domains`) — 옛 운영 배포 주소 302, Preview 주소도 로그인 필요 |
| 공개돼도 되는 식별자 | Supabase 프로젝트 ref 2개(URL 은 클라이언트 번들에도 있음 — 안전은 RLS 몫) · Google OAuth 클라이언트 ID · 카카오 앱 ID · Vercel 팀 ID 는 문서에 없음 |
| 남은 판단(사용자) | 문서 속 개인 이메일 1곳(DEV_260719)·실명(Google 표시 이름) 예시 · 실제 DB 행 UUID 3곳(tests/manual·DEV_260829) · Vercel 에만 있고 코드가 안 읽는 env 5개 · GitHub wiki·Dependabot 보안 PR·유효성 검사 — 표는 DEV_261220 §1 |

- 처리방침 연락처(`app/legal/LegalPage.tsx`)의 이메일은 법정 표시라 그대로 둔다.
- 옛 운영 Supabase(`gaomg…`)는 RLS 가 꺼진 옛 구조(PLAN_AUTH_PROD_ROLLOUT B5)다. 옛 앱은 Supabase 를 서버에서만 써서 anon 키가 번들에 없고, 옛 배포도 로그인 뒤에 있다 — 테이블은 사용자 지시로 보관.
