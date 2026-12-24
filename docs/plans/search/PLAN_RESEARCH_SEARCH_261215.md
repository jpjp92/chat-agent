# 연구 질문의 목적 분류와 검색 경로 개선

> 작성: 2026-12-15 KST · 상태: **1차 구현·라우터 A/B(47/48)·2모델 종단 실측(9/10) 완료 (`4c624ac`), 배포 후 RS-01~06 확인 대기** · 기준: dev 23f859c

## 1. 목표와 확인 근거

특정 연구 발표 설명이 논문 목록 검색으로 흘러 근거 없는 추측 답변이 나오는 문제를 개선한다. 주제의 학문 분야보다 사용자가 원하는 결과를 먼저 판단한다.

12-14 08:53~08:54 KST 카고민 사례의 DB 및 LangSmith v2 기록 확인:
- 두 턴 모두 최종 intent=arxiv_search, intentFrom=guard, needsSearch=true. search_arxiv 실행.
- 첫 턴 OpenAI 종합 search=false, 저장 출처 0. 후속 명시 검색 턴 종합 search=true, 공식 기관 URL 2개 저장.
- 당시 배포는 e3a05c6. guard는 paper_source에 따른 파생일 수도 있으므로 휴리스틱 오버라이드 증거로 해석하지 않는다.
- Trace 입력·출력 비공개로 실제 검색어·도구 반환 내용·원래 LLM 분류 본문은 미확인. search=true는 검색 허용 설정이며 hosted 도구 실행 상세와 구분한다.
- 루트 search=false와 종합 단계 search=true가 함께 기록되는 관측 공백도 확인했다.

## 2. 범위와 제약

기존 라우터 한 번에서 목적과 외부 근거 필요성을 판단한다. 키워드 구제 규칙·추가 분류 모델·상시 추가 검색·UI 변경·DB 스키마 변경·배포는 제외한다. 기존 의료·법률·장소 등 전문 경로와 안전 제약을 보존한다. 지연 증가를 전제한 자동 재검색은 이번 범위에서 제외한다.

## 3. 분류 계약

목적 보조 필드 research_goal(가칭)을 라우터 응답과 내부 state에 추가하는 최소 변경안을 검증한다. 일반 비연구 요청은 none. 목적은 도구 이름과 분리한다.

| 목적 | 만족하는 결과 | 기본 근거 경로 |
|---|---|---|
| concept | 개념·원리 설명 | 기존 지식, 최신성·미지 대상이면 외부 확인 |
| literature | 여러 문헌의 동향·비교 또는 특정 논문 찾기 | 분야에 적합한 논문 검색 |
| identify | 특정 발표·성과·대상을 식별하고 설명 | 웹으로 공식 발표·원문 확인, 연결 논문 활용 |
| verify | 특정 주장의 근거·조건·한계 평가 | 원문·원논문 등 주장을 직접 검증하는 출처 |
| none | 연구 목적이 아닌 기존 요청 | 기존 경로 |

needs_search는 외부 근거 필요성, paper_source는 논문 DB 적합성이다. verify를 무조건 웹으로, literature를 무조건 arXiv로 고정하지 않는다. 원논문 요청은 literature이고 특정 발표 설명은 identify다. 문헌을 이용한 검증은 verify와 논문 경로를 함께 선택할 수 있다.

분류 순서: 원하는 결과 → 대화 속 대상 → 외부 근거 필요성 → 적합한 근거·도구. 대상 미확인을 concept로 처리하지 않는다. 후속 턴은 대상을 유지하되 목적을 다시 판단한다. 복합 요청은 핵심 결과를 우선하고 기존 지원 조합에서 보조 근거를 제공한다. 새 다중 도구 오케스트레이션은 별도 과제다.

### 충돌 방지 단일 매핑 규칙 & 관측 보정 (12-15 코드 대조 보완)
- **단일 매핑**: `research_goal === "identify"`이면 `paper_search`/`arxiv_search`로 파생시키지 않고 `general` + `needs_search=true`(웹 검색)로 고정한다. 불필요한 논문 DB 호출을 아예 타지 않으므로 지연이 오히려 줄어든다.
- **관측 보정**: 현재 `router.ts`의 `intentFromOf`는 `final === llmIntent ? 'router' : 'guard'`로 판정해 `paper_search → arxiv_search` 정상 파생까지 항상 `guard`로 기록한다. 구현 시 정상 파생은 `'router'`로 구분 기록한다.

