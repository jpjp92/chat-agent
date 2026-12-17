# REF_ExternalAgents — 외부 에이전트 레퍼런스 검토 참고사항

> 정리: 2026-07-24 · 원본 검토 로그: [DEV_260724](../logs/2026/07/DEV_260724.md)
> 현행 주석: 2026-08-23 — chat-agent도 Gemini/OpenAI 멀티 공급자이므로 아래 이식 판단은 공급자별로 재검증한다.
> 대상: `reference/` 하위 외부 에이전트 시스템 2종(둘 다 LangGraph 기반 Python).
>
> - **참고 자료 1**: 멀티도메인 상담봇(슬롯 필링·인증).
> - **참고 자료 2**: 오케스트레이터(의도분류→서브에이전트 라우팅).
>   ⚠️ **둘 다 GPT 5.2 계열 기반** — 현재 앱의 GPT/Gemini 모델과 버전·SDK 계약이 다르다. 프롬프트·structured output 기법은 그대로 이식하지 않고 대상 공급자에서 재검증한다.

이 문서는 검토 결론의 **재활용용 요약**이다. 상세 근거·비교표는 원본 로그 참조.

---

## 1. 채택 후보 (전부 무료티어 예산 친화 — 추가 LLM 호출 0)

우리 chat-agent 와 도메인이 거의 안 겹쳐 대부분 비채택. 실제로 남는 착수 후보는 **4개뿐**.

### 1-A. 렌더러 JSON 파서 견고성 (파트 A ①②) — 모델 무관

현재: `lib/message-parts.ts` `splitMessageParts`(12-17 `ChatMessage.tsx` 에서 분리)가 정규식 블록 추출 + trailing comma 치환 → `JSON.parse`, 실패 시 블록 폐기.

