# 계획서 목록

> 갱신: 2026-12-28 — 계획서 112개: 🔵 지금 29 · ⚪ 대기 14 · ✅ 끝 36 · ↪ 이어짐 7 · 📘 참고 26. 주제별 폴더(12-24).
> 할 일의 순서는 여기 적지 않는다 — 지금 순서는 [IMPROVEMENT_ORDER §1-0](roadmap/PLAN_IMPROVEMENT_ORDER_261218.md), 사용자 확인은 [docs/tc](../tc/README.md).

| 상태 | 뜻 |
|---|---|
| 🔵 지금 | 만들었고 확인(TC)이나 다음 단계가 남음 |
| ⚪ 대기 | 기획만 있거나 일부러 미룸 |
| ✅ 끝 | 할 일 없음 — 까닭을 찾을 때 |
| ↪ 이어짐 | 새 계획서가 대신함 |
| 📘 참고 | 측정·설계·검토 기록, 실행 목록 아님 |

## 지금 볼 것

| 주제 | 계획서 | 남은 것 |
|---|---|---|
| roadmap | [IMPROVEMENT_ORDER_261218](roadmap/PLAN_IMPROVEMENT_ORDER_261218.md) | 개선 우선순위 종합(12-18, 12-21 재정리) |
| auth | [LOGIN_ON_ENTRY_261224](auth/PLAN_LOGIN_ON_ENTRY_261224.md) | 홈 첫 진입 로그인 창 — TC ENTRY |
| auth | [MEMBERS_ONLY_261222](auth/PLAN_MEMBERS_ONLY_261222.md) | 회원 전용 + 등급·계열별 하루 한도 — TC MEM·QUO |
| security | [SECURITY_CACHE_261204](security/PLAN_SECURITY_CACHE_261204.md) | A~C 완료 · 남음: 제3자로 가는 정보, 공개 첨부 버킷은 AWS 이전 때 |
| platform | [MODEL_USAGE_261225](platform/PLAN_MODEL_USAGE_261225.md) | 모델 사용량·비용 집계(날짜·모델·용도별) — 운영에서 쌓이는 중(12-25~) · 콘솔 비용과 비교 남음 |
| platform | [CODE_CLEANUP_261225](platform/PLAN_CODE_CLEANUP_261225.md) | 중복 로직·죽은 코드 정리 — 1·2단계 구현 12-25, 3단계는 그 카드를 고칠 때 |
| platform | [CHAT_URL_261221](platform/PLAN_CHAT_URL_261221.md) | 대화마다 주소 `/c/<uuid>` — TC CHU |
| platform | [LANGSMITH_TRACING_261107](platform/PLAN_LANGSMITH_TRACING_261107.md) | L0~L3 완료 · L4 실배포 측정 남음 |
| models | [MATH_ANSWER_ORDER_261227](models/PLAN_MATH_ANSWER_ORDER_261227.md) | 수학 답의 순서 — 계산해서 얻는 값은 풀이 뒤에(luna 첫 줄 오답) · luna 최종값 틀림: 기준 5/16 · 순서 문구 1/16 · 추론 `low` 0/16(+0.3초) → 운영 배포, MATH-LOW ✅ · 라우터는 MATH_COVERAGE 로 |
| models | [MATH_COVERAGE_261227](models/PLAN_MATH_COVERAGE_261227.md) | 수학 범위 — 분류·영역별 정답률·그림 3단계 · 1단계 라우터 적용(새 수학 20/40 → 37/40) 운영 배포, MATH-ROUTE ✅ · 2단계 정답률: 값 42/44 맞음, `low` 0/24·`medium` 1/24 틀림 → `low` 유지 · 다음 3단계 그림 |
| models | [GEMINI_HELIUM_261223](models/PLAN_GEMINI_HELIUM_261223.md) | 3.6 내리고 Helium + 3.8, 기본 GPT-6 luna — TC MOD |
| models | [STREAMING_ANSWER_261221](models/PLAN_STREAMING_ANSWER_261221.md) | 첫 글자 지연: GPT 스트리밍 완료 · 2단계(Gemini) 대기 |
| models | [STOP_RESPONSE_261218](models/PLAN_STOP_RESPONSE_261218.md) | 응답 중지 버튼 — TC STOP |
| models | [OUTPUT_LANGUAGE_GUARD_261210](models/PLAN_OUTPUT_LANGUAGE_GUARD_261210.md) | 답의 문자 체계 혼입 — 1단계 탐지 완료, 빈도 지켜보기 |
| search | [WEB_EVIDENCE_261225](search/PLAN_WEB_EVIDENCE_261225.md) | 웹 근거 정확성(SRC-03) — 찾은 내용에 번호를 먼저 매기는 방식 배포(§8~§12), 나머지 6문항 실측 기준 통과(§13) |
| search | [PAPER_SYNTH_MODEL_261224](search/PLAN_PAPER_SYNTH_MODEL_261224.md) | 논문 종합을 고른 모델로 + 최신 동향 턴 — TC SYN·TRD·NUM, 후속 §6 · arXiv 를 OpenAlex 로 먼저 찾기 구현(§10), PAP-1~4 ✅ · 겹치는 웹 출처 합치기(§11, PAP-5 ✅) |
| search | [RESEARCH_SEARCH_261215](search/PLAN_RESEARCH_SEARCH_261215.md) | 연구 질문 목적 분류 — TC RS |
| search | [SOURCE_PREVIEW_261215](search/PLAN_SOURCE_PREVIEW_261215.md) | 출처 미리보기 — 실기기 확인 |
| tools | [PILL_IDENTIFY_261128](tools/PLAN_PILL_IDENTIFY_261128.md) | 약 사진 식별 — 남은 일은 [REF_PillIdentify §5](../guide/REF_PillIdentify.md) |
| tools | [INLINE_MAP_261213](tools/PLAN_INLINE_MAP_261213.md) | 장소 카드 지도 — TC MAP |
| tools | [PLACE_FALLBACK_261213](tools/PLAN_PLACE_FALLBACK_261213.md) | 병원·약국 장애 대체 — TC FB |
| viz | [SIM_IMPROVEMENT_261220](viz/PLAN_SIM_IMPROVEMENT_261220.md) | 기존 시뮬레이터 개선 A1~A8 · B1 경사면·B2 충돌 재생 — TC SIM |
| viz | [PHYSICS_SIM_261205](viz/PLAN_PHYSICS_SIM_261205.md) | 포물선·경사면·충돌 재생 — 확인 끝 |
| viz | [BIOSIM_PREDPREY_270102](viz/PLAN_BIOSIM_PREDPREY_270102.md) | 포식자와 먹이의 개체수 카드 — 배포 뒤 TC LV |
| viz | [BIOSIM_POPGEN_261213](viz/PLAN_BIOSIM_POPGEN_261213.md) | 하디-바인베르크·자연선택 — TC HW·SEL |
| viz | [MATHPLOT_261213](viz/PLAN_MATHPLOT_261213.md) | 함수 그래프 — 구간 넓이 계산·화면 구현(§9), 지시문·확인 끝(§9) · 2a 특징점·점근선 운영 확인 끝(KP-1~4), 2b 확대·이동 운영 배포·ZOOM-1~4 확인(§10-15) · ＋ 확대 기준·축 표시 수정(§10-16) — TC ZOOM-5 |
| viz | [CRYSTAL_VIZ_261211](viz/PLAN_CRYSTAL_VIZ_261211.md) | 결정 구조 1단계 — 폰 화면 확인 |
| viz | [POLYMER_REPEAT_UNIT_261212](viz/PLAN_POLYMER_REPEAT_UNIT_261212.md) | 고분자 반복 단위 — 화면 확인 |
| viz | [CARD_PREVIEW_SHOTS_261211](viz/PLAN_CARD_PREVIEW_SHOTS_261211.md) | 카드 미리보기·촬영 1단계 |
| ui | [EDGE_COLOR_ORB_261221](ui/PLAN_EDGE_COLOR_ORB_261221.md) | 배경 오브·가장자리 색 — TC EDGE |
| ui | [HOME_SIDEBAR_261215](ui/PLAN_HOME_SIDEBAR_261215.md) | 첫 화면·사이드바 — 실기기 확인 |
| ui | [SHORT_VIEWPORT_261211](ui/PLAN_SHORT_VIEWPORT_261211.md) | 세로 짧은 화면 — ③ 보류 |