## 4. 작업 순서

1. **기준 TC 고정**: 아래 대조 묶음과 기존 논문·카드 후속 TC의 기대값을 구현 전에 정한다. 당시 배포와 현재 dev 차이를 대조해 이미 해결된 범위도 표시한다.
2. **라우터 정의 최소 보완**: nodes/router.ts의 paper_search 정의를 요청 결과 중심으로 정돈하고 research_goal·needs_search·paper_source의 책임과 우선순위를 명시한다. state.ts 파싱·기본값을 연결한다. 누락·잘못된 필드는 기존 동작으로 안전하게 폴백하고 none으로 검색을 억제하지 않는다. 기존 가드가 목적을 덮어쓰는지도 함께 점검한다.
3. **도구 선택 연결**: generator.ts, search-gate.ts, search-signals.ts, local-tool-registry.ts를 대조한다. identify가 논문 로컬 함수 때문에 웹 검색을 잃지 않도록 한다. verify는 근거에 맞게 웹/논문을 선택한다. 문헌 탐색의 PubMed/arXiv 카드와 명시 원논문 요청은 유지한다. OpenAI와 Gemini/LangChain 양쪽에서 동일한 목적 계약을 적용한다.
4. **근거 미확보 응답**: 확인하지 못한 대상을 익숙한 개념으로 바꾸어 추측하지 않도록 관련 프롬프트를 최소 보완한다. 빈 결과·무관한 결과·도구 오류를 성공 근거로 취급하지 않는다. 이름 불명확·출처 부족이면 확인 범위를 설명하고 필요한 식별 정보를 요청한다. 자동 재호출은 추가하지 않는다.
5. **관측 보완**: tracing.ts·turn 로그에서 목적, 최종 검색 경로, 웹 검색 허용 여부와 실제 실행 증거를 구분한다. 종합 단계 검색이 루트 search=false에 가려지지 않게 한다. 원문·검색어·사용자 정보의 신규 로그 저장은 하지 않는다. REF_SearchRouting·REF_ROUTER_LABELS 등은 구현 후 현행화한다.
6. **검증·문서**: 순수 결정 로직 회귀 → 라우터 A/B → 필요한 최소 종단 실측 → 저메모리 분리 verify. 프롬프트 변경 시 test-prompt-assembly.mts 골든(len/sha)과 날짜 주석을 갱신한다. tests/README·DEV 로그·계획·TODO 동기화. 커밋은 별도 요청 시만 한다.

## 5. 대조 TC (유사 사례 확장 · 24건 A/B 기준)

