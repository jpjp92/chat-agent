# 멀티턴 근거 복원(Evidence Recall)

- 작성일: 2026-12-17 KST
- 상태: 기획 — 0단계(운영 로그 측정) 전, 구현 안 함
- 계기: 외부 검토 "Context Mode 최신 커밋 기반 재검토"(12-17) — Context Mode(Claude Code용 컨텍스트 압축·검색 플러그인)의 설계 패턴을 AXVI 멀티턴에 적용하자는 제안. 패키지 직접 통합은 하지 않는다.
- 관련: [연구 질문 목적 분류](PLAN_RESEARCH_SEARCH_261215.md) · [DEV_261013](../logs/2026/10/DEV_261013.md)(검색 답 번복 → `grounded-history-rules`) · [DEV_261208 §3](../logs/2026/12/DEV_261208.md)(사진 속 논문 후속) · [DEV_261217 §3](../logs/2026/12/DEV_261217.md)

## 1. 문제 가설

검색으로 답한 턴 뒤, **검색이 꺼진 후속 턴**에서 모델이 보는 근거는 직전 답의 글과 출처 제목뿐이다.

| 지금 구조 | 위치 |
| --- | --- |
| 히스토리는 최근 메시지 10개, 첨부 미디어는 최근 3개 | [history.ts](../../server/agent/history.ts) `limit`·`mediaWindow` |
| 직전 출처는 **제목만** 최대 6개 | `deriveLastTurnSourceLabels` |
| 직전 검색 답을 "검증된 사실"로 보고 새 근거 없이 번복 금지 | [grounded-history-rules.ts](../../server/agent/grounded-history-rules.ts) |

번복(DEV_261013)은 막았지만, 반대로 직전 답의 오류가 후속 턴에서 **굳을** 수 있고, 답에 없던 세부("그 논문 실험 조건은?")를 물으면 근거 없이 지어낼 수 있다. 사용자 정정이나 이번 턴 검색 결과가 명시적으로 다르면 고치게 열려 있어, 위험은 검색 없는 후속 턴에 한정된다.

**아직 근거가 없다** — 운영에서 이 실패가 얼마나 나는지 모른다. 그래서 0단계가 측정이다.

## 2. 기술 제약 — 복원할 "원문"이 거의 없다

Context Mode 는 도구 출력 원문을 가로채 저장한다. AXVI 의 웹 검색은 공급자 내장이라 원문이 우리 서버로 오지 않는다.

| 경로 | 우리가 받는 것 |
| --- | --- |
| Gemini grounding | 출처 제목·URI, 답의 어느 구간이 어느 출처인지(`groundingSupports` — [gemini-citations.ts](../../server/agent/gemini-citations.ts)) |
| OpenAI hosted `web_search` | `url_citation`(제목·URL·답 구간) |
| DDG 대체 검색 | 제목·URL·`snippet`([ddg-parse.ts](../../server/agent/ddg-parse.ts)) |
| 우리가 직접 가져온 것 | URL 본문(`url_cache` 14일 — [fetch-url](../../app/api/fetch-url/route.ts)), PDF `pdfText`·`lastActiveDoc`, 논문 도구 결과 |

→ 웹 검색 근거 "본문 복원"은 출처 URL 재수집이 필요하다 = 지연·실패(차단·JS 렌더) 증가. **지연은 늘리지 않는다**(규칙)는 원칙상 상시 재수집은 안 되고, 필요할 때만·싼 것부터.

이미 있는 후속 근거 경로(건드리지 않음): 논문 후속은 `search_papers` `titles` 로 재조회(DEV_261208), 카드·영화·날씨 후속, `research_goal` 라우팅.

## 3. 단계