## 전체

### `roadmap/` — 전체 순서·할 일 목록 (5)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [IMPROVEMENT_ORDER_261218](roadmap/PLAN_IMPROVEMENT_ORDER_261218.md) | 🔵 지금 | 개선 우선순위 종합(12-18, 12-21 재정리) |
| [IMPROVEMENT_TC_261218](roadmap/PLAN_IMPROVEMENT_TC_261218.md) | 📘 참고 | 위 항목별 TC 표 — 사용자 TC 원본은 [docs/tc](../tc/README.md) |
| [NEXT_REVIEW_260928](roadmap/PLAN_NEXT_REVIEW_260928.md) | 📘 참고 | 9월 말 기준 순서 |
| [PRIORITY_260817](roadmap/PLAN_PRIORITY_260817.md) | 📘 참고 | 버그·레거시 우선순위(8월) |
| [BACKLOG_260801](roadmap/PLAN_BACKLOG_260801.md) | 📘 참고 | 안 하기로 한 이유까지 남긴 판단 목록(8월) |

### `auth/` — 로그인·회원·한도 (10)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [LOGIN_ON_ENTRY_261224](auth/PLAN_LOGIN_ON_ENTRY_261224.md) | 🔵 지금 | 홈 첫 진입 로그인 창 — TC ENTRY |
| [MEMBERS_ONLY_261222](auth/PLAN_MEMBERS_ONLY_261222.md) | 🔵 지금 | 회원 전용 + 등급·계열별 하루 한도 — TC MEM·QUO |
| [PUBLIC_ROUTE_AUTH_261017](auth/PLAN_PUBLIC_ROUTE_AUTH_261017.md) | ✅ 끝 | `fetch-url`·`sync-drug-image` 등 공개 라우트 인증 |
| [AUTH_DEV_ROLLOUT_260716](auth/PLAN_AUTH_DEV_ROLLOUT_260716.md) | ✅ 끝 | dev 이관 런북(07-19 완료) |
| [AUTH_SIGNIN_PATHS_260715](auth/PLAN_AUTH_SIGNIN_PATHS_260715.md) | ✅ 끝 | 로그인 경로 정비 |
| [AUTH_MVP_260709](auth/PLAN_AUTH_MVP_260709.md) | ✅ 끝 | 인증 MVP |
| [AUTH_MVP_TEST_260709](auth/PLAN_AUTH_MVP_TEST_260709.md) | ✅ 끝 | 인증 MVP 테스트 전략 |
| [REMOVE_GUEST_MODE_261216](auth/PLAN_REMOVE_GUEST_MODE_261216.md) | ↪ 이어짐 | 게스트 제거 → [MEMBERS_ONLY_261222](auth/PLAN_MEMBERS_ONLY_261222.md) |
| [AUTH_PROD_ROLLOUT_260719](auth/PLAN_AUTH_PROD_ROLLOUT_260719.md) | 📘 참고 | 운영 이관 검토 — 실제 전환은 12-19 안 B([DEV_261219 §11](../logs/2026/12/DEV_261219.md)). Google 브랜딩 §5-1 은 유효 |
| [AUTH_SUPABASE_260708](auth/PLAN_AUTH_SUPABASE_260708.md) | 📘 참고 | 인증 전체 설계 |

