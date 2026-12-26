# REF: Auth — 회원 전용 · Google · 카카오

> 12-22 **회원 전용**으로 바꿈(게스트·익명 로그인·계정 연결 제거, 등급별 하루 한도) — [PLAN_MEMBERS_ONLY_261222](../plans/auth/PLAN_MEMBERS_ONLY_261222.md) · [DEV_261222 §5](../logs/2026/12/DEV_261222.md). 운영에도 배포됐다.

> 작성일: 2026-10-12 · 최종 수정: 2026-12-27 · 관련: [REF_DB](REF_DB.md)(테이블·RLS·트리거) · [DEV_261011 §5·§6](../logs/2026/10/DEV_261011.md) · [PLAN_AUTH_MVP_260709](../plans/auth/PLAN_AUTH_MVP_260709.md)

현재 로그인 구조와 **외부 콘솔 설정**(Google Cloud · Supabase · Kakao Developers)을 한곳에 모은다.
콘솔 설정은 코드에 남지 않으므로 바꾸면 이 문서를 같이 고친다.

---

## 1. 구조 한눈에

```mermaid
flowchart TB
    Start([첫 방문]) --> Home["로그인 전 홈<br/>세션 없음 · 익명 계정 만들지 않음"]
    Home -->|홈에 들어올 때마다 · 질문 전송 · 계정 메뉴 '로그인' · 로그인 전 /c/ 주소| Modal["로그인 모달<br/>질문·모델·주소를 sessionStorage 에"]
    Modal -->|Google| Google["Google → 우리 주소 /#id_token<br/>signInWithIdToken"]
    Modal -->|카카오 로그인| Kakao["카카오 리다이렉트 → signInWithOAuth<br/>/ 로 돌아옴"]
    Google --> Restore["보던 /c/ 주소 · 질문(입력칸) · 모델 되살림<br/>자동 전송 안 함"]
    Kakao --> Restore
    Restore --> Quota["채팅마다 하루 한도 차감<br/>등급 × 모델 계열"]
```

| 단계 | 코드 |
|---|---|
| 세션 확인 · OAuth 오류 | [lib/supabase/client.ts](../../lib/supabase/client.ts) `getSessionUserId` · `consumeOAuthError` |
| 로그인·로그아웃 · 옛 익명 세션 정리 | [src/hooks/useAuthSession.ts](../../src/hooks/useAuthSession.ts) |
| 모달 · Google 왕복 | [components/AuthModal.tsx](../../components/AuthModal.tsx) · [src/lib/google-id.ts](../../src/lib/google-id.ts) |
| 로그인 왕복 뒤 복귀 | [src/lib/auth-return.ts](../../src/lib/auth-return.ts) · [App.tsx](../../App.tsx) `askLogin` |
| 서버 차단 | [lib/supabase/route.ts](../../lib/supabase/route.ts) `requireProfile`(게스트 401 `auth_required`) · [app/api/chat/route.ts](../../app/api/chat/route.ts) |
| 하루 한도 | [server/chat-quota.ts](../../server/chat-quota.ts) · [server/aux-quota.ts](../../server/aux-quota.ts) · SQL [member-quota.sql](db/member-quota.sql) |
| 프로필 이름·사진 | DB 트리거 — [REF_DB](REF_DB.md), [auth-mvp-schema.sql](db/auth-mvp-schema.sql), [auth-mvp-identity-sync.sql](db/auth-mvp-identity-sync.sql) |
| 하니스 | [tests/test-google-id.mts](../../tests/test-google-id.mts) · [tests/test-member-quota.mts](../../tests/test-member-quota.mts) |

## 2. 규칙

