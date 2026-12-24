# 회원 전용 전환 — 게스트 제거 + 등급·모델별 하루 한도

> 작성: 2026-12-22 · **상태: 배포됨(`6883040`) — TC MEM·QUO 대기**(12-22, [DEV_261222 §5](../../logs/2026/12/DEV_261222.md)) · 계기: 사용자 "게스트는 없애고 로그인해서 쓰게, admin·pro·free 에 하루 한도, 모델마다 다르게"(12-21)
> 앞선 계획: [PLAN_REMOVE_GUEST_MODE_261216](PLAN_REMOVE_GUEST_MODE_261216.md)(안 A — 홈 화면은 그대로, 보내는 순간 로그인)을 잇고, 하루 한도·대화 주소(`/c/`)·12-22 데이터를 더한다.
> 🔒 한도 숫자·비용은 이 공개 문서에 쓰지 않는다(내부 정책 문서에만). 여기는 구조와 순서.

## 1. 결론
- 익명 게스트를 없애고 **Google·카카오로 로그인한 회원만** 질문·첨부를 쓴다. 홈 화면(입력창·빠른 시작·모델·언어·테마)은 로그인 없이 보인다.
- 회원에게 **등급(admin·pro·free)** 과 **모델 계열별(GPT·Gemini) 하루 한도**. admin 은 한도 없음.
- 🔴 **두 가지를 한 배포로.** 지금 회원은 유료 키로 한도 없이 쓴다 — 게스트만 없애면 누구나 무료 가입으로 무제한 유료 사용자가 된다(남용 통로가 익명 계정에서 가입으로 옮겨 갈 뿐).

## 2. 지금(12-22 코드·운영 DB 확인)
| 항목 | 지금 |
|---|---|
| 계정 | 778 중 익명 게스트 768 · 정식 회원 10. 30일 안 생기거나 들어온 게스트 318(대부분 대화 없음 — 첫 방문마다 익명 계정이 생긴다) |
| 게스트 대화 | 172명 · 201개, 그중 30일 안에 이어진 것 **8개** |
| 게스트 한도 | 채팅 누적 횟수(`GUEST_MESSAGE_LIMIT`) · 무료 Gemini 키만 · 보조 라우트(URL 읽기·약 이미지·상영표) 하루 한도(`aux-quota.sql`) · 소리 내어 읽기 차단 |
| 회원 한도 | 채팅 **없음** · 보조 라우트 **없음**(유료 스크래퍼 무제한) · 소리 내어 읽기만 하루 글자 수(`tts-quota.sql`) |
| 키 | 회원은 유료 키 먼저, 실패하면 **무료 키로 넘어감**(무료 등급 요청은 Google 제품 개선에 쓰일 수 있다고 처리방침에 적혀 있다) |
| 게스트 코드 | `ensureSession` 익명 로그인 · `useAuthSession` 연결(`linkIdentity`)·충돌 재시도 · `AuthModal` "게스트 ↔ Google" 화면 · `SidebarAccount` · `chat/route` 게스트 분기 · `chat-error-policy` `guest_capacity` · `aux-quota` · `speech` 403 · 처리방침 문구 |

## 3. 설계

### 3-1. 등급·하루 한도(서버)
| 부분 | 내용 |
|---|---|
| 등급 | `profiles.plan`(`free`·`pro`·`admin`, 기본 `free`). 사용자가 못 바꾸게 컬럼 GRANT 를 막는다 — 지금 `is_guest` 와 같은 방식. 지정은 Supabase SQL·대시보드 |
| 한도 값 | **DB 설정 테이블 `plan_limits`(등급 × 계열 → 하루 횟수, 없음 = 무제한)** — 코드·SQL 상수로 두면 공개 저장소에 숫자가 드러나고, 바꿀 때마다 배포가 필요하다. 테이블 생성 SQL 은 `docs/guide/db/`, 값은 저장소 밖에서 넣는다 |
| 사용량 | `chat_usage`(사용자·날짜(KST)·계열·횟수) + `consume_chat_quota(p_family)` RPC 가 확인·차감을 한 번에(원자적 upsert, RLS on·정책 없음 — `aux-quota.sql`·`tts-quota.sql` 패턴). 반환 `{ allowed, reason, used, limit }` |
| 세는 기준 | **사용자가 고른 모델의 계열** — 서버가 미디어·URL 때문에 다른 모델로 돌려도 고른 계열로(사용자에게 숫자가 어긋나지 않게). 0시 KST 초기화 |
| 세는 시점 | `/api/chat` 이 그래프를 돌리기 **전**에 차감. 서버 오류로 답을 못 받은 턴은 되돌림(`refund_chat_quota`, §7 정할 것). ■ 로 멈춘 턴은 센다 |
| 보조 라우트 | `consume_aux_quota` 를 회원에게도 — 등급별 하루 상한(같은 `plan_limits` 로). 지금은 게스트만 센다 |
| 소리 내어 읽기 | 지금 회원 한도 그대로(등급별로 나눌지는 §7) |
| 넘었을 때 | 429 `{ reason: 'quota', family }` → 한 줄 안내 "오늘 Gemini 사용량을 다 썼어요 · GPT 로 계속할 수 있어요" + 모델 바꾸기 버튼(4개 언어). admin 은 RPC 가 바로 허용 |