### `security/` — 보안 (6)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [SECURITY_CACHE_261204](security/PLAN_SECURITY_CACHE_261204.md) | 🔵 지금 | A~C 완료 · 남음: 제3자로 가는 정보, 공개 첨부 버킷은 AWS 이전 때 |
| [SECURITY_HARDENING_261215](security/PLAN_SECURITY_HARDENING_261215.md) | ✅ 끝 | 의존성·본문 제한·SSRF·Next.js 16.5.2 |
| [SECURITY_REVIEW_261023](security/PLAN_SECURITY_REVIEW_261023.md) | ✅ 끝 | 외부 보안 재검토 ①~④ |
| [SECURITY_REVIEW_261031](security/PLAN_SECURITY_REVIEW_261031.md) | 📘 참고 | 로컬 실행 검증(10-31) |
| [HARDENING_260822](security/PLAN_HARDENING_260822.md) | 📘 참고 | 서버 경계 하드닝 — 순서는 §6 |
| [SECURITY_VERIFICATION](security/PLAN_SECURITY_VERIFICATION.md) | 📘 참고 | Storage 버킷 화이트리스트 검증법 |

### `platform/` — 구조·운영·로그 (16)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [CHAT_URL_261221](platform/PLAN_CHAT_URL_261221.md) | 🔵 지금 | 대화마다 주소 `/c/<uuid>` — TC CHU |
| [LANGSMITH_TRACING_261107](platform/PLAN_LANGSMITH_TRACING_261107.md) | 🔵 지금 | L0~L3 완료 · L4 실배포 측정 남음 |
| [TESTS_LOCAL_ONLY_261018](platform/PLAN_TESTS_LOCAL_ONLY_261018.md) | ⚪ 대기 | tests/ 를 로컬 전용으로 — 시점은 사용자 결정 |
| [CHATMESSAGE_REFACTOR_261217](platform/PLAN_CHATMESSAGE_REFACTOR_261217.md) | ✅ 끝 | ChatMessage 분리 0~4단계 |
| [STABILITY_261112](platform/PLAN_STABILITY_261112.md) | ✅ 끝 | 라우터 지연·재시도 안정화 |
| [TRACE_ID_261108](platform/PLAN_TRACE_ID_261108.md) | ✅ 끝 | 턴 ID T1~T3 · T4·T5 보류 |
| [TURN_LOG_261105](platform/PLAN_TURN_LOG_261105.md) | ✅ 끝 | `[turn]` 구조화 로그 |
| [CODE_HYGIENE_261018](platform/PLAN_CODE_HYGIENE_261018.md) | ✅ 끝 | 주석·죽은 코드 정리(4단계 규칙 명문화만 남음) |
| [NEXTJS_MIGRATION](platform/PLAN_NEXTJS_MIGRATION.md) | ✅ 끝 | Vite → Next.js(05-25) |
| [APP_ROUTING_260802](platform/PLAN_APP_ROUTING_260802.md) | ↪ 이어짐 | 세션별 주소 설계 → [CHAT_URL_261221](platform/PLAN_CHAT_URL_261221.md) |
| [CHATMESSAGE_REFACTOR_260801](platform/PLAN_CHATMESSAGE_REFACTOR_260801.md) | ↪ 이어짐 | 초안 → [CHATMESSAGE_REFACTOR_261217](platform/PLAN_CHATMESSAGE_REFACTOR_261217.md) |
| [PRODUCTION_READINESS_261115](platform/PLAN_PRODUCTION_READINESS_261115.md) | 📘 참고 | 공개 준비 점검 A~D |
| [GENERATOR_REFACTOR_260621](platform/PLAN_GENERATOR_REFACTOR_260621.md) | 📘 참고 | generator.ts 분리 1·2·3-A·4-A |
| [LIGHTHOUSE_FRONTEND_OPTIMIZATION_260602](platform/PLAN_LIGHTHOUSE_FRONTEND_OPTIMIZATION_260602.md) | 📘 참고 | 프론트엔드 측정(6월) |
| [ERROR_HANDLING](platform/PLAN_ERROR_HANDLING.md) | 📘 참고 | 에러 흐름 — 코드 값은 [REF_ErrorCodes](../guide/REF_ErrorCodes.md) |
| [DB_MIGRATION](platform/PLAN_DB_MIGRATION.md) | 📘 참고 | Supabase 프로젝트 이전 절차 |