- **회원 전용.** 세션이 없으면 로그인 전 상태(오류 아님). 브라우저에 남은 **옛 익명 세션은 시작할 때 로컬 로그아웃**하고 대화 목록 캐시를 지운다. 서버는 `is_guest !== false` 를 401 로 막는다.
- **로그인 창은 홈에 들어올 때마다 뜬다**(12-25). 닫으면 둘러볼 수 있고, 질문을 보내면 다시 뜬다. 로그아웃 직후 한 번은 띄우지 않는다(`axvi.signedOut`).
- **처음 화면 언어**는 직접 고른 언어 → 브라우저 언어 → 영어 순(`lib/ui-language.ts`). 자동으로 정한 언어는 저장하지 않는다.
- **계정 연결(linkIdentity) 없음** — 붙일 익명 계정이 없다. "다른 계정으로 로그인" 버튼도 없다(로그아웃 → 로그인).
- **로그인 왕복에 쓰던 것 보존**: 질문·고른 모델·보던 `/c/<uuid>` 를 `sessionStorage`(`axvi.authReturn`)에. 카카오는 `/` 로 돌아오므로 대화 목록 훅보다 먼저 주소를 되돌린다(`restoreAuthReturnPath`, 대화 주소만 · 로그인 결과를 달고 돌아온 때만 · 토큰이 든 `#` 은 그대로 — 버리면 로그인이 사라진다, 12-25). 질문은 입력칸에만 — 자동 전송 안 함.
- **하루 한도**: 등급(`profiles.plan` free·pro·admin, 사용자는 못 바꿈) × 사용자가 **고른** 모델 계열(gpt·gemini). 값은 DB `plan_limits` 에만(공개 저장소에 숫자 없음). 🔴 확인 못 하면 막는다(RPC 실패·값 없음 → 503, admin 만 통과). 서버 오류로 답을 못 받은 턴만 되돌린다(service_role). 남은 횟수는 계정 메뉴(`get_chat_quota`).
- **로그인·로그아웃 뒤엔 새로고침**하되 주소의 `#access_token…` 을 버린다(`location.replace`). 리다이렉트(implicit) 로그인 뒤 토큰이 해시에 남고,
  그대로 `reload()` 하면 끝난 세션 토큰을 다시 싣는다(카카오 → 로그아웃 → Google 실패, 10-11). 세션 확인 직후에도 `stripAuthHash()`.
- **폴백**: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` 가 없는 환경만 Supabase 를 거치는 Google 리다이렉트.
- **Google 버튼은 우리가 그린다**(12-25): GIS 버튼은 iframe 이라 늦게 바뀌며 움직이고, 감싼 요소가 바뀌는 순간 커지고 잘렸다. 돌아온 `#id_token` 은 `state` 가 맞을 때만 받고 바로 주소에서 지운다(`src/lib/google-id.ts`). 🔴 세션을 읽기 **전에** 처리한다.
- 12-22 전(게스트 → link·충돌 재시도) 흐름은 [DEV_261011 §5·§6](../logs/2026/10/DEV_261011.md).

## 3. 공급자별

| | Google | 카카오 |
|---|---|---|
| 방식 | **Google → 우리 주소**(`response_type=id_token`) → `signInWithIdToken` | **리다이렉트 OAuth** → `signInWithOAuth` |
| 왜 | Supabase 를 거치면 계정 선택 화면에 **"…supabase.co(으)로 이동"** 이 뜬다 | 카카오 동의 화면엔 **앱 이름·아이콘**("AXVI Agent")이 뜬다 — 바꿀 이유 없음 |
| nonce | Google 에 SHA-256 hex, Supabase 에 원문. Supabase "Skip nonce checks" **끔** | — |
| scopes | `openid email profile` | `profile_nickname profile_image account_email` **명시** — 생략 시 사진이 안 왔다(10-11 실측) |
| 버튼 | 우리가 그린 흰 버튼(공식 G 로고, 40px) — 다크에서도 흰색 | 디자인 가이드 #FEE500 · 검정 말풍선 · "카카오 로그인" · 40px |
| 이메일 | 항상 | 비즈 앱 + `account_email` 필수 동의. `email_verified: true` 로 들어온다 |

## 4. 외부 설정 (현행)

### 4-1. Supabase — 두 프로젝트

| | dev(운영도 이것) | 옛 prod(보관) |
|---|---|---|
| ref | `ghdpnuwbvlrxmxcazzci` | `gaomgqnpsjtabrvwnpad` |
| 쓰는 곳 | `.env.local`(localhost) · Preview · **`axvi.app`(운영)** — 옛 주소 `chat-agent-dev`·`chat-gem` 은 12-24 부터 `axvi.app` 으로 308 | 옛 운영(main 11-01, 로그인 이전 구조) — 12-19 부터 아무 주소도 안 붙음, 보관 |
| 콜백 | `https://ghdpnuwbvlrxmxcazzci.supabase.co/auth/v1/callback` | `https://gaomgqnpsjtabrvwnpad.supabase.co/auth/v1/callback` |

