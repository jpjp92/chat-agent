# PLAN_MODEL_USAGE_261225 — 모델 사용량·비용 집계

> 작성: 2026-12-25 · 상태: **1~4단계 구현**(12-25, DEV_261225 §17) · 5단계 실측 ✅(9/9 일치) · SQL·운영 배포 끝(12-25 부터 쌓임) → 6단계(콘솔 비용과 비교) 남음 · 계기: Gemini 단가가 2027-01-01 에 오른다 — 그 전 며칠이라도 지금 단가의 사용량을 남겨야 앞뒤를 비교할 수 있다
> 관련: [PLAN_CODE_CLEANUP_261225](PLAN_CODE_CLEANUP_261225.md)(사용량 제한 판정 공용화) · [PLAN_MEMBERS_ONLY_261222](../auth/PLAN_MEMBERS_ONLY_261222.md)(하루 한도) · [PLAN_LANGSMITH_TRACING_261107](PLAN_LANGSMITH_TRACING_261107.md)
> 🔒 단가·한도 숫자는 이 문서와 SQL 에 쓰지 않는다. 계산 쿼리는 로컬 `.claude/ADMIN_QUERIES.md` 에 둔다.

## 1. 알고 싶은 것
1. 하루에 어느 모델을 몇 번, 토큰 얼마나 쓰는가 → 단가를 곱하면 비용
2. 사용자가 GPT 를 골랐는데 뒤에서 Gemini 를 얼마나 부르는가(라우터·검색·약·제목)
3. 유료 키가 얼마나 자주 막혀(429) 무료 키로 내려가는가
4. 검색 요금이 토큰보다 큰가

지금은 답할 수 없다. `chat_usage` 는 사용자가 **고른 계열**의 횟수만 센다. LangSmith 는 채팅 그래프 안의 호출 위주로 남고, 월 한도에 걸리면 빠지며, 토큰도 아래처럼 덜 센다.

## 2. 확인한 사실(코드, 12-25)
| 사실 | 영향 |
|---|---|
| 모델 호출은 14종이고, 공통 함수(`llmSpan`·`traceGemini`)를 거치는 것은 답변·라우터·GPT 뿐 | 나머지 자리에는 기록을 새로 단다(§4-2) |
| `llmSpan` 은 추적이 꺼져 있으면 바로 원래 호출로 빠진다 | 집계는 추적과 따로 켜져 있어야 한다 |
| 🔴 `usageOf` 가 Gemini **생각 토큰**(`thoughtsTokenCount`)과 도구 결과 토큰(`toolUsePromptTokenCount`)을 읽지 않는다. 답 토큰(`candidatesTokenCount`)에는 생각이 들어 있지 않다 | 생각은 출력으로 청구되므로 비용이 실제보다 적게 나온다. LangSmith 의 토큰 수도 같다 |
| LangChain Gemini 도 답 토큰만 준다. 합계(`total_tokens`)는 준다 | 생각 = 합계 − 입력 − 답 으로 구한다. 실제 응답으로 한 번 대조 |
| GPT 스트리밍은 완성 이벤트의 `usage` 로 센다 | 중지·끊김이면 토큰을 모른다 → "모름" 횟수로 따로 센다 |
| 로컬·Preview·운영이 같은 DB 를 쓴다 | 환경을 나눠 적지 않으면 개발 중 호출이 운영에 섞인다 |

## 3. 표 — `model_usage_daily`
한 줄 = 날짜 × 환경 × 모델 × 용도 × 키 × 고른 계열. 사용자·대화·질문은 넣지 않는다.

| 칸 | 값 |
|---|---|
| `day` | KST 날짜 |
| `env` | `production` · `preview` · `development` |
| `provider` · `model` | `gemini`·`openai` · 실제로 부른 모델 |
| `purpose` | §4-2 의 용도(열거값) |
| `key_kind` | `paid` · `free` |
| `family` | 그 턴에 사용자가 고른 계열 `gpt`·`gemini`, 채팅 밖이면 `none` |
| `calls` · `rate_limited` · `errors` · `unmetered` | 전체 · 429 · 그 밖의 실패 · 토큰을 모르는 호출 |
| `input_tokens` · `cached_tokens` · `cache_write_tokens` · `output_tokens` · `thought_tokens` | 입력(캐시 포함) · 그중 캐시 읽기 · 그중 캐시 쓰기(GPT, 단가가 다르다) · 답 · 생각. 🔴 답과 생각은 겹치지 않게: Gemini 는 원래 따로, GPT 는 `reasoning_tokens` 가 출력에 들어 있으니 빼서 넣는다 |
| `search_calls` · `search_queries` | 검색이 실제로 돈 호출 · 그 안의 검색 횟수(요금을 세는 단위가 모델마다 달라 둘 다) |

- 저장은 RPC `record_model_usage(rows jsonb)` 한 번 — 있는 줄에 더한다(동시에 와도 안 잃는다). `security definer`, **service_role 만** 실행. 표는 RLS 켜고 정책 없음.
- 하루 수십 줄이라 지우지 않는다.
- 비용은 저장하지 않고 **조회할 때** 단가표(적용 시작일 포함)를 곱한다. 단가가 바뀌거나 잘못 적었어도 지난 날짜를 다시 계산할 수 있다.