### 3-2. 게스트 제거(클라이언트·서버)
- `lib/supabase/client.ts` `ensureSession`: 익명 로그인 제거 — 세션이 없으면 `null`(오류 아님).
- `useAuthSession`: 로그아웃 상태를 정상 상태로. 브라우저에 남은 **옛 익명 세션은 시작할 때 로그아웃**. `linkIdentity`·`shouldLinkGuest`·`identity_already_exists` 재시도 제거 → Google(GIS ID 토큰)·카카오 두 갈래만.
- `App`·`useChatSessions`: 로그인 전에도 홈 화면. 세션 목록 조회는 로그인 뒤에만. 보내기·빠른 질문·첨부를 누르면 로그인 창.
- **쓰던 것 붙잡아 두기**: 로그인 창을 열 때 입력 중이던 질문·고른 모델·보던 대화 주소(`/c/<id>`)를 `sessionStorage` 에 — Google 은 같은 화면, 카카오는 리다이렉트로 `/` 에 돌아오므로 로그인 뒤 되살린다(질문은 자동 전송하지 않고 입력칸에만).
- 로그인 전 `/c/<id>` 직접 진입: 로그인 창 → 로그인 뒤 그 대화(본인 것이 아니면 지금처럼 "찾을 수 없음").
- `AuthModal`: "게스트 ↔ Google 연결" 머리·충돌 화면 제거, 로그인 이유 문구(보내기·첨부·저장)만. `SidebarAccount`: 로그인 전엔 "로그인" 한 줄.
- 서버 `requireProfile`: 세션이 없거나 `is_guest !== false` 면 **401** `{ reason: 'auth_required' }` — `chat`·`fetch-url`·`sync-drug-image`·`parse-document`·`speech`·`summarize-title`·`showtimes`·`create-signed-url`·`sessions`. `test-route-auth` 가 공개 허용목록(`client-log`·`proxy-image`) 밖 전부를 강제.
- `chat/route`: `GUEST_MESSAGE_LIMIT`·무료 키 분기·`forGuest` 제거 → 한도 확인(3-1)으로.
- 무료 Gemini 키로 넘어가는 경로: 회원 전용이 되면 없앤다(§7) — 유료 키 실패는 재시도·다른 모델 강등으로.
- 처리방침·약관: 익명 식별자·게스트 횟수 제한·"게스트는 무료 등급" 문구를 회원 전용·하루 한도로.

### 3-3. Supabase·데이터
- 배포 **뒤** Authentication → Providers → **Anonymous 끄기**(먼저 끄면 배포 전 앱이 첫 방문에 실패한다).
- (선택) Manual linking 끄기 — `linkIdentity` 를 안 쓴다.
- 남은 익명 계정·대화는 안정된 뒤 SQL 로 정리(`auth.users` 삭제 → 대화·메시지 cascade). **지우기 전에 다시 확인받는다**(§7).