12-19 운영 전환(안 B, [DEV_261219 §11](../logs/2026/12/DEV_261219.md)): 운영도 dev Supabase 를 쓴다 — URL Configuration 의 Redirect URLs = `https://chat-agent-dev.vercel.app` · `https://chat-gem.vercel.app` · `https://axvi.app` · `https://axvi.app/**`(12-20 — 코드는 `redirectTo: window.location.origin` 이라 끝 `/` 없는 주소가 들어온다, 두 형태 다 둠), Site URL = `http://localhost:3000`(로컬 폴백). 12-24 부터 `chat-agent-dev`·`chat-gem`·`www` 는 `axvi.app` 으로 308 — 등록된 옛 주소는 남겨 둬도 된다. 주소를 새로 붙이면 Redirect URLs·카카오 지도 SDK 도메인·Google JavaScript 원본에 한 줄씩.

⚠️ 두 프로젝트가 **다른 Supabase 계정**에 있다. 콘솔 화면이 같아 착각하기 쉽다 — 항상 Callback URL 의 ref 로 확인한다.

Authentication → Providers:
- **Anonymous**: 앱이 더는 쓰지 않는다 — 꺼도 된다. **Manual linking**: 회원 전용 뒤엔 안 씀(꺼도 됨).
- **Google**: Client IDs = 아래 웹 클라이언트 · Client Secret(리다이렉트 폴백용) · **Skip nonce checks 끔** · Allow users without email 끔.
- **Kakao**: REST API Key · Client Secret Code(카카오 로그인 시크릿) · Allow users without an email **끔**. dev ✅ — 12-19 부터 운영도 dev Supabase 라 옛 prod 에는 넣지 않는다.

### 4-2. Google Cloud — 프로젝트 `Gemini-Model-Test`

- OAuth 클라이언트 **`chat-agent-web`**(웹), ID `486413513531-bq3th0te8hpdollo3q674meg6s6gvu5q.apps.googleusercontent.com` — **dev·prod 공용**.
- 승인된 JavaScript 원본: `http://localhost:3000` · `https://chat-agent-dev.vercel.app` · `https://chat-gem.vercel.app` · `https://axvi.app`(12-20) (12-25 뒤로는 안 씀. 로컬은 `127.0.0.1` 이 아니라 `localhost`).
- 승인된 리디렉션 URI: **`https://axvi.app/` · `http://localhost:3000/`**(12-25, 🔴 로그인에 필수 — 끝 `/` 까지 같아야 한다) · 위 두 Supabase 콜백(폴백). 주소를 새로 붙이면 여기에 한 줄.
- 브랜딩(앱 이름·로고)·브랜드 인증: 미완 — 팝업에 앱 이름을 띄우려면 필요.

### 4-3. Kakao Developers — 앱 **AXVI Agent**(ID 1604228, 옛 이름 Chat Agent) 하나로 dev·prod 공용

> 2026-12-13 앱 이름·회사명을 **AXVI Agent** 로 바꿈(콘솔). 아이콘도 같은 날 AXVI 정사각형 심볼(512px PNG, 213KB)로 교체. Google 동의 화면 앱 이름도 같은 날 **AXVI Agent** 로 바꿈(Google 인증 플랫폼 → 브랜딩, 로고는 비워 둠 — 올리면 인증 검토 대상). OAuth 클라이언트 이름 `chat-agent-web` 은 콘솔 식별용이라 그대로([DEV_261213](../logs/2026/12/DEV_261213.md)).

| 메뉴 | 설정 |
|---|---|
| 앱 → 일반 | 앱 이름 AXVI Agent · 아이콘(AXVI 정사각형 심볼) · 회사명 AXVI Agent · 카테고리 · 대표 도메인 `https://axvi.app`(12-20, 로그인 동작과 무관 — 동의 화면 등에 보이는 서비스 주소) |
| 비즈니스 인증 | **개인 개발자 비즈 앱**(본인인증) — 이메일 필수 동의에 필요. `biz_account_email` 항목은 쓰지 않음 |
| 카카오 로그인 → 일반 | 사용 설정 **ON** · OpenID Connect **OFF**(리다이렉트라 불필요) |
| 카카오 로그인 → 동의항목 | 닉네임 `profile_nickname` **필수** · 프로필 사진 `profile_image` **선택** · 카카오계정(이메일) `account_email` **필수[수집]** |
| 카카오 로그인 → 고급 | 로그아웃 리다이렉트 URI 없음(카카오 동반 로그아웃 미사용) · 사용자 아이디 고정 기본값 |
| 앱 → 플랫폼 키 → **Default Rest API Key** 수정 | 카카오 로그인 리다이렉트 URI = **두 Supabase 콜백**(입력 후 **＋ 로 추가 → 저장**) · 호출 허용 IP **비움**(Supabase 서버 IP 비고정) · 클라이언트 시크릿 **카카오 로그인 ON** · 비즈니스 인증 OFF |
| 웹훅(연결 해제) | 미설정 — 탈퇴 연동과 함께 후속 |

