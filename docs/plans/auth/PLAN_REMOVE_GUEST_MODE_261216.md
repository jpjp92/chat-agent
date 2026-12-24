# 게스트 모드 제거 · 회원 전용 전환 (안 A: 홈 화면 노출 + 첫 전송 시 로그인)

- 작성일: 2026-12-16 KST
- 기준 브랜치: `dev` (`904b4da`)
- 상태: **12-22 [PLAN_MEMBERS_ONLY_261222](PLAN_MEMBERS_ONLY_261222.md) 로 이어감** — 안 A 그대로, 하루 한도·대화 주소·12-22 데이터를 더함
- 관련 문서: [REF_Auth](../../guide/REF_Auth.md) · [REF_Security](../../guide/REF_Security.md)

---

## 1. 배경 및 목적

현재 앱은 첫 방문 시 Supabase `signInAnonymously()`로 익명 게스트 계정을 자동 생성한다.
- **보안·비용 리스크**: 시크릿 창으로 익명 계정을 무제한 발급하면 게스트 한도(`GUEST_MESSAGE_LIMIT`·`aux-quota`)를 우회해 유료 스크래퍼(ScrapingBee·browserless)·Storage·API를 소진할 수 있다.
- **인증·DB 복잡도**: `ensureSession` 중복 생성 방지, `shouldLinkGuest` → `linkIdentity` → `identity_already_exists` 충돌 재시도, 일회성 고아 익명 유저 누적의 원인이 전부 게스트 모드다.
- **품질 일관성**: 게스트는 무료 Gemini 키(`free` 티어·429·`guest_capacity`)를 타서 첫인상이 저하될 수 있다.

**선택안 (안 A)**: 익명 계정을 완전히 제거하되 빈 로그인 벽 대신 **홈 화면(입력창·빠른 시작 질문·모델 선택·언어/테마)은 로그인 없이 그대로 노출**하고, 사용자가 **메시지 전송·첨부·프로필 편집을 시도하는 순간 Google GIS·카카오 로그인 모달**을 띄운다.

---

## 2. 변경 범위

### 2-1. 클라이언트 인증 단순화 (익명 생성 0)
- **`lib/supabase/client.ts`**: `ensureSession()`의 `signInAnonymously()` 제거 → 기존 세션이 있으면 `userId`, 없으면 `null` 반환.
- **`src/hooks/useAuthSession.ts`**:
  - 비로그인(`currentUser = null`)을 에러가 아닌 정상 상태로 처리.
  - 기존 브라우저에 구 익명 세션(`is_guest === true`)이 남아 있으면 시작 시 자동 `signOut()` 후 비로그인 홈으로 전환.
  - `linkIdentity`·`shouldLinkGuest`·`identity_already_exists` 충돌 분기 제거 → Google GIS(`signInWithIdToken`) + 카카오(`signInWithOAuth`) 2줄 직선 흐름으로 단순화.
  - 로그아웃 시 익명 재로그인 없이 비로그인 홈으로 복귀.
- **`App.tsx` · `src/hooks/useChatSessions.ts`**:
  - `currentUser === null`이어도 홈 화면(사이드바·입력창·빠른 시작 질문) 정상 렌더, DB 세션 조회는 로그인 상태에서만 실행.
  - 비로그인 상태에서 메시지 전송·빠른 질문 클릭·파일 첨부 시 `AuthModal`을 열고, 입력 중이던 질문 텍스트는 `sessionStorage`에 임시 보관해 로그인(Google 팝업·카카오 리다이렉트) 완료 직후 복원.
- **`components/AuthModal.tsx` · `components/SidebarAccount.tsx`**:
  - 게스트 충돌 안내 화면 제거, 비로그인 상태 표시("로그인") 및 4개 언어 문구 정돈.

### 2-2. 서버·API 보안 경계 강화 (정식 회원 전용)
- **`lib/supabase/route.ts` (`requireProfile`)**: 세션 없거나 `profile.is_guest !== false`이면 **401 Unauthorized**(`{ error: 'Login required', reason: 'auth_required' }`)로 일괄 차단.
  - 적용 라우트: `/api/chat`, `/api/fetch-url`, `/api/sync-drug-image`, `/api/parse-document`, `/api/speech`, `/api/summarize-title` 전체.
- **`app/api/chat/route.ts` · `app/api/summarize-title/route.ts`**: `GUEST_MESSAGE_LIMIT`·`free` 키 분기 제거, 전원 `paid-first` 통일.
- **`server/chat-error-policy.ts` · `lib/limits.ts`**: 미사용 게스트 전용 오류(`guest_capacity`)·한도 정리(knip 확인).
- **`server/aux-quota.ts`**: 기존 호출 호환 유지 또는 회원 전용 안전 상한으로 정리(별도 판단).

### 2-3. DB & Supabase 외부 설정
- **DB 스키마 변경 없음**: `profiles.is_guest` 컬럼과 기존 트리거는 기존 정식 회원 데이터 호환을 위해 그대로 유지한다.
- **Supabase 콘솔 (dev → prod 순서)**:
  1. Authentication → Providers → **Anonymous 끄기**.
  2. (선택) **Manual linking 끄기** (`linkIdentity` 미사용).
  3. 기존 고아 익명 유저 정리는 배포 안정화 후 별도 SQL로 진행.

---

## 3. 검증 및 문서 계획

### 자동 검증
- `tests/test-google-id.mts`: `linkIdentity`·충돌 케이스 제거 및 회원 전용 Google GIS·카카오 로그인 배선 갱신.
- `tests/test-route-auth.mts` · `tests/test-chat-models.mts`: `requireProfile`의 `is_guest !== false` 401 거부 회귀 검증 추가.
- 4단계 저메모리 verify (`npm run lint:dead` → `strict tsc` → `npm run lint:split` → `CI=true TEST_JOBS=2 npm test`).

### 문서 현행화
- `docs/guide/REF_Auth.md` (흐름도·규칙·Supabase Anonymous 끔 반영)
- `docs/guide/REF_Security.md` (정식 회원 전용 API 경계 반영)
- `docs/logs/2026/12/DEV_261216.md` · 월별 `README.md` · `docs/DEV_HISTORY.md` · `.claude/TODO.md`

### 배포 후 사용자 수동 TC (호출 0 ~ 소량)

| TC | 동작 | 기대 결과 |
|---|---|---|
| AUTH-01 | 시크릿 창 첫 방문 | 로그인 없이 홈 화면 정상 표시, 네트워크에 `signInAnonymously` 호출 0 |
| AUTH-02 | 비로그인 상태에서 질문 입력 후 전송 클릭 | 로그인 모달 표시, 질문 텍스트 유지 |
| AUTH-03 | Google GIS 로그인 완료 | 세션 복원 + 보관된 질문 복원 + 정상 응답 |
| AUTH-04 | 카카오 리다이렉트 로그인 완료 | URL 해시 제거 + 세션 복원 + 보관된 질문 복원 |
| AUTH-05 | 비로그인 상태에서 `/api/chat`·`/api/fetch-url` 직접 호출 | `401 Unauthorized` 반환 |
| AUTH-06 | 로그아웃 | 비로그인 홈 화면 복귀, 새 익명 계정 생성 0 |
