# 대화마다 주소 `/c/<uuid>`

> 작성: 2026-12-21 · **상태: 구현·커밋(`c71dbfe`·경쟁 상태 `6efb243`) · 운영 배포 — TC CHU 남음**(12-21, [DEV_261221 §1](../../logs/2026/12/DEV_261221.md)) · 계기: 사용자 "세션이랑 사이드바 기록마다 뒤에 uuid 처럼 붙게 — GPT·Claude 도 그렇지 않아?"(12-20, 경로는 `/c/` 로 결정)
> TC 결과는 [docs/tc](../../tc/README.md) 에 적는다(12-22 부터 — 이 문서의 TC 표는 정의).
> 앞선 설계: [PLAN_APP_ROUTING_260802](PLAN_APP_ROUTING_260802.md) — 뼈대(`history.pushState`, 사용자 행동에서만 주소 갱신, 딥링크 단건 조회, `noindex`)는 그대로 잇고, 그 뒤 바뀐 코드(첫 메시지에 대화 생성 · 계정 전환 새로고침 · 도메인 `axvi.app`)를 반영한다.

## 1. 결론
- 대화를 고르면 주소가 `/c/<세션 UUID>`, 새 채팅은 `/`. 새로고침·뒤로가기·새 탭·북마크가 그 대화로 돌아온다(ChatGPT `/c/<id>` 와 같은 형식).
- **공유 링크가 아니다** — 메시지는 RLS 로 본인 것만 조회된다. 남의 주소·지운 대화·잘못된 주소는 `/` 로 보내고 한 줄 안내.
- 주소만 바꾸는 `window.history.pushState`/`replaceState`(Next.js 16 이 공식 지원, `node_modules/next/dist/docs/app/guides/single-page-applications.md`) — `router.push` 는 앱 트리를 다시 그려 **답 스트리밍이 끊기므로 쓰지 않는다**.

## 2. 지금 구조(12-21 코드)
- 앱은 `app/page.tsx`(client, `App` 을 `ssr: false` 로) 하나. 어떤 대화인지는 `useChatSessions` 의 `currentSessionId` 상태에만 있다.
- 세션 ID 는 DB `chat_sessions.id`(UUID). 목록은 30개씩(`GET /api/sessions?offset&limit`), 메시지는 `GET /api/sessions?session_id=` — **남의 세션·없는 세션이 둘 다 빈 배열**이라 "못 찾음"을 가를 수 없다. 형식이 틀린 ID 는 DB 오류(500)가 된다.
- 새 채팅은 DB 세션을 만들지 않고 빈 화면만(`createNewSession`), **첫 메시지 때 `useChatStream` 이 세션을 만든다**(DEV_261016).
- 계정 동작은 끝에 `reloadWithoutAuthHash()`(지금 경로로 새로고침): 게스트 → Google 연결(같은 uuid — 대화 이어짐), 다른 Google 계정 로그인, 로그아웃. 카카오는 리다이렉트라 `redirectTo: origin` 으로 `/` 에 돌아온다.
- Vercel Web Analytics·Speed Insights 패키지 없음 — 방문 경로 수집에 UUID 가 쌓일 걱정 없음.

## 3. 설계

### 3-1. 파일
| 파일 | 내용 |
|---|---|
| `lib/chat-route.ts`(새) | `chatPath(id \| null)` → `/c/<id>` 또는 `/` · `routeFromPath(pathname)` → home / chat(id, 소문자) / bad(`/c/` 뒤가 uuid 아님) · `isSessionId` · `setChatUrl`(같은 주소면 안 쌓음)·`claimHomeUrl`(아직 `/` 일 때만) — 경로 규칙 한 곳 |
| `app/c/[sessionId]/page.tsx`(새, 서버) | `metadata.robots = { index: false }` + 같은 앱 셸 렌더 |
| `app/AppShell.tsx`(새, client) | 지금 `app/page.tsx` 본문(ErrorBoundary + dynamic App)을 옮김 — `/` 와 `/c/[id]` 가 같은 셸 |
| `src/hooks/useChatSessions.ts` | 주소 갱신·딥링크 열기·`popstate` |
| `src/hooks/useChatStream.ts` | 첫 메시지로 세션이 생기면 `replace('/c/<새 id>')` |
| `app/api/sessions/route.ts` | `session_id` 가 UUID 가 아니면 400, 세션 행이 없으면(RLS 로 남의 것 포함) 404, 있으면 `{ session, messages }` |
| `src/hooks/useAuthSession.ts` | 계정이 바뀌는 새로고침은 `/` 로(아래 3-4), 복귀 주소 끝 `#` 제거 |