지도 앱 **지도정보개발**(1204352)은 로그인과 별개 — JavaScript SDK 도메인에 지도가 뜰 주소를 모두 등록한다(localhost 3000·3100 · `chat-agent-dev` · `chat-gem` · `axvi.app`(12-20), [PLAN_INLINE_MAP_261213](../plans/tools/PLAN_INLINE_MAP_261213.md)).

테스트 앱 Chat Agent-TEST(1604375)는 만들었지만 쓰지 않는다. 처음엔 dev 용으로 나누려 했으나 설정이 전부 원본 앱에 들어갔고, dev 콜백 미등록으로 **KOE006** 이 났다 →
원본 앱에 dev 콜백을 추가해 공용으로 정리. 오류 화면의 앱 이름과 URL 의 `client_id` 로 어느 앱인지 가린다.

### 4-4. 환경 변수 · 헤더

- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` — `.env.local` · Vercel `chat-agent`. Type **Config**(공개 값 — Secret 으로 두면 `NEXT_PUBLIC_` 경고). 빌드 타임 값이라 등록 후 재배포.
- CSP `frame-src` 에 Google 주소는 없다(12-25 — 끼워 넣는 화면이 없어짐) — [next.config.ts](../../next.config.ts)

## 5. 오류 · 진단

| 증상 | 원인 |
|---|---|
| `validation_failed: Unsupported provider: provider is not enabled` | 그 Supabase 프로젝트에서 공급자가 꺼짐(다른 프로젝트에만 설정) |
| 카카오 **KOE006** | 리다이렉트 URI 미등록 — 원본 앱 REST API 키에 그 Supabase 콜백 |
| 카카오 KOE205 | 요청한 동의항목이 설정되지 않음 |
| 카카오 사진 없음 | scopes 미명시 — identity_data 에 `avatar_url`·`picture` 가 있는지 dev DB 로 확인 |
| Google `origin_mismatch` | 승인된 JavaScript 원본에 그 주소 없음 |
| `FedCM get() rejects with NetworkError` | VS Code 내장 브라우저 등 FedCM 불완전 환경 — 일반 Chrome 에선 정상 |
| 로그인 후 다른 계정으로 돌아옴 | 주소의 `#access_token` 재사용 — §2 해시 제거가 빠졌는지 |

## 6. 남은 것

- [x] ~~폰에서 Google·카카오 로그인, 대화 주소에서 로그인~~ — 12-27 확인([DEV_261227](../logs/2026/12/DEV_261227.md))
- [ ] Supabase Anonymous 끄기 확인 · 옛 익명 계정 정리(백업 복구 연습 뒤) — 남은 TC MEM·QUO([docs/tc](../tc/TC_PENDING.md))
- [ ] 같은 이메일의 Google·카카오 자동 연결 여부(카카오 `email_verified: true`) — 갈리면 정책 결정
- [x] ~~prod: Supabase Kakao 입력 · Vercel `chat-gem` env~~ — 12-19 안 B 로 필요 없음(운영 = dev Supabase) · [x] ~~카카오 대표 도메인~~ `axvi.app`(12-20)
- [ ] 카카오 연결 해제 웹훅 · Google 브랜드 인증 — 12-20 자체 도메인 `axvi.app` 이 생겨 막혀 있던 B안(Search Console 소유 확인 → 동의 화면 승인된 도메인·브랜딩, [PLAN_AUTH_PROD_ROLLOUT §5-1](../plans/auth/PLAN_AUTH_PROD_ROLLOUT_260719.md))을 시도할 수 있다