### `models/` — 모델·라우팅·스트리밍 (24)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [MATH_COVERAGE_261227](models/PLAN_MATH_COVERAGE_261227.md) | 🔵 지금 | 수학 범위 — 분류·정답률·그림 · 1단계 적용 · 2단계 끝(`low` 유지) |
| [MATH_ANSWER_ORDER_261227](models/PLAN_MATH_ANSWER_ORDER_261227.md) | 🔵 지금 | 수학 답의 순서 — 계산해서 얻는 값은 풀이 뒤에 · 수학만 추론 `low` 운영 확인 끝(MATH-LOW ✅) |
| [GEMINI_HELIUM_261223](models/PLAN_GEMINI_HELIUM_261223.md) | 🔵 지금 | 3.6 내리고 Helium + 3.8, 기본 GPT-6 luna — TC MOD |
| [STREAMING_ANSWER_261221](models/PLAN_STREAMING_ANSWER_261221.md) | 🔵 지금 | 첫 글자 지연: GPT 스트리밍 완료 · 2단계(Gemini) 대기 |
| [STOP_RESPONSE_261218](models/PLAN_STOP_RESPONSE_261218.md) | 🔵 지금 | 응답 중지 버튼 — TC STOP |
| [OUTPUT_LANGUAGE_GUARD_261210](models/PLAN_OUTPUT_LANGUAGE_GUARD_261210.md) | 🔵 지금 | 답의 문자 체계 혼입 — 1단계 탐지 완료, 빈도 지켜보기 |
| [DECISION_ROUTER_261019](models/PLAN_DECISION_ROUTER_261019.md) | ⚪ 대기 | Decision 하이브리드 라우터 — 측정 완료, 적용 보류 · 12-27 수학 보조로도 붙이지 않음, 1순위 후보는 gemini-decision-2(지연) — 의도 395문항 390 vs 라우터 388, 확신 오답 기준 한 건 미달(§23) |
| [GEMINI_4_HYDROGEN_261113](models/PLAN_GEMINI_4_HYDROGEN_261113.md) | ⚪ 대기 | Hydrogen 검토 — 도입 보류 |
| [ENTITY_FIDELITY_261211](models/PLAN_ENTITY_FIDELITY_261211.md) | ✅ 끝 | 고유 이름 음역·혼입 방지 |
| [GEMINI_25_SHUTDOWN_261122](models/PLAN_GEMINI_25_SHUTDOWN_261122.md) | ✅ 끝 | 2.5 Flash 종료(12-01) 대응 |
| [GEMINI_PAID_FIRST_261004](models/PLAN_GEMINI_PAID_FIRST_261004.md) | ✅ 끝 | 회원 유료 키 우선 |
| [MODEL_3_8_MIGRATION_260906](models/PLAN_MODEL_3_8_MIGRATION_260906.md) | ✅ 끝 | 3.8 선택 옵션 |
| [MULTI_PROVIDER_ROUTING_260823](models/PLAN_MULTI_PROVIDER_ROUTING_260823.md) | ✅ 끝 | OpenAI·Gemini 공급자 라우팅 |
| [TTS_STREAMING_261002](models/PLAN_TTS_STREAMING_261002.md) | ✅ 끝 | 소리 내어 읽기 |
| [INTENT_RULES_PRECISION_260816](models/PLAN_INTENT_RULES_PRECISION_260816.md) | ✅ 끝 | 규칙 폴백 정밀도 |
| [LANG_COVERAGE_260805](models/PLAN_LANG_COVERAGE_260805.md) | ✅ 끝 | es·fr 경로 커버리지 |
| [GEMINI_4_HYDROGEN_ADOPT_261122](models/PLAN_GEMINI_4_HYDROGEN_ADOPT_261122.md) | ↪ 이어짐 | Hydrogen 추가 기획 → [GEMINI_HELIUM_261223](models/PLAN_GEMINI_HELIUM_261223.md) |
| [MODEL_3_7_MIGRATION_260817](models/PLAN_MODEL_3_7_MIGRATION_260817.md) | ↪ 이어짐 | 3.7 전환 → [MODEL_3_8_MIGRATION_260906](models/PLAN_MODEL_3_8_MIGRATION_260906.md) |
| [STREAMING_PARTIAL_260623](models/PLAN_STREAMING_PARTIAL_260623.md) | ↪ 이어짐 | 부분 스트리밍 초안 → [STREAMING_ANSWER_261221](models/PLAN_STREAMING_ANSWER_261221.md) |
| [MODEL_API_REVIEW_260817](models/PLAN_MODEL_API_REVIEW_260817.md) | 📘 참고 | 모델·API 실측 출처(8월) |
| [MEDIA_ROUTING_261010](models/PLAN_MEDIA_ROUTING_261010.md) | 📘 참고 | 첨부 종류별 모델 — 1단계(GPT PDF)만 구현 |
| [OPENAI_COST_REVIEW_261014](models/PLAN_OPENAI_COST_REVIEW_261014.md) | 📘 참고 | OpenAI 비용 검토(9~10월) |
| [PROMPT_LAYERING_260923](models/PLAN_PROMPT_LAYERING_260923.md) | 📘 참고 | 프롬프트 층 나누기 설계 |
| [THINKING_LATENCY_260602](models/PLAN_THINKING_LATENCY_260602.md) | 📘 참고 | 생각 단계와 지연(6월) |