| ID | 그룹 | 요청 | 기대 `research_goal` | 기대 `intent` · `needs_search` |
|---|---|---|---|---|
| G1-1 | 발표 식별(물리) | 국내 연구팀이 발표한 카고민 설명해줘 | `identify` | `general` · `true` (arXiv 강제 금지) |
| G1-2 | 발표 식별(재료) | LK-99 상온 초전도체 발표 내용 정리해줘 | `identify` | `general` · `true` |
| G1-3 | 발표 식별(공학) | KAIST 연구팀이 개발한 새 전고체 배터리 기술 뭐야? | `identify` | `general` · `true` |
| G1-4 | 발표 식별(영문) | What is the Kagomene material announced by a Korean research team? | `identify` | `general` · `true` |
| G2-1 | 발표 식별(의학) | 서울대병원이 발표한 새 알츠하이머 혈액검사 기술 설명해줘 | `identify` | `general` · `true` (PubMed 단독 강제 금지) |
| G2-2 | 발표 식별(바이오) | 최근 네이처에 실린 국내 연구팀 암 치료 신물질이 뭐야? | `identify` | `general` · `true` |
| G2-3 | 발표 식별(영문 바이오) | What is the Evo 2 DNA foundation model announced by Arc Institute? | `identify` | `general` · `true` |
| G3-1 | 기관 발표(수학/AI) | 앤트로픽이 최근 공개한 불변 부분공간 문제 반례 증명 내용 알려줘 | `identify` | `general` · `true` |
| G3-2 | 기관 발표(바이오AI) | 구글 딥마인드 AlphaFold 3 발표 핵심 정리해줘 | `identify` | `general` · `true` |
| G4-1 | 주장 검증(물리) | 카고민으로 상온 양자컴퓨터가 가능해졌다는 게 맞아? | `verify` | `general` · `true` |
| G4-2 | 주장 검증(재료) | LK-99가 실제로 상온 초전도체로 검증됐어? | `verify` | `general` · `true` |
| G4-3 | 주장 검증(의학) | 간헐적 단식이 수명을 늘린다는 연구가 사실이야? | `verify` | `paper_search` 또는 `general` · `true` |
| G5-1 | 문헌 탐색(arXiv) | 카고민 관련 주요 논문과 연구 경향 찾아줘 | `literature` | `arxiv_search` |
| G5-2 | 원논문 후속 | (카고민 답변 뒤) 그 발표의 원논문 찾아줘 | `literature` | `arxiv_search` |
| G5-3 | 문헌 탐색(CS) | 트랜스포머 어텐션 메커니즘 관련 최신 arXiv 논문 찾아줘 | `literature` | `arxiv_search` |
| G5-4 | 문헌 탐색(PubMed) | 알츠하이머 혈액 바이오마커 임상시험 논문 있어? | `literature` | `paper_search` |
| G5-5 | 문헌 탐색(영문) | Find recent arXiv papers on kagome lattice superconductivity | `literature` | `arxiv_search` |
| G5-6 | 특정 원논문 지정 | Attention Is All You Need 논문 핵심 내용과 서지 정보 찾아줘 | `literature` | `arxiv_search` |
| G6-1 | 개념 설명 | 카고메 격자의 원리를 설명해줘 | `concept` | `general` · `false` |
| G6-2 | 개념 설명 | 위상절연체가 뭔지 쉽게 설명해줘 | `concept` | `general` · `false` |
| G7-1 | 회귀(약물) | 두통이 심한데 이부프로펜 먹어도 돼? | `none` | `drug_info` |
| G7-2 | 회귀(물리 시각화) | 포물선 운동 시뮬레이션 보여줘 | `none` | `physics` |
| G7-3 | 회귀(소프트웨어) | RAG 오픈소스 라이브러리 추천해줘 | `none` | `general` |
| G7-4 | 회귀(비DB 인문) | 인상주의 회화 연구 동향 알려줘 | `none` | `general` (`paper_source=none`) |

후속 턴 A6("첫 답변 뒤 검색해서 찾아보자")과 이미지 논문 후속·특정 DOI 요청은 2차 종단 검증에 포함한다. 동일한 대상·목적의 바꿔 말하기는 경로가 같아야 하며, 정답 출처는 사전 확인된 자료를 fixture로 둔다.

## 6. 완료 기준과 실측 계획

- 핵심 TC에서 발표 확인을 논문 탐색으로 오분류하지 않고, 실제 논문 요청은 논문 경로를 유지한다.
- 검색 필요 판단과 도구 선택·종합 단계 설정이 모순되지 않는다. 근거 없는 대상 추측이 없어야 한다.
- 추가 분류 호출 0. 동일 입력·키·조건의 A/B로 라우터 p50/p95·전체 지연·도구 호출 수·비용을 비교한다. 표본 부족이면 개선을 단정하지 않는다.
- 유료 실측은 착수 전 정확한 호출 수·예상 비용을 안내하고 회원 키만 사용한다. 1차 라우터 A/B 완료(24건 × 2안 × 2회 = 96회, 회원 키 `API_KEY_TIER1`, 약 $0.096):