## 4. 배포 순서
1. SQL(dev Supabase = 운영): [member-quota.sql](../../guide/db/member-quota.sql) — `profiles.plan` · `plan_limits` · `chat_usage` · `consume_chat_quota`·`refund_chat_quota`·`get_chat_quota` · `consume_aux_quota` 회원 분기 ✅ 12-22. **값 넣기(저장소 밖) — 앱보다 먼저 필수**: 앱이 fail-closed 라 값이 없으면 free·pro 채팅이 503. 등급 지정(admin·pro)은 저장소 밖 관리 쿼리로 ✅ 12-22. 관리용 뷰 [admin-members.sql](../../guide/db/admin-members.sql) ✅.
2. 앱 배포(한도 + 게스트 제거 한 번에) → 운영 TC([TC_PENDING §0](../../tc/TC_PENDING.md)) — free 테스트 계정으로 질문 한 번(값이 들어갔는지).
3. Supabase Anonymous 끄기.
4. 1~2주 뒤 익명 계정 정리 — 백업·대상 수 확인받은 뒤. 외부 테스터에게 "이제 로그인 필요, 익명 대화는 이어지지 않음"을 미리 알린다.

## 5. 검증
- 하니스(12-22 결과): 새 [test-member-quota](../../../tests/test-member-quota.mts)(계열·fail-closed·admin 통과·되돌리기 조건·401/429/503·로그인 복귀 경로·공개 저장소 숫자 없음) · [test-google-id](../../../tests/test-google-id.mts)(연결·충돌 제거, 익명 로그인 없음 22/22) · `test-chat-models`·`test-chat-route`·`test-stop-response` 갱신. 옛 익명 세션 로그아웃은 하니스 없이 TC MEM-7.
- SQL: dev 에서 RPC 동시 호출(같은 사용자 두 턴 동시)로 한도 넘지 않음 확인.
- 4단계 verify(넓은 변경) ✅ 12-22 — knip·strict tsc·lint:split·하니스 81개 실패 0.

## 6. 사용자 TC
원본은 [TC_PENDING §0](../../tc/TC_PENDING.md)(MEM-1~8 · QUO-1~5) — 배포 뒤.

## 7. 정한 것(12-22)
| # | 항목 | 결정 |
|---|---|---|
| 1 | 한도 숫자 | 내부 정책 제안값 그대로 — DB `plan_limits`(값은 저장소 밖) |
| 2 | 서버 오류 턴 | 되돌림 — 차감된 턴이고 모델 전 URL 실패, 또는 error·empty 인데 **답 글이 하나도 안 나간** 턴만 한 번(12-23 보안 검토: 스트리밍으로 일부를 받은 뒤 오류면 되돌리지 않음), service_role 만. ■ 중지는 센다 |
| 3 | 한도 확인 실패 | 🔴 **막기(fail-closed)** — 처음 제안(허용 + 로그)을 외부 검토 뒤 뒤집음: 채팅 라우트는 한도 확인 전에 DB 에서 프로필을 읽어 DB 장애면 어차피 실패하고, 반대로 SQL 보다 먼저 배포·값 누락이면 전원 무제한이 된다. RPC 실패·값 없음 → 503, admin 만 통과(프로필의 `plan` 으로). 보조 라우트도 RPC 실패 → 503 |
| 4 | 회원의 무료 Gemini 키 경로 | 없앰(`paid-first` 쿨다운 때 무료로 안 내려감은 `GEMINI_PAID_ONLY` 스위치, 기본 꺼짐) |
| 5 | 익명 계정·게스트 대화 | 옮기지 않음. 1~2주 뒤 백업·확인 뒤 삭제 |
| 6 | 남은 횟수 | 계정 메뉴에 "오늘 남은 횟수" |
| 7 | 소리 내어 읽기 | 그대로 |
| 8 | 분당 요청 제한 | 다음 — 하루 한도·원자적 차감이 비용 상한을 막는다. 운영 로그를 본 뒤 |

## 8. 위험
| 위험 | 대응 |
|---|---|
| SQL·값보다 앱이 먼저 나감 | 배포 순서 1 → 2. fail-closed 라 무제한이 아니라 503(바로 드러남) — free 계정 TC 로 확인 |
| Anonymous 를 너무 일찍 끔 | 앱 배포·확인 뒤에만 |
| 카카오 리다이렉트로 쓰던 질문 사라짐 | `sessionStorage` 보관 · TC MEM-4 |
| 동시 요청으로 한도 초과 | RPC 원자적 upsert(조건부 갱신) · dev 동시 호출 확인 |
| 한도 숫자가 공개 저장소에 드러남 | 값은 DB(`plan_limits`)에만, 저장소 SQL 은 테이블 구조만 |