### `search/` — 검색·논문·출처 (12)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [WEB_EVIDENCE_261225](search/PLAN_WEB_EVIDENCE_261225.md) | 🔵 지금 | 웹 근거 정확성(SRC-03) — 방안 마·나 배포, 6문항 실측 통과. GPT 긴 정리 답 "먼저 찾기"는 시간 기준 미달로 닫음(§17) |
| [PAPER_SYNTH_MODEL_261224](search/PLAN_PAPER_SYNTH_MODEL_261224.md) | 🔵 지금 | 논문 종합을 고른 모델로 + 최신 동향 턴 — TC SYN·TRD·NUM, 후속 §6 · arXiv 를 OpenAlex 로 먼저 찾기 구현(§10), PAP-1~4 ✅ · 겹치는 웹 출처 합치기(§11, PAP-5 ✅) |
| [RESEARCH_SEARCH_261215](search/PLAN_RESEARCH_SEARCH_261215.md) | 🔵 지금 | 연구 질문 목적 분류 — TC RS |
| [SOURCE_PREVIEW_261215](search/PLAN_SOURCE_PREVIEW_261215.md) | 🔵 지금 | 출처 미리보기 — 실기기 확인 |
| [EVIDENCE_RECALL_261217](search/PLAN_EVIDENCE_RECALL_261217.md) | ⚪ 대기 | 멀티턴 근거 복원 — 측정 결과 문제 0건, 보류 |
| [SOURCE_SUMMARY_261010](search/PLAN_SOURCE_SUMMARY_261010.md) | ⚪ 대기 | 자료 요약 템플릿 — 미구현 |
| [ARXIV_TITLES_261219](search/PLAN_ARXIV_TITLES_261219.md) | ✅ 끝 | arXiv 제목 검색 |
| [RECENCY_SEARCH_261120](search/PLAN_RECENCY_SEARCH_261120.md) | ✅ 끝 | 최신 정보 정정 턴 |
| [SEARCH_POLICY_260815](search/PLAN_SEARCH_POLICY_260815.md) | ✅ 끝 | 검색 게이트 정책(Step 5·7 구조 정리 남음) |
| [LATENCY_SEARCH_ROUTING](search/PLAN_LATENCY_SEARCH_ROUTING.md) | ↪ 이어짐 | general 검색 판정 → [SEARCH_POLICY_260815](search/PLAN_SEARCH_POLICY_260815.md) |
| [WEB_SEARCH_QUALITY_261122](search/PLAN_WEB_SEARCH_QUALITY_261122.md) | 📘 참고 | 검색어·출처 품질 측정 |
| [CHANGES_LATENCY_SEARCH_ROUTING](search/PLAN_CHANGES_LATENCY_SEARCH_ROUTING.md) | 📘 참고 | 위 계획의 변경 요약 |