`App` 은 처음 그릴 때 `window.location.pathname` 을 읽는다(`ssr: false` 라 prop 으로 넘길 필요 없음).

### 3-2. 주소를 바꾸는 자리 — **사용자 행동에서만**
| 동작 | 주소 | 히스토리 |
|---|---|---|
| 사이드바에서 대화 고름(`selectSession`) | `/c/<id>` | push |
| 새 채팅(`createNewSession`) | `/` | push |
| 첫 메시지로 세션 생성(`useChatStream`) | `/c/<새 id>` | **replace** — 빈 `/` 가 뒤로가기에 끼지 않게(ChatGPT 와 같음) |
| 보던 대화 삭제(`removeSession`) | `/`(새 채팅 — 구현 때 바꿈: 다음 대화로 옮기던 기존 코드는 메시지를 안 불러와 빈 대화로 열렸다) | **replace** — 지운 주소가 히스토리에 남지 않게 |
| 뒤로·앞으로(`popstate`) | — | 주소 → 상태(push 없이 고르기) |
| 다른 사용자의 캐시를 버릴 때(소유자 바뀜) | `/` | replace |

🔴 08-02 함정 그대로: 인증 초기화 중 `userId` 가 잠깐 null 이라 `currentSessionId` 가 null 이 된다. 주소를 `currentSessionId` 에 맞춰 따라가게 짜면 **딥링크가 그 순간 지워진다** → 위 표의 행동에서만 갱신한다.

### 3-3. 딥링크 열기(`/c/<id>` 로 처음 들어옴)
1. 주소에서 id 를 읽어 두고(형식이 틀리면 바로 `/` replace + 안내), 인증과 첫 목록 로드가 끝날 때까지 기다린다.
2. 목록에 있으면 그대로 연다.
3. 없으면(30개 밖) 단건 조회 — 200 이면 목록 **끝**에 붙여 연다(구현 때 바꿈: 스트림·제목 갱신이 목록을 고치므로 목록 밖에 두면 갱신이 사라진다. 첫 페이지보다 오래된 대화라 날짜순 자리도 끝, "더 불러오기"는 id 로 중복을 거른다).
4. 404·400 이면 `/` 로 replace + 한 줄 안내 "대화를 찾을 수 없습니다"(4개 언어 — 언어 목록은 상수 한 곳, ja·zh 확장 예정).

### 3-4. 계정과 주소
| 동작 | 지금 | 바꾼 뒤 |
|---|---|---|
| 게스트 → Google 연결(같은 uuid) | 같은 경로 새로고침 | 그대로 — 보던 대화가 이어진다 |
| 다른 Google 계정으로 로그인 · 로그아웃 | 같은 경로 새로고침 | **`/` 로** — 남의 대화 주소로 "찾을 수 없음" 안내가 뜨지 않게 |
| 카카오 로그인 | `/` 로 돌아옴 | 그대로(보던 대화로 돌아가는 건 하지 않음 — `redirectTo` 에 경로를 실으면 Supabase Redirect URLs 와이드카드에 기대게 된다) |
| 복귀 주소 끝 `#` | supabase-js 가 해시를 비울 때 남음 | 세션이 잡힌 뒤 해시가 비었으면 `replaceState` 로 뗀다 |

### 3-5. 하지 않는 것
- 공유 링크(공개 스냅샷 테이블이 필요한 별건) · 모달·설정의 URL 화 · `router.push`/`<Link>` 전환 · 카카오 로그인 뒤 보던 대화 복귀.

## 4. 위험
| 위험 | 대응 |
|---|---|
| Next 가 `pushState` 로 쌓인 항목의 뒤로가기에서 다시 그리기(리마운트)를 하면 스트림이 끊긴다 | 공식 지원 경로라 트리를 그대로 두는 게 기대 동작 — 사용자 TC CHU-4(답 받는 중 뒤로가기)로 확인. 끊기면 `popstate` 에서 상태만 바꾸고 Next 쪽은 `replaceState` 로 맞추는 방식으로 |
| `/c/[id]` 직접 진입 때 인증 초기화 구간에 주소가 지워짐 | 3-2 — 행동에서만 갱신, 하니스로 고정 |
| 단건 조회 API 변경이 다른 호출을 깨뜨림 | 응답에 `session` 만 더함(`messages` 그대로), 400·404 는 지금 500·빈 배열이던 경우만 |
| 로그아웃 → `/` 이동이 iOS 키보드 보정·카카오 흐름과 엉킴 | 새로고침 대상 경로만 바뀜 — 동작 순서 그대로 |