## 4. 기록하는 방법
### 4-1. 모으기와 저장
- `server/model-usage.ts`: 요청마다 메모리에 모으는 통(`AsyncLocalStorage`, `key-tier.ts` 와 같은 방식) + `recordUsage(...)` + `flushUsage()`.
- 라우트가 `runWithUsage({ family }, …)` 로 감싸고, 저장은 **답이 끝난 뒤** `after()` 에서 RPC 한 번. 사용자가 기다리는 시간은 늘지 않는다.
- 통이 없으면(하니스·수동 프로브) 아무 일도 하지 않는다.
- 기록·저장 실패는 답을 막지 않는다. 로그 한 줄만 남긴다.
- 토큰 읽기는 `tracing.ts` 의 `usageOf` 를 고쳐 함께 쓴다 → LangSmith 의 토큰 수도 같이 맞는다.

### 4-2. 다는 자리
> 구현하며 바꾼 것: Gemini SDK 는 자리마다 감싸지 않고 **클라이언트를 만드는 곳을 하나로**(`server/gemini-client.ts` `geminiClient(키, 용도)`) 모아 거기서 센다. 하니스는 `new GoogleGenAI` 를 직접 쓰는 곳을 막는다. LangChain 3곳과 GPT 는 `trackUsage` 로 감싼다.

| 용도 `purpose` | 파일 | 방법 |
|---|---|---|
| `answer` | `nodes/generator.ts` · `openai/chat.ts` | `llmSpan` 안에서 |
| `router` | `nodes/router.ts` | `llmSpan` 안에서 |
| `tool_path` | `nodes/langchain-path.ts` | 호출을 감쌈 |
| `drug_search` · `drug_image` | `drug-info-tool.ts` 두 곳 | 감쌈 |
| `law` | `law-tool.ts` | 감쌈 |
| `pill_vision` | `nodes/vision.ts` | 감쌈 |
| `pill_search` | `pill-web-search.ts` | Gemini 감쌈 · GPT 는 용도만 넘김 |
| `weather` · `weather_extra` | `weather-answer.ts` · `weather-extra.ts` | 〃 |
| `trend_search` | `trend-web-search.ts` | 감쌈 |
| `title` | `api/summarize-title` | 감쌈(채팅 밖) |
| `url_fetch` | `openai/url-fetch.ts` | 감쌈(채팅 밖) |
| `tts` | `tts/synth.ts` | 스트림 마지막 조각의 `usageMetadata`(채팅 밖) |

- 재시도도 각각 한 번으로 센다(실패한 호출은 `rate_limited`·`errors`).
- 하니스가 모델을 직접 부르는 코드를 찾아, 기록 없이 부르는 자리가 생기면 실패하게 한다. 집계는 빠진 자리가 있어도 겉으로 티가 나지 않는다.

## 5. 보는 방법(로컬 `.claude/ADMIN_QUERIES.md`)
1. 날짜별 비용(모델별) · 2. 용도별 비중 · 3. 고른 계열별 턴당 비용(`chat_usage` 횟수로 나눔) · 4. 유료 키 429 비율과 무료 키로 넘어간 비율 · 5. 토큰을 모르는 호출 비율(5% 를 넘으면 숫자를 믿지 않는다)

화면은 만들지 않는다. 모니터링 대시보드를 시작하면 이 표를 읽는다.

## 6. 순서
| 단계 | 내용 | 확인 |
|---|---|---|
| 1 | SQL(`docs/guide/db/model-usage.sql`) | 🙋 사용자가 SQL Editor 에서 **배포 전에** 한 번 실행 |
| 2 | 토큰 읽기 수정(생각·도구 결과·GPT reasoning) | 하니스: 공급자 3종 응답 표본 |
| 3 | 통·저장, `llmSpan` 연결(답변·라우터·GPT) | 하니스: 추적이 꺼져도 기록 · 동시 요청이 섞이지 않음 · 저장 실패가 답을 막지 않음 |
| 4 | 나머지 자리 연결 + 빠진 자리 검사 | 하니스 |
| 5 | 실측 — GPT·Gemini 답, 검색, 약 카드, 소리 내어 읽기 한 번씩 | 실제 응답의 토큰과 표가 같은지. **유료 호출 약 10회, $0.1 안쪽**(시작 전에 다시 알림) |
| 6 | 단가 조회 쿼리(로컬) | 배포 며칠 뒤 공급자 콘솔의 하루 비용과 비교, 차이 10% 안 |

1~4 를 한 배포로. 12-31 전에 운영에 있어야 인상 전 기록이 남는다.

## 7. 정한 것과 이유
- **회원 등급은 넣지 않는다**: 등급마다 회원이 몇 명뿐이라 사실상 개인 기록이 된다. 등급별 비용은 `chat_usage` 의 횟수 × 턴당 평균으로 어림한다.
- **LangSmith 로 대신하지 않는다**: 월 한도에 걸리면 빠지고, 채팅 밖의 호출(제목·링크·음성)이 없다.
- **호출마다 한 줄씩 남기지 않는다**: 비용을 보는 데는 하루 합계면 된다. 한 번 한 번은 LangSmith 와 `[turn]` 로그로 본다.

## 8. 위험
- 함수가 답 직후 강제 종료되면 그 요청의 기록은 사라진다. 드물고 비용 판단엔 영향이 작다.
- 배포가 SQL 보다 먼저 나가면 저장만 실패하고 답은 정상이다. 로그에 한 줄씩 쌓인다.
- 사용자가 중지한 답은 토큰을 모른다. 0 으로 넣지 않고 `unmetered` 로 드러낸다.
- 수동 프로브(`tests/manual`)는 세지 않으므로 콘솔 비용과 비교할 때 실측한 날은 뺀다.