### `tools/` — 약·날씨·장소·문서 도구 (8)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [PILL_IDENTIFY_261128](tools/PLAN_PILL_IDENTIFY_261128.md) | 🔵 지금 | 약 사진 식별 — 남은 일은 [REF_PillIdentify §5](../guide/REF_PillIdentify.md) |
| [INLINE_MAP_261213](tools/PLAN_INLINE_MAP_261213.md) | 🔵 지금 | 장소 카드 지도 — TC MAP |
| [PLACE_FALLBACK_261213](tools/PLAN_PLACE_FALLBACK_261213.md) | 🔵 지금 | 병원·약국 장애 대체 — TC FB |
| [WEATHER_COMPOSITE_261125](tools/PLAN_WEATHER_COMPOSITE_261125.md) | ✅ 끝 | 날씨 + 미세먼지 복합 질문 |
| [WEATHER_MID_FORECAST_261125](tools/PLAN_WEATHER_MID_FORECAST_261125.md) | ✅ 끝 | 중기 예보·지명 좌표 |
| [WEATHER_TOOL_260706](tools/PLAN_WEATHER_TOOL_260706.md) | ✅ 끝 | 날씨 도구 |
| [KORDOC_INTEGRATION_260620](tools/PLAN_KORDOC_INTEGRATION_260620.md) | ✅ 끝 | HWP 문서 파싱 |
| [THEATER_BRANCHES_DATA_260627](tools/PLAN_THEATER_BRANCHES_DATA_260627.md) | 📘 참고 | 영화관 지점 데이터 관리 |