## 5. 검증
- 하니스(새) `test-chat-route` — `chatPath`·`sessionIdFromPath`(UUID 형식, `/c/` 아닌 경로, 대문자·끝 `/`·쿼리), 주소 갱신 표(3-2)의 순수 판단부, 인증 중 null 에서 주소를 건드리지 않음.
- `test-route-auth` 그대로 통과(세션 라우트 인증 경로 불변) + 세션 라우트 400·404 판단.
- 넓은 변경(파일 추가·훅 3개) → 4단계 별도 호출.

## 6. 사용자 TC
| TC | 확인 | 기대 | 결과 |
|---|---|---|---|
| CHU-1 | 사이드바에서 대화 고르기 | 주소가 `/c/<id>`, 새로고침해도 그 대화 | |
| CHU-2 | 새 채팅 → 첫 메시지 | `/` → 보내는 순간 `/c/<새 id>`, 뒤로가기에 빈 `/` 가 끼지 않음 | |
| CHU-3 | 대화 A → B → 뒤로가기 → 앞으로가기 | A ↔ B 로 바뀜, 페이지 새로고침 없음 | |
| CHU-4 | **답을 받는 중에** 다른 대화 → 뒤로가기 | 스트림이 끊기지 않고 답이 끝까지 저장됨 | |
| CHU-5 | 오래된 대화(30개 밖) 주소를 새 탭에 붙여넣기 | 그 대화가 열림 | |
| CHU-6 | 지운 대화·남의 대화·`/c/abc` | `/` 로 + "대화를 찾을 수 없습니다" | |
| CHU-7 | 보던 대화 삭제 → 뒤로가기 | 지운 대화로 가지 않음 | |
| CHU-8 | `/c/<id>` 에서 로그아웃 · 다른 계정 로그인 | `/` 로, 안내 없음 | |
| CHU-9 | 게스트 대화 중 Google 연결 | 같은 `/c/<id>` 그대로, 대화 이어짐 — 게스트 제거 예정이라 참고만 | |
| CHU-10 | 카카오 로그인 뒤 주소 | `axvi.app/` (끝 `#` 없음) | |
| CHU-11 | 폰(아이폰 사파리·크롬, 안드로이드) | 1~3 같음, 스와이프 뒤로가기 포함 | |

## 7. 결과(12-21)
- 구현: 3-1 표 그대로(+ 위 두 군데 바꿈). 하니스 `test-chat-route` 43/43, `test-route-auth` 17/17, `tsc -p .`·strict tsc 통과.
- 화면 확인 전 — Preview 배포 뒤 §6 CHU-1~11.

## 8. 후속 — 경쟁 상태(12-21 외부 검토, 코드 확인)
| 자리 | 문제 | 고칠 것 |
|---|---|---|
| `useChatSessions` `openById` | 30개 밖 대화 A 를 불러오는 동안 B 로 옮기면, A 의 늦은 응답이 `setCurrentSessionId(A)` 로 화면을 A 로 되돌린다(주소는 B). 404 면 B 의 주소까지 `/` 로 지운다 | 응답 뒤 **주소가 아직 A 일 때만** 화면을 바꾸고 404 처리. 아니면 목록에만 넣는다 |
| `useChatStream` 첫 메시지 | 대화 생성(`createSession`) 중 다른 대화로 옮기면 화면이 새 대화로 돌아간다(주소는 `claimHomeUrl` 이 지킴) | 아직 `/` 일 때만 화면을 옮긴다 — 답은 어느 쪽이든 새 대화에 저장 |
| `selectSession`(기존) | 메시지 로딩 표시(`isLoadingMessages`)를 요청끼리 공유 — 앞 요청의 `finally` 가 뒤 요청 로딩을 끔 | 같이 — 요청이 지금 대화일 때만 끈다 |

하니스 `test-chat-route` 에 "응답 뒤 주소 확인" 배선을 더한다. 상태: 수정 12-21([DEV_261221 §5](../../logs/2026/12/DEV_261221.md)).