| 단계 | 내용 | 비용 | 다음으로 가는 조건 |
| --- | --- | --- | --- |
| **0. 측정** | 운영 로그(LangSmith `[turn]`·Supabase 대화)에서 ① 검색 턴 바로 다음 검색 없는 후속 턴 비율 ② 그중 번복·세부 지어냄·오류 고착 사례(표본 수작업 판정) ③ 10개 창 밖 근거를 다시 찾는 대화 비율 ④ 후속 턴 입력 토큰 분포 | 유료 호출 0 | ②가 체감 수준(예: 후속 턴의 수 %)이면 1단계 |
| **1. 답 시점 근거 보존** | 답을 만들 때 이미 받은 "답 구간 ↔ 출처" 대응(·DDG snippet)을 메시지와 함께 저장. 라우터가 "직전 근거가 필요한 후속"이라고 판정한 턴에만 해당 구간·출처를 짧게 싣는다 | 추가 호출 0, 프롬프트 소폭 | CTX-01·02·06 통과, 지연 변화 없음 |
| **2. 조건부 재수집** | 1로 부족한 세부 질문에만 출처 URL 1~2개를 `fetch-url`(캐시 우선)로 가져와 질의 관련 부분만 발췌 | 턴당 지연 증가 — 실측 후 | 지연 상한 안에서 CTX-03·04 개선 |
| 3. 문서 청크 검색 | 긴 PDF·URL 본문에서 질의 관련 청크 선택(BM25 등, 임베딩은 마지막) | 중 | 2의 효과 확인 뒤 |

## 4. 설계 원칙

- **판정은 라우터 LLM 출력 필드로** — "근거 필요 후속인가"를 키워드 표로 가르지 않는다(의도 분류는 문맥 기반 규칙). 이미 있는 라우터 호출에 필드를 더해 추가 호출을 만들지 않는다.
- 새 주제·재포맷("표로 정리해줘")은 근거 주입 생략 — 재포맷은 지금처럼 직전 답 재사용.
- "최신으로 다시 검색"은 지금 검색 경로 그대로.
- 모듈은 최소로 — `history.ts` 의 함수 하나로 시작, 별도 오케스트레이터·`server/agent/context/` 디렉터리는 2단계에서 필요해질 때.
- 공급자 간 차이(Gemini 구간 대응 vs OpenAI 인용)는 공통 형식 `{segment, uri, title}` 으로 맞춘다.

## 5. 검증

| TC | 확인 |
| --- | --- |
| CTX-01 | 검색 뒤 후속 질문에서 같은 사실 유지 |
| CTX-02 | 직전 답의 틀린 사실을 새 증거로 정정 |
| CTX-03 | PDF 특정 페이지·실험 조건 재질문 |
| CTX-04 | 10개 창 밖 근거 복원 |
| CTX-05 | 비슷한 논문 간 근거 섞임 없음 |
| CTX-06 | 새 주제에 이전 근거 미주입 |
| CTX-07 | 다른 세션·사용자 근거 조회 불가 |
| CTX-08 | 복원 실패 시 지금 동작으로 폴백 |
| CTX-09 | 긴 한국어 질의에서 근거 예산 보존 |
| CTX-10 | GPT·Gemini 근거 활용 일관성 |

- 하니스: 주입 판정·발췌·예산은 순수 함수로 → `tests/test-evidence-recall.mts`. 실측은 skill `model-probe`(회원 키, 호출 수·비용 먼저).
- LangSmith 메타데이터(원문·식별자 없이, `turnMetaOf` 허용 목록에 추가): `context_recall_used` · `context_recall_latency_ms` · `evidence_retrieved_count` · `context_injected_tokens` · `context_budget_exceeded` · `context_fallback_reason`.

## 6. 하지 않는 것

- Context Mode 패키지를 앱에 통합하지 않는다(도구 원문 가로채기 전제가 공급자 내장 검색과 맞지 않음).
- 모든 턴에 검색·임베딩·재수집을 붙이지 않는다.
- Claude Code 개발 환경에 Context Mode 를 쓰는 건 별개 — 쓴다면 상주 인덱싱 메모리(머신 3.7GB)부터 확인.