### `viz/` — 그림·시뮬레이션·차트·이미지 (21)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [SIM_IMPROVEMENT_261220](viz/PLAN_SIM_IMPROVEMENT_261220.md) | 🔵 지금 | 기존 시뮬레이터 개선 A1~A8 · B1 경사면·B2 충돌 재생 — TC SIM |
| [PHYSICS_SIM_261205](viz/PLAN_PHYSICS_SIM_261205.md) | 🔵 지금 | 포물선·경사면·충돌 재생 — 확인 끝 |
| [BIOSIM_PREDPREY_270102](viz/PLAN_BIOSIM_PREDPREY_270102.md) | 🔵 지금 | 포식자와 먹이의 개체수 카드 — 배포 뒤 TC LV |
| [BIOSIM_POPGEN_261213](viz/PLAN_BIOSIM_POPGEN_261213.md) | 🔵 지금 | 하디-바인베르크·자연선택 — TC HW·SEL |
| [MATHPLOT_261213](viz/PLAN_MATHPLOT_261213.md) | 🔵 지금 | 함수 그래프 — 구간 넓이 계산·화면 구현(§9), 지시문·확인 끝(§9) · 2a 특징점·점근선 운영 확인 끝(KP-1~4), 2b 확대·이동 운영 배포·ZOOM-1~4 확인(§10-15) · ＋ 확대 기준·축 표시 수정(§10-16) — TC ZOOM-5 |
| [CRYSTAL_VIZ_261211](viz/PLAN_CRYSTAL_VIZ_261211.md) | 🔵 지금 | 결정 구조 1단계 — 폰 화면 확인 |
| [POLYMER_REPEAT_UNIT_261212](viz/PLAN_POLYMER_REPEAT_UNIT_261212.md) | 🔵 지금 | 고분자 반복 단위 — 화면 확인 |
| [CARD_PREVIEW_SHOTS_261211](viz/PLAN_CARD_PREVIEW_SHOTS_261211.md) | 🔵 지금 | 카드 미리보기·촬영 1단계 |
| [BIOSIM_ORGAN_261213](viz/PLAN_BIOSIM_ORGAN_261213.md) | ⚪ 대기 | 심장 주기 — TC HW·SEL 뒤 |
| [GEO_VISUALIZATION_261216](viz/PLAN_GEO_VISUALIZATION_261216.md) | ⚪ 대기 | 지역 통계 지도 — 기획 초안 |
| [BIO_DIAGRAM_261129](viz/PLAN_BIO_DIAGRAM_261129.md) | ⚪ 대기 | 생물 도해 3단계 |
| [CHART_SOURCE_261106](viz/PLAN_CHART_SOURCE_261106.md) | ⚪ 대기 | 차트 출처 표시 — 설계 확정, 구현 전 |
| [IMAGE_GEN_SERVICE_INTEGRATION_260603](viz/PLAN_IMAGE_GEN_SERVICE_INTEGRATION_260603.md) | ⚪ 대기 | 이미지 생성 통합 명세 — 미구현 |
| [SMILES_LOOP_GUARD_261212](viz/PLAN_SMILES_LOOP_GUARD_261212.md) | ✅ 끝 | SMILES 생성 루프 막기 |
| [PUBCHEM_ENGLISH_NAME_261211](viz/PLAN_PUBCHEM_ENGLISH_NAME_261211.md) | ✅ 끝 | 분자 검증 이름 |
| [DARK_VIZ_CARDS_261211](viz/PLAN_DARK_VIZ_CARDS_261211.md) | ✅ 끝 | 다크 모드 3D 카드 색 |
| [PHYSICS_SVG_261103](viz/PLAN_PHYSICS_SVG_261103.md) | ✅ 끝 | 물리 도해 SVG |
| [CHART_AXIS_261105](viz/PLAN_CHART_AXIS_261105.md) | ✅ 끝 | 차트 축 P0 |
| [CHART_P1_261105](viz/PLAN_CHART_P1_261105.md) | ✅ 끝 | 차트 P1-1 |
| [INLINE_VIZ_REVIEW_261015](viz/PLAN_INLINE_VIZ_REVIEW_261015.md) | 📘 참고 | 인라인 시각화 외부안 검토 |
| [CONSTELLATION_POSTER_REDESIGN_260707](viz/PLAN_CONSTELLATION_POSTER_REDESIGN_260707.md) | 📘 참고 | 별자리 포스터 리스킨 설계 |
| [OPENAI_IMAGE2_INFOGRAPHIC_TEST_260602](viz/PLAN_OPENAI_IMAGE2_INFOGRAPHIC_TEST_260602.md) | 📘 참고 | 이미지 생성 1차 테스트 |