- **① `raw_decode` 방식** — 첫 완전한 JSON 값만 파싱(뒤 잡텍스트 내성). 현재 `JSON.parse` 는 JSON 뒤 군더더기에 "Extra data" 로 전체 실패 → 블록 소멸.
- **② 스트리밍 마커 부분-hold** — 마커(` ```json:chart `)가 청크 경계에 반쪽만 걸칠 때 접미사를 hold. 현재 `.split()` 은 깜빡임 가능.
- 순수 문자열/파싱 코드 → **Gemini/GPT 무관, 그대로 이식 가능.**

### 1-B. 프롬프트 경계규칙 = 주의사항 패턴 (파트 E ①) — 선별

레퍼런스 의도분류는 카테고리마다 **정의 → 주의사항(헷갈리는 이웃을 어디로) → 예시** 3단. 우리 `server/agent/nodes/router.ts` 는 같은 경계 혼동을 **코드 rescue 휴리스틱**(movie/weather rescue 등 100+줄 regex)으로 사후교정.

- 코드 rescue 는 결정론적이라 **더 안정적** → 기존 유지.
- **신규 오분류 발생 시 코드 패치 前 프롬프트 주의사항부터** 시도. router.ts 비대화를 줄이는 대안 도구.

### 1-C. 대조 예시 (파트 E ②) — 모델 무관

near-miss 쌍(`"A" → 차단 / "B" → 허용`)으로 경계를 못박는 기법. GPT/Gemini 양쪽 유효. generator 모호 규칙(검색 on/off 회색지대, source-preamble 금지 등)에 1~2쌍씩 저비용 이식.

### 1-D. 고정순서 JSON 계약 (파트 E ⑦, 부차) — 렌더러 견고성 상보

렌더러 JSON 프롬프트에 "필드 순서·개수 고정 + 없을 때 null 명시"를 추가하면 1-A 파서와 상보적으로 **깨진 JSON 발생 자체를 감소**. 단 현재 렌더러 15/15 유효라 우선순위 낮음.

---

## 2. 대기(상황적) — 필요 발생 시

### 2-A. 운영 오버라이드(핫픽스) 계층 (파트 B)

`{키워드, 메시지, start_at, expires_at}` 시간창 룰(JSON) → 키워드 즉시 매칭 시 **재배포 없이** canned 메시지 반환(LLM 호출 0). 용도: 렌더러 일시 장애 공지·이벤트 안내·알려진 오답 임시 교정.

- 소비자 취미 앱이라 상시 니즈는 아님. **운영 니즈 실제 발생 시 최소형**(작은 JSON + router 진입부 키워드 단락)으로.

---

## 3. 비채택 (도메인/규모 특화 · 또는 우리와 상충)

| 항목                                 | 사유                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 슬롯 필링/인증 노드                  | 상담 트랜잭션용 다단계 수집·인증. 단발 대화형엔 과설계                                                                              |
| IntentSlotRegistry                   | 우리`MODEL_CAPS` 능력 테이블이 이미 같은 데이터-레지스트리 철학                                                                    |
| **쿼리 재작성(reformulation)** | 두 레퍼런스**모두 안 함**(컨텍스트 주입, 쿼리 원문 유지 = 우리와 동일). 툴/렌더러 기반이라 이득이 작고 +1 왕복은 TTFT·비용·실패 지점을 늘림 |
| 대화체 별도 패스                     | 친근 말투 2차 LLM 재작성 = +1 왕복. 우리는 단일 패스에 톤 내장                                                                       |
| PII 마스킹                           | 통신 PII(주민·IMEI·여권·계좌). 소비자 채팅 미수집 → 과설계                                                                       |
| 용어사전(glossary)                   | 고정 도메인 용어→라우팅 힌트. 범용 채팅 부적합                                                                                      |
| 2단계 의도분류·probing              | 깊은 CS 택소노미용. 평면 16의도로 충분                                                                                               |
| Redis 히스토리 매니저                | 우리는 Supabase 세션으로 해결                                                                                                        |
| 누적 안전상태·telecom CSF           | 도메인 안전 규칙                                                                                                                     |

---

## 4. GPT 5.2 설계 이식 주의 (필독)

- **순수 코드(1-A)**: 모델 무관, 무영향.
- **structured output**(`with_structured_output(function_calling/json_schema, strict)`): GPT 규격 튜닝을 Gemini `responseMimeType:"application/json"`에 그대로 옮길 수 없다. 향후 GPT router도 OpenAI Responses strict schema로 별도 구현해야 한다. **공급자별 재검증 필수.**
- **Checklist·reasoning_thoughts 필드**: 모델이 실제 사고를 거치는 전제 → 현재 Gemini router는 `thinkingBudget:0`, 목표 GPT router도 reasoning none이므로 부적합. generator에만 유효 여지가 있다.
- **290줄 규칙 벽**: GPT 5.2 는 소화하나 **flash-lite 는 규칙 과다 시 성능 저하** → router 는 린 유지, 선별만.
- **대조 예시·JSON 계약**: 모델 무관에 가까워 이식 안전.

현재 시간 제한과 모델 정책은 [REF_Architecture](REF_Architecture.md)를 따른다.

---

## 5. 후속 검토 — `app2` 코어 (2026-07-31)

같은 레포(`Wireless-Value-Added-Agent-main`)의 **`app2`** 는 이 문서 작성 시점에 미검토였다. 상태/노드/프롬프트 설계를 별도 문서로 정리했다: **[REF_App2_Agent.md](REF_App2_Agent.md)**

- **1순위 채택**: 후속 발화 판정(`is_refinement`/`reset_context`)을 **라우터 JSON 필드로 위임** — 추가 왕복 0, 정규식 더미 성장 중단. 적용 계획 §6.
- 2순위 후보: 활성 카드 일반화(`phase` 개념) · 의도별 응답 가이드 교체(문맥 오염 실측 사례 있음).
- 이 문서 §1-A(`StreamUiSplitter` 접미사 hold)는 **값어치 하락으로 재판정** — 클라이언트가 이미 미완성 viz 블록을 숨기고 로딩 표시 중.