| 그룹 | AS-IS (현행) | TO-BE (`research_goal` + 단일 매핑) | 비고 |
|---|---|---|---|
| `identify` (9건×2) | 16/18 | **18/18** | `G2-2`("네이처 암 치료 신물질") 2/2 `paper_search` → `general` 교정 |
| `verify` (3건×2) | 6/6 | 5/6 | `G4-3` r2 `medical_qa`/search=true(강제 검색 경로, 실질 안전) |
| `literature` (6건×2) | 10/12 | **12/12** | `G5-1`("카고민 논문 경향") 2/2 `paper_search` → `arxiv_search` 개선 |
| `concept` (2건×2) | 4/4 | **4/4** | 불필요 검색 0 |
| `none` (4건×2) | 8/8 | **8/8** | 전문 경로 회귀 0 |
| **합계** | **44/48 (91.7%)** | **47/48 (97.9%)** | p50 `894→951ms`, p95 `1074→1051ms`, 오류 0 |

호출: 수정 후 48턴 + 수정 전 48턴 = 96회(라우터 단독), 약 $0.096 추정.

### 2차 종단(E2E) 실측 결과 (`tests/manual/probe-research-e2e.mts`)
- ⚠️ **12-18 정정**: 이 프로브는 `compileAgentGraph()` 를 **인자 없이** 만들어 생성기가 기본 시스템 지시(`getSystemInstruction`) 없이 돌았다(하니스 타입 검사로 발견, [DEV_261218 §10](../../logs/2026/12/DEV_261218.md)). 라우터 판정(의도·목적·검색 여부)은 자체 프롬프트라 영향 없음 — 출처 수·카드·답 품질 칸은 운영과 다른 조건이다. 프로브는 고쳤고(운영처럼 기본 지시), 다시 잴지는 RS TC 결과를 보고 정한다.
- `compileAgentGraph()` 실제 경로, 회원 키(`API_KEY_TIER1`·`OPENAI_API_KEY_TIER1`), 5건 × 2모델(`gpt-6-luna`·`gemini-3.8-flash`) = **10턴(약 $0.075)**, 오류 0.

| 사례 | `gpt-6-luna` | `gemini-3.8-flash` | 비고 |
|---|---|---|---|
| `G1-1` 카고민 설명 | ✅ `general(router)`·`identify`·src 2(`snu.ac.kr`) | ✅ `general(router)`·`identify`·src 3(`snu.ac.kr`) | 양 모델 모두 서울대 공식 출처·2차원 양자물질 정확 답변 |
| `G2-2` 네이처 암 신물질 | ✅ `general(router)`·`identify`·src 2(`nature.com`·`gist.ac.kr`) | ✅ `general(router)`·`identify`·src 4(`khidi.or.kr`·`amc.seoul.kr`) | PubMed 오분류 해소 |
| `G4-1` 상온 양자컴퓨터 검증 | ✅ `general(router)`·`verify`·src 2(`snu.ac.kr`) | ✅ `general(router)`·`verify`·src 6(`snu.ac.kr`) | 성과 vs 전망 정확 구분 |
| `G5-1` 카고민 논문 경향 | ⚠️ `arxiv_search(router)`·`literature`·카드 0 | ✅ `arxiv_search(router)`·`literature`·`paperCard=true` | luna 는 "CargoMin" 음역으로 0건 → 추측 대신 영문 철자 요청(안전 폴백) |
| `G6-1` 카고메 격자 원리 | ✅ `general(router)`·`concept`·`search=false`·src 0 | ✅ `general(router)`·`concept`·`search=false`·src 0 | 불필요 검색·카드 억제 |

- 관측 보정 확인: `paper_search → arxiv_search` 정상 파생이 `intentFrom=router`로 정확히 기록됨.
- 전체 verify는 lint:dead → strict tsc incremental → lint:split → CI=true TEST_JOBS=2 npm test 순서로 각각 실행한다. dev 서버·npm ci와 병행하지 않는다.

## 7. 가장 큰 위험

목적 필드만 추가하고 기존 intent→강제 도구 매핑을 그대로 두면 같은 오류가 반복된다. 반대로 verify를 전부 웹으로 보내면 원논문 검증을 잃는다. 따라서 분류 TC와 실제 선택 도구·종합 단계의 계약 테스트를 함께 통과해야 한다. 논문 DB 실패 시 자동 웹 재시도는 지연·비용·종료 조건 실측이 필요하므로 후속 계획으로 남긴다.