### `ui/` — 화면·모션·문구 (10)

| 계획서 | 상태 | 내용 |
|---|---|---|
| [EDGE_COLOR_ORB_261221](ui/PLAN_EDGE_COLOR_ORB_261221.md) | 🔵 지금 | 배경 오브·가장자리 색 — TC EDGE |
| [HOME_SIDEBAR_261215](ui/PLAN_HOME_SIDEBAR_261215.md) | 🔵 지금 | 첫 화면·사이드바 — 실기기 확인 |
| [SHORT_VIEWPORT_261211](ui/PLAN_SHORT_VIEWPORT_261211.md) | 🔵 지금 | 세로 짧은 화면 — ③ 보류 |
| [MOTION_UX_261005](ui/PLAN_MOTION_UX_261005.md) | ⚪ 대기 | 모션 — 남은 단계 |
| [UI_PALETTE_261206](ui/PLAN_UI_PALETTE_261206.md) | ⚪ 대기 | 팔레트 후보 |
| [UI_TRENDS_261009](ui/PLAN_UI_TRENDS_261009.md) | ⚪ 대기 | UI 개선 후보 |
| [SEARCH_SUGGEST_CHIPS_260816](ui/PLAN_SEARCH_SUGGEST_CHIPS_260816.md) | ⚪ 대기 | 검색 제안 칩 — 착수 전 |
| [UI_MEASURE_261115](ui/PLAN_UI_MEASURE_261115.md) | ✅ 끝 | 화면 치수 측정·칩 44px |
| [WELCOME_UI_REVAMP_260628](ui/PLAN_WELCOME_UI_REVAMP_260628.md) | ✅ 끝 | 웰컴 화면(6월) |
| [I18N_CLEANUP_260602](ui/PLAN_I18N_CLEANUP_260602.md) | 📘 참고 | 문구 정리 1·2단계, 3단계 보류 |

## 규칙

- 새 계획서는 주제 폴더에 `PLAN_<주제>_YYMMDD.md` 로 만들고 위 표에 한 줄(`tests/test-doc-index.mts` 가 확인). 이 폴더 바로 아래에는 이 목록만 둔다.
- **상태가 바뀌면 이 표만 고친다 — 파일은 옮기지 않는다**(옮기면 링크가 깨진다).
- 표의 설명은 한 줄. 경위·숫자는 계획서와 DEV 로그에.
- 끝난 계획서 본문은 사실이 틀렸을 때만 고친다.
- 12-24 전의 긴 목록(날짜별 메모 포함)은 [PLAN_INDEX_HISTORY_261224](roadmap/PLAN_INDEX_HISTORY_261224.md).
