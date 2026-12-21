# 답을 흘려 보내기 — 첫 글자까지의 지연 줄이기

> 작성: 2026-12-21 · **상태: 계획** · 계기: 사용자 "LangSmith·Supabase 기록에서 지연 생길 만한 곳 찾아 개선"(12-21) · 측정 [DEV_261221 §4](../logs/2026/12/DEV_261221.md)

## 1. 측정(LangSmith 운영 루트 run, 12-08~12-21 KST, 183턴)
| 묶음 | 턴 수 | 전체 p50 | p90 | 최대 |
|---|---|---|---|---|
| 전체 | 183 | 4.7 s | 14.4 s | 53.3 s |
| gpt-6-luna | 112 | 4.0 s | 9.0 s | 25.9 s |
| gpt-5.6-luna | 41 | 9.7 s | 23.7 s | 38.3 s |
| gemini-3.8-flash | 22 | 4.6 s | 18.3 s | 53.3 s |
| 검색(사용자가 요청) | 9 | 17.4 s | 29.1 s | 38.3 s |
| 검색(라우터 판단) | 26 | 8.2 s | 16.1 s | 25.4 s |

- 라우터 `routerMs` p50 759 ms·p90 1,033 ms(매 턴 생성 앞에 직렬) · DB 저장 `saveMs` p50 56 ms·p90 106 ms — **DB 는 병목이 아니다**.
- 가장 느린 10턴의 단계: 병원 도구(심평원 무응답) 25~50 s 3건(12-13 장애 — 그날 카카오 대체·3분 차단기로 이미 대응), 나머지 7건은 **생성 호출 하나가 턴의 95% 이상**(`openai_initial` 21~37 s, 전부 gpt-5.6-luna·검색 또는 URL).

## 2. 원인 — 대부분의 턴이 답을 다 만든 뒤 한 번에 보낸다
| 경로 | 지금 | 첫 글자까지 |
|---|---|---|
| GPT(`server/openai/chat.ts`) | Responses API 비스트리밍 — 답 전체를 받은 뒤 `generator` 끝(`on_chain_end`)에 한 번에 | = 턴 전체(p50 4.0 s, 검색 17 s) |
| Gemini 일반(`generator.ts` SDK 경로) | `models.generateContent` 단발 — 같은 자리에서 한 번에 | = 턴 전체 |
| Gemini 도구 경로(`langchain-path.ts`) | `on_chat_model_stream` 토큰 스트리밍 | 첫 토큰 |

GPT 턴(153/183)은 전부 첫째 경로, Gemini 턴도 도구를 쓰지 않으면 둘째 경로다(경로별 턴 수는 0단계 메타로 센다). 사용자는 대기 표시(Thinking Orb)만 보다가 답이 통째로 뜬다.

## 3. 방안
| 안 | 내용 | 판단 |
|---|---|---|
| **0. 측정 먼저** | `[turn]`·LangSmith 메타에 `firstTextMs`(요청 시작 → 첫 글자 전송) — 지금은 "전체 시간"만 있다 | **먼저** — 1·2 의 효과를 같은 자로 잰다. 코드 몇 줄 |
| **1. GPT 스트리밍** | 답 글을 쓰는 호출(함수 도구가 없으면 initial, 있으면 followup)만 `stream: true`(SSE `response.output_text.delta`) → 조각을 그대로 내보낸다. 출처(annotations)·사용량은 `response.completed` 에서 | **다음** — 턴의 84%(gpt 153/183). 출처 링크가 본문에 이미 박혀 와 후처리가 적다 |
| 2. Gemini 일반 경로 스트리밍 | `generateContentStream` | 1 뒤 — Gemini 인용(`applyGeminiCitations`)이 **완성된 본문의 위치**로 `[n](url)` 을 심는다 → 흘린 본문을 끝에 "인용 붙은 본문으로 바꾸기" 이벤트가 필요(클라이언트 변경) |
| 3. 라우터 병렬화 | 라우터(0.76 s)와 생성을 겹치기 | 안 함 — 생성 프롬프트가 라우터 의도에 달려 있다. 겹치려면 추측 생성(비용 2배) |
| 4. 새 대화 첫 메시지의 세션 생성 왕복 | 클라이언트가 `POST /api/sessions` 를 기다린 뒤 `/api/chat` | 0 에서 클라이언트 쪽도 잰 뒤 판단 — 서버가 대화를 같이 만들면 왕복 하나가 준다 |

## 4. 1단계(GPT 스트리밍) 구현 메모
- 조각 내보내기: generator 안에서 LangGraph 사용자 이벤트(`dispatchCustomEvent`)로 조각을 보내고 `stream-dispatch` 가 `text` 이벤트로 — Gemini 도구 경로와 같은 누적(`st.fullAiResponse`)을 써서 끝의 `on_chain_end` 가 **두 번 보내지 않게**(DEV_260831 중복 답 함정).
- 재시도: 첫 조각 전 실패만 지금처럼 재시도. 조각이 나간 뒤 실패는 나간 만큼 저장하고 끝(응답 중지 ■ 와 같은 처리, `5061333`).
- SMILES 루프 방어(`dropBrokenSmilesBlocks`)는 완성본에 돈다 → 흘리는 동안 열린 ```` ```json:smiles ```` 블록은 닫힐 때까지 붙잡아 두고, 상한을 넘으면 버린다([PLAN_SMILES_LOOP_GUARD_261212](PLAN_SMILES_LOOP_GUARD_261212.md) §5 "스트림 중 끊기" 가 이것).
- 반복 문자 압축(`(.)\1{49,}`)·가짜 인용 제거는 조각 경계에 걸리므로 끝의 몇 글자를 보류(Gemini 도구 경로 `lcCitationBuffer` 와 같은 방식).
- PDF 링크 실패 → Gemini 재호출은 첫 조각 전에 나는 오류라 그대로.
- 문자 체계 혼입 검사·"오늘" 정정 한 줄은 완성본에서 — 지금처럼 끝에.

## 5. 확인
- 하니스: SSE 조각 파서(`response.output_text.delta`·`completed`·오류 이벤트), 중복 전송 없음, 첫 조각 뒤 실패 처리, SMILES 블록 보류.
- 실측(회원 키): gpt-6-luna·gpt-5.6-luna × 일반·검색·함수 도구·카드 의도 — 답 본문이 비스트리밍과 같은지, `firstTextMs`. 약 20턴 ≈ $0.06.
- 사용자 TC: 폰에서 GPT 답이 글자부터 흘러나오는지, 카드 든 답·검색 답·응답 중지(■).

## 6. 순서
0(측정) → 1(GPT) → 배포 뒤 `firstTextMs` 비교 → 2(Gemini) 판단.
