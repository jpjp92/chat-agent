# 응답 중지(■) 버튼

- 작성일: 2026-12-18 KST
- 상태: 구현 완료·커밋 대기 — 실측·배선 [DEV_261218 §9](../../logs/2026/12/DEV_261218.md), 사용자 TC STOP-1~7
- 12-26: 운영에서는 ■ 가 서버에 닿지 않아(Vercel `supportsCancellation` 꺼짐) §2 「서버」 가 동작하지 않는다 — 다 쓴 답이 저장된다. 켜지 않기로 했다([DEV_261226 §30·§31](../../logs/2026/12/DEV_261226.md))
- 계기: 사용자 요청 — 응답을 기다리는 동안 전송 버튼을 ■(중지)로. 입력칸은 지금처럼 잠금 유지
- 관련: [PLAN_IMPROVEMENT_ORDER_261218](../roadmap/PLAN_IMPROVEMENT_ORDER_261218.md) 1-2 · TC [PLAN_IMPROVEMENT_TC_261218](../roadmap/PLAN_IMPROVEMENT_TC_261218.md) §1-2

## 1. 지금
| 부분 | 동작 | 위치 |
| --- | --- | --- |
| 입력 | 응답 중(`isTyping`)엔 입력칸·전송·끌어놓기 비활성 | `App.tsx` `disabled={isTyping \|\| isAuthLoading}` |
| 요청 취소 | 25 s 무활동 감시만 `abort()` — `AbortError` 를 "응답을 받지 못했습니다" 로 바꿔 **자동 재시도 1회** | `services/geminiService.ts` `streamChatResponse`, `src/hooks/useChatStream.ts` |
| 서버 | 그래프를 끝까지 돌려 **다 만든 뒤** 답 저장. 화면이 끊겨도 계속 생성·저장 | `app/api/chat/route.ts` |
| 모델 호출 | 각자 `AbortSignal.timeout` 만 — 요청 끊김과 이어지지 않음, 끊기면 시간 초과로 보고 재시도·폴백 | `generator.ts`·`langchain-path.ts`·`server/openai/chat.ts` |

그래서 화면만 끊으면: 재시도가 돌고, 서버는 끝까지 생성(비용)·전체 답 저장 → 새로고침하면 멈춘 답이 다 쓴 답으로 바뀐다.

## 2. 설계
### 화면
- `ChatInput`: 응답 중이면 전송 자리의 채운 원이 ■ 로 바뀌고 눌린다(`type="button"`, `aria-label` "응답 중지"). 입력칸은 잠금 유지.
- `useChatStream`: 보낼 때마다 사용자 중지용 `AbortController` — `stopStreaming()` 이 abort. `streamChatResponse` 는 사용자 중지를 무활동 중단과 구분해 **던지지 않고 끝내고**(재시도 없음) `onStopped` 를 부른다.
- 메시지: 받은 데까지 두고 `isStopped` 표시 → 말풍선 아래 한 줄 "응답을 중지했습니다". 아무것도 못 받았으면 그 한 줄만.

### 서버
- 요청 단위 중지 신호 `server/turn-abort.ts`(AsyncLocalStorage — `key-tier.ts` 와 같은 방식, 호출처를 인자로 바꾸지 않는다). `route.ts` 가 `req.signal` abort·스트림 `cancel()` 에서 중지.
- 그래프: `streamEvents` 에 `signal` 을 넘기고, 이벤트 루프는 중지되면 빠져나온다.
- 모델 호출: 답을 만드는 호출(Gemini SDK 시도 데드라인·LangChain 경로·OpenAI 요청)의 신호에 중지 신호를 합친다(`AbortSignal.any`). 중지 뒤엔 재시도·폴백하지 않는다.
- 저장: 중지되면 그때까지 나간 본문만 저장(비어 있으면 저장 안 함). 로그 `outcome: 'stopped'`, 오류로 세지 않는다.

### 하지 않는 것
- 중지 표시를 DB 에 남기기(새 컬럼) — 새로고침하면 받은 데까지의 글만 보인다. 필요하면 나중에.
- 라우터·검색 보조 호출 등 짧은 호출은 그대로(그래프가 다음 단계로 안 넘어가면 충분).
- OpenAI 는 응답 API 를 스트리밍 없이 부르므로 연결을 끊어도 공급자 쪽 생성이 끝까지 갈 수 있다 — 우리 쪽 대기·저장만 멈춘다.

## 3. 완료 조건
- 하니스: 중지 신호 합치기·중지 뒤 재시도 안 함·화면 쪽 사용자 중지 ≠ 무활동 중단, 버튼 배선.
- 로컬 실측(회원 키, 3~4회 · < $0.01): 생성 중 중지 → 서버 로그 `stopped`, 저장된 본문 = 화면 본문, 모델 호출이 끊김.
- TC: §1-2 STOP-1~6.
