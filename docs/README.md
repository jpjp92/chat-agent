# AXVI Agent 문서

> AXVI Agent(액스비 에이전트) — 옛 개발명 Chat-Agent. 저장소 이름 `chat-agent` 는 그대로다. Vercel 운영 프로젝트는 `chat-agent`(12-19 `chat-agent-dev` 에서 이름 변경), 옛 운영은 `chat-agent-legacy`(보관).

> 최종 갱신: 2026-12-27

이 페이지는 현재 상태와 최근 작업을 찾는 문서 진입점이다. 장기 이력은 [DEV_HISTORY](DEV_HISTORY.md), 남은 일과 계획은 [PLAN_INDEX](plans/PLAN_INDEX.md)(옛 목록은 [TODO](TODO.md)), **사람이 화면·기기로 확인할 TC 와 결과는 [tc/](tc/README.md)**(확인 필요 [TC_PENDING](tc/TC_PENDING.md) · 결과 [TC_RESULTS](tc/TC_RESULTS.md))를 기준으로 한다.

## 현재 상태

| 영역 | 현재 정책 | 상세 |
|---|---|---|
| 채팅 모델 | **기본 GPT-6 luna**(12-23). 선택 목록 4종: Gemini Helium · Gemini 3.8 Flash · GPT-6 luna · GPT-5.6 luna. 내린 모델의 저장된 선택값은 옮긴다(Gemini 3.6·3.5·2.5 → Helium, GPT-5.4 mini → 5.6 luna, `src/lib/models.ts` 의 `hiddenFallback`). GPT-6 luna 는 추론 `none`, 수학 의도에서만 `low`(12-27). 음성은 3.8 Flash Lite TTS | [Architecture — Model Policy](guide/REF_Architecture.md#model-policy), [Gemini Helium 계획](plans/models/PLAN_GEMINI_HELIUM_261223.md), [REF_Math](guide/REF_Math.md) |
| Gemini 키 등급 | 회원 요청은 **유료 키(`API_KEY_TIER1`) 우선** → 실패하면 무료 키로 넘어간다(`GEMINI_PAID_FIRST=true`). 무료 키로 넘기지 않는 스위치 `GEMINI_PAID_ONLY` 는 꺼 둠(12-24 결정) | [PLAN_GEMINI_PAID_FIRST_261004](plans/models/PLAN_GEMINI_PAID_FIRST_261004.md), [DEV_261224](logs/2026/12/DEV_261224.md) |
| 로그인 | **회원 전용**(12-22) — 홈은 누구나 보고, 질문을 보내려면 Google·카카오 로그인. 게스트·익명 로그인 없음. 등급(free·pro·admin)과 모델 계열별 하루 한도, 값은 DB. Google 버튼은 우리가 그리고 Google 로 갔다가 돌아온다(12-25). 콘솔 설정까지 한곳에 | [REF_Auth](guide/REF_Auth.md), [PLAN_MEMBERS_ONLY_261222](plans/auth/PLAN_MEMBERS_ONLY_261222.md) |
| GPT 라우팅 | 일반 텍스트·URL·이미지·PDF·검색과 로컬 도구 10종은 고른 GPT 가 답한다. 영상·오디오와 알약 사진만 Gemini 역할 모델(3.5 Flash-Lite)이 맡는다. GPT 가 받는 도구 명세는 `local-tool-registry.ts` 하나이므로 도구에 칸을 더하면 여기에도 넣는다(12-27 병원 진료과) | [REF_Architecture](guide/REF_Architecture.md), [멀티 공급자 라우팅 계획](plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md) |
| 의도 분류 | 라우터는 고른 모델과 무관하게 Gemini 3.5 Flash-Lite(`ROUTER_MODEL` = `ROLE_MODEL`). 호출 상한은 시도당 5초, 실패하면 키를 바꿔 한 번 더 → 규칙 분류(`intentFrom=rule`). 실패·재시도는 `[turn].routerRetries`·`retryReasons` 에 남는다 | [라우터 정답 기준](guide/REF_ROUTER_LABELS.md), [PLAN_STABILITY_261112 §4](plans/platform/PLAN_STABILITY_261112.md) |
| URL Fetch | Wikidocs는 ScrapingBee render/premium/KR 우선, 일반 URL은 direct 우선. browserless는 후순위, OpenAI URL fallback은 기본 OFF | [2026-08-23 실측](logs/2026/08/DEV_260823.md) |
| 오류 노출 | 공급자 status/code/message는 서버 로그에만 기록하고 UI에는 지역화된 정제 문구만 표시. 브라우저 쪽 업로드·로그인 오류 원본도 콘솔 대신 `/api/client-log` → 서버 로그(10-14) | [오류 분류 계약](plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md#4-오류-분류-계약) |
| 오류·결과 코드 | 7종 코드(사용자 분류·`errCode`·`outcome`·재시도 사유·OpenAI 내부·`[trace]`·`[save]`)를 한 문서에. 코드 값은 snake_case, JSON 필드 이름은 camelCase. 화면 분류와 로그 코드 어긋남 4건 정렬(11-10) | [REF_ErrorCodes](guide/REF_ErrorCodes.md), [DEV_261110](logs/2026/11/DEV_261110.md) |
| 관측 | 요청마다 `[turn]` JSON 한 줄(허용 목록·열거값만 — 질문·답·세션 ID 없음). 턴 ID(`traceId`, 매 턴 새 UUID)가 `[turn]`·LangSmith 루트 run·`chat_messages.trace_id` 를 잇는다(T1~T3, dev 확인). 재시도 사유 `retryReasons`, 11-13 `routerMs`·`needsSearch`·`saveMs`. LangSmith 는 **운영(Vercel Production) 전용**·숨김 모드, Preview 는 보내지 않음, 원문 모드는 dev 브랜치 배포에서만(12-19). 12-19 부터 운영도 dev Supabase 라 `trace_id` 적용됨 | [PLAN_TURN_LOG_261105](plans/platform/PLAN_TURN_LOG_261105.md), [PLAN_TRACE_ID_261108](plans/platform/PLAN_TRACE_ID_261108.md), [PLAN_LANGSMITH_TRACING_261107](plans/platform/PLAN_LANGSMITH_TRACING_261107.md) |
| 안정성 | 떠돌이 rejection 은 근원(LangChain 이 버린 SDK `response` Promise)에서 막고 프로세스 리스너 1개가 로그만 — 요청별 리스너는 제거(동시 요청 전부에 오류 문구가 갔다). 메시지 저장은 `createMessageSaver` 로 순서 연결·응답 뒤 `after()` 마무리·로그는 코드만(11-13, 정상 경로 dev 확인). 라우터 제한 시간은 11-15 적용(시도당 5초) | [PLAN_STABILITY_261112](plans/platform/PLAN_STABILITY_261112.md), [DEV_261113](logs/2026/11/DEV_261113.md) |
| 검색 grounding | tier 로 판정(400 물리제약 > 300 사용자 명시 > 200 근거제공 > 100 분류기). **400 은 Gemini 전용** — OpenAI 는 이미지와 web_search 를 함께 보낼 수 있어 신호를 내지 않는다 | [2026-09-02 로그](logs/2026/09/DEV_260902.md), [검색 정책 계획](plans/search/PLAN_SEARCH_POLICY_260815.md) |
| 함수 타임아웃 | 🔴 **60s 는 플랫폼 한계가 아니다** — Hobby 도 fluid 기본·최대 **300s** 다. `/api/chat` 은 `maxDuration=300`, Gemini 일반 25s·무거운 미디어 90s, OpenAI **120s(호출당)**. 새 경로를 만들 때 **60 을 베껴 오지 말 것** — 이 정정이 세 번 필요했다 | [2026-08-08 §9](logs/2026/08/DEV_260808.md), [2026-09-28 §11](logs/2026/09/DEV_260928.md) |
| 오늘 날짜 | 주입된 `[CURRENT_SYSTEM_TIME]` 이 **유일한 출처**이고 블록은 base **맨 앞**(실측). 자정 직후 Gemini 2.5 가 기사 날짜로 "오늘" 을 재추론하는 실패는 **문구로 세 번 못 고쳤다** → 출력 사후 검증이 정정을 덧붙인다 | [2026-09-28 §13·§14](logs/2026/09/DEV_260928.md), [today-guard.ts](../server/agent/today-guard.ts) |
| 자동 검증 | `npm test` 회귀 하니스 94종(12-27, `tests/*.mts` 자동 수집), 외부 공급자 프로브는 `tests/manual/`로 분리. CI `verify` 가 dev push·PR 마다 돌고 main merge 의 필수 체크 | [tests/README](../tests/README.md) |
| 모델 사용량 | 날짜·모델·용도·키별 호출 수와 토큰을 하루 합계로 저장(`model_usage_daily`, 12-25 운영). 질문·답·회원 정보는 담지 않는다 | [PLAN_MODEL_USAGE_261225](plans/platform/PLAN_MODEL_USAGE_261225.md), [REF_DB](guide/REF_DB.md) |
| 배포 | **dev push → Preview, dev → main PR(필수 체크 `verify`) merge → 운영**(Vercel `chat-agent`, 주소 `axvi.app` — 옛 주소·`www` 는 308 로 넘어감(12-24), dev Supabase). 12-19 main 덮어쓰기 대신 주소를 옮겨 전환 — 옛 운영 프로젝트·DB 는 보관. 배포 주소는 커스텀 도메인 외 Vercel 로그인 필요 | [REF_CICD](guide/REF_CICD.md), [DEV_261219 §11·§13](logs/2026/12/DEV_261219.md) |
| 공개 저장소 | public. 12-20 점검 — 현재 파일·git 이력 전체 실제 키 0건, secret scanning·push protection 켜짐, `.env*` 는 예시만 추적 | [REF_Security §8](guide/REF_Security.md), [DEV_261220](logs/2026/12/DEV_261220.md) |
| 서버 경계 | 회원 확인이 필요한 라우트는 토큰을 실제로 검증하고(`requireProfile`), `proxy-image`·`client-log` 만 공개 + 허용 목록. 음성·링크 읽기·상영표·제목 생성에도 하루 한도. SSRF 는 IPv6·DNS 응답·리다이렉트마다 재검사하고 **DNS 재바인딩도 연결 시점에 차단**(12-15). 계약은 하니스 `test-route-auth`·`test-ssrf` 가 CI 에서 지킨다 | [REF_Security](guide/REF_Security.md), [PLAN_SECURITY_HARDENING_261215](plans/security/PLAN_SECURITY_HARDENING_261215.md) |

## 최근 문서

- **2026-12-27** — [수학 그래프·정답률, 병원 진료과](logs/2026/12/DEV_261227.md) — 함수 그래프에 구간 넓이·특징점·확대/이동, 수학 답만 추론 `low`, 라우터 수학 정의 확대, 충돌 재생, GPT 병원 검색의 진료과 빠짐 수정 · [하위 주소 붙이기](guide/REF_Subdomain.md)
- **2026-12-26** — [출처 번호·논문 조회](logs/2026/12/DEV_261226.md) — GPT 최신 동향 답도 웹을 먼저 찾아 번호를 매김, arXiv 논문은 OpenAlex 로 먼저 찾기, "이어서" 거절 수정, 경사면 재생
- **2026-12-25** — [로그인·사용량 집계·첨부 삭제](logs/2026/12/DEV_261225.md) — 우리가 그린 Google 버튼, 모델 사용량 하루 집계, 대화를 지우면 첨부도 삭제, 첨부 상한 50MB, 처리방침 현행화
- **2026-12-24** — [운영 주소·논문 종합](logs/2026/12/DEV_261224.md) — 주소를 `axvi.app` 하나로, 논문 종합을 고른 모델로, 최신 연구 동향 턴, 계획서를 주제별 폴더로
- **2026-12-23** — [모델 목록](logs/2026/12/DEV_261223.md) — Gemini Helium 추가·3.6 내림, 기본 모델 GPT-6 luna
- **2026-12-22** — [회원 전용 전환](logs/2026/12/DEV_261222.md) — 게스트 제거, 등급·모델 계열별 하루 한도
- **2026-12-22** — [사용자 확인 TC 폴더](tc/README.md) — 계획서·DEV 로그·TODO 에 흩어진 TC 를 확인 필요(이번 배포 → 막힌 기능 → 새 기능 → 밀린 것)와 결과(날짜순)로 모음
- **2026-12-20** — [공개 저장소 보안 점검](logs/2026/12/DEV_261220.md) — 이력 포함 실제 키 0건, `.gitignore` `.env*` 로 넓힘, `.env.example`·README·guide 현행화
- **2026-12-19** — [운영 전환·배포 흐름](logs/2026/12/DEV_261219.md) — `chat-gem` 을 dev 프로젝트로(안 B), dev=Preview → main PR=운영, Vercel 이름 `chat-agent`, kordoc zod override, biosim 압축·arXiv 제목 검색·GPT 답 길이 실측
- **2026-11-15** — [UI 실측 · 출처 칩 44px](plans/ui/PLAN_UI_MEASURE_261115.md) — 출처 바 미리보기(`/dev/source-bar-preview`)로 실측, 칩 34.5px → 44px(전 기기, A안). 11-15 배포 확인: 접힌 바·출처 창(데스크톱·모바일) 정상
- **2026-11-15** — [공개 준비 계획](plans/platform/PLAN_PRODUCTION_READINESS_261115.md) — 소규모 공개 기준으로 공개 전 필수 6·공개 직후 5·규모별 장기 과제 8
- **2026-11-15** — [재시도 사유 전 경로 · 라우터 제한 시간](logs/2026/11/DEV_261115.md) — 라우터·LangChain·OpenAI PDF 전환의 재시도가 `[turn]` 에 남는다. 라우터 호출 시도당 5초 상한. OpenAI 호출은 429·5xx·끊김에 최대 2회 재시도. 실패를 주입하는 하니스(가짜 fetch)로 재시도·폴백·제한 시간 검증
- **2026-11-13** — [떠돌이 rejection 근원 수정 · 메시지 저장 정리 · `[turn]` 계측 · 이전 모델 숨김](logs/2026/11/DEV_261113.md) — 외부 검토안을 코드와 대조한 [안정성 계획](plans/platform/PLAN_STABILITY_261112.md) ①~③. LangChain 이 버린 SDK Promise 가 떠돌이 rejection 의 근원(가짜 fetch 로 재현) → 근원 차단 + 프로세스 리스너 1개. 메시지 저장 순서·`after()` 마무리·`[save]` 로그 코드만(dev 정상 경로 3턴 확인). `[turn]` 에 `routerMs`·`needsSearch`·`saveMs`. 선택 목록에서 Gemini 3.5·2.5, GPT-5.4 mini 숨김
- **2026-11-10** — [에러 코드 한곳 정리](logs/2026/11/DEV_261110.md) — 가이드 [REF_ErrorCodes](guide/REF_ErrorCodes.md)(7종 코드·원인별 대응표). 사용자 에러 분류 snake_case, 화면·로그 코드 어긋남 4건(타임아웃·OpenAI 할당량·안전 차단·키 소진) 정렬
- **2026-11-09** — [턴 ID T1~T3 · 재시도 사유 · K-EXAONE 라우터 비교](logs/2026/11/DEV_261109.md) — `[turn].traceId` = LangSmith 루트 run ID(배포 확인), 루트 메타데이터에 턴 값·배포 커밋, `chat_messages.trace_id`(dev 적용). `retry_reason` 9종. EXAONE 은 정확도 같을 때 지연 5배·추론 끄면 JSON 깨짐·약관상 서비스 연동 불가 → 보류. [계획](plans/platform/PLAN_TRACE_ID_261108.md)
- **2026-11-07~08** — [LangSmith 추적 도입](logs/2026/11/DEV_261107.md) · [원문 모드·차트 출처 문구](logs/2026/11/DEV_261108.md) — dev 전용, 기본은 입출력을 비운 숨김 모드. 원문 모드는 합성 질문만(민감정보 가림·민감 의도 턴 제외·브랜치 판정). 차트 출처 P1-2A 분류, 출처에 없는 기관 내세움 2/3 → 0/3. [계획](plans/platform/PLAN_LANGSMITH_TRACING_261107.md)
- **2026-11-06** — [차트 수치의 근거 실측 · P1-2 확정안](logs/2026/11/DEV_261106.md)
- **2026-11-05** — [차트 품질 · 차트 질문 검색](logs/2026/11/DEV_261105.md) — 직선 물결·숫자 축·산점도·파이 형식·애니메이션 반복 수정, 흩어진 수치 차트 숨김. `data_viz` 도 라우터 검색 판단(실제 통계는 검색). 가짜 인용 제거가 차트 정수 배열을 지우던 버그. 가이드 [REF_Chart](guide/REF_Chart.md)
- **2026-11-03** — [물리 도해 SVG 고도화 검토·시제품](logs/2026/11/DEV_261103.md) — Anatomy 기획 검토 → `json:diagram` 고도화로. 운영 canvas 경사면 방향 버그 발견 · AI 시안 5개 중 4개가 벡터 방향 오류 · 물리 파라미터 스키마 시제품(검산·라벨 겹침 하니스) → 같은 날 canvas 방향 수정·SVG 1~3단계·충돌·자유물체도 반영([계획](plans/viz/PLAN_PHYSICS_SVG_261103.md)). 11-04: "원리를 그림과 수식으로 설명" 이 general 로 가던 라우터 정의 수정(visual 9/9·골든 89/89 두 모델) · canvas 제거(운영 옛 형식 11건 → 안내 카드) · 구글 로그인 버튼 지연 · 카드 PNG 저장 · 자유물체도 마찰 방향 보정 · 일반 물리 질문 TC · es·fr 카드·본문 규칙·작은 화살표. 가이드 [REF_Physics](guide/REF_Physics.md) 새 형식 + 예시 쿼리 A~F
- **2026-11-01** — [보안 권고 팩트체크·처리](logs/2026/11/DEV_261101.md) — 권고 원문으로 10-31 검토를 재확인. `npm ci`(로컬 `sharp` 0.34.5 도 패치판으로) · `zod ^4.6.7` · 프로덕션 `warn` 로그 보존. KaTeX 는 `rehype-katex` 가 0.16 에 묶여 Low 수용으로 정정
- **2026-10-31** — [보안 검토(로컬 실행 검증)](plans/security/PLAN_SECURITY_REVIEW_261031.md) — `npm audit`·인증 계약 하니스·락파일 대조를 **실제로 실행**한 첫 회차. 앱 코드 변동 없음(하니스 16/16). 🔴 `node_modules` 가 락파일보다 낡아 로컬이 취약한 `xlsx` 0.18.5 로 돈다(프로덕션은 `npm ci` 라 무관). 런타임 HIGH 4건 중 도달 가능한 것은 **`zod` 하나**. ⚖️ KaTeX 판정 정정 — 10-25 의 "닫힘" 은 과했고 현재는 "직접 벡터 없음 + 심층 방어 한 겹 얇음". 같은 날 [문서 감사](logs/2026/10/DEV_261031.md) — 인덱스 등록 누락 6건·내용 불일치 4건 정리 + 신규 하니스 `test-doc-index`
- **2026-10-27** — [검색 OFF 규칙이 LLM 을 덮어씀](logs/2026/10/DEV_261027.md) — "클로드 코드…" 가 `코드` 키워드로 검색 off → 최근 제품 존재를 단정·부정. OFF 규칙은 라우터 장애 때만, 판정은 LLM
- **2026-10-26** — [길게 누르기 메뉴 가림 · 조직 활동 질문 오라우팅](logs/2026/10/DEV_261026.md) — 복사·수정 메뉴를 body 포털로 · 회사 근황 질문("뉴럴링크 BCI 최근 연구 동향")이 논문 검색으로 가던 것을 `paper_search` 정의 반례로. 골든셋 회귀 89/89(두 모델)
- **2026-10-25** — [보안 재검토 ④ 작은 정리](logs/2026/10/DEV_261025.md) — client-log 제어문자·auth 본문 차단 · 키 로그 순번 · CGV 키 env `CGV_HMAC_SECRET` · 세션 트리거 소유권 술어 · CI `npm run verify`. env·SQL 적용 완료. 같은 날 약 카드 답 출처에 식약처 상세 링크
- **2026-10-24** — [보안 재검토 ①~③ 처리](logs/2026/10/DEV_261024.md) — 약품 이미지 덮어쓰기 차단·매직바이트·hop별 SSRF · 보조 라우트 게스트 일일 한도(`aux-quota.sql`, 운영 적용) · 직접 받기 30MB 상한(chat-agent-dev 검증). 같은 날 CGV 상영표 browserless 제거(직접 서명 79ms) · GPT 약 두 번째 턴 빈 답(`max_messages`) · GPT 약 카드 URL 깨짐 수정. ④ 남음
- **2026-10-23** — [보안 재검토 검증](plans/security/PLAN_SECURITY_REVIEW_261023.md) — 외부 리뷰 10항목을 dev HEAD 로 확인(9 맞음 · 포이즈닝 과장). 1순위 `sync-drug-image` 약품 이미지 덮어쓰기·SSRF, 수정 미착수
- **2026-10-23** — [라우터 2차 개선](logs/2026/10/DEV_261023.md) — 오답 원인(법령 규칙의 LLM 덮어쓰기 · 주제 목록식 의도 정의 · law_qa 범위)을 고쳐 6세트 417/420. R5 결정(행정·금융 절차는 general). gpt-6-luna 라우터는 같은 정확도에 0.8s 느려 Gemini 유지. Jev 가격 정리([PLAN §17-5·§18](plans/models/PLAN_DECISION_ROUTER_261019.md)). 오후: [REF_ROUTER_LABELS](guide/REF_ROUTER_LABELS.md) — **라우터 정답 기준** 신설(골든셋·LLM judge 공용), 골든셋 v1 85문장, 날씨 후속 정의를 코드 설계에 맞춤
- **2026-10-20** — [TTS 폴백 교체](plans/models/PLAN_TTS_STREAMING_261002.md) — OpenAI `gpt-4o-mini-tts`(2027-01-06 제거) → `gemini-3.8-flash-tts`. 공식 대체 `gpt-realtime-2.1-mini` 는 실측에서 날짜·뜻을 바꿔 읽어 탈락(§10-2). 2.5·3.1 TTS 는 11-17 종료. [Decisions 하이브리드 재평가](plans/models/PLAN_DECISION_ROUTER_261019.md) — 넣는다면 병렬, 비용 차이 월 1달러 미만, 전송 범위 확대(§17)
- **2026-10-14** — [다운로드형 PDF 링크 · 문서 후속 법령 가드](logs/2026/10/DEV_261014.md) — KDI `callDownload.do` 처럼 Content-Type 없는 PDF 링크를 응답으로 판별하고, 서버에서 텍스트를 뽑아 후속 턴도 문서로 답한다. 문서 후속에서 법령 카드가 뜨던 오분류는 라우터 Doc guard 로 차단. 업로드·로그인 원본 오류는 서버 로그로. README·guide 현행화
- **2026-10-13** — [멀티턴 검색·대용량 PDF 후속](logs/2026/10/DEV_261013.md) — 검색 직후 세부 후속은 검색 on(`followup-detail`), 대용량 PDF 후속 요청 413 선차단과 후속 턴 PDF 텍스트 근거(`pdfText`)
- **2026-10-19** — [라우터 판단 API 측정](plans/models/PLAN_DECISION_ROUTER_261019.md) — OpenAI Decisions 하이브리드: 정확도 현행 이상, 라우터 지연 약 1,030ms → 250ms. 검색 판정은 제외. 현행 라우터의 어휘 끌림·프롬프트 인젝션 취약 확인 → **현행부터 개선**. RAG+Jev 설계안 검토([DEV_261019](logs/2026/10/DEV_261019.md)) · 같은 날 [라우터 1차 개선 · 출처 바 · 날씨 · GPT-5.6](logs/2026/10/DEV_261019.md) — 규칙 구제가 LLM 판정을 덮어쓰지 않게(단일 턴 95 → 103/107), 출처 3개 이상은 접힌 바 + 전체 목록 시트, 오늘 최저·최고를 02시 발표로 보충, GPT 웹 검색만 reasoning low(지어낸 날짜, 접수일 0/5 → 5/5)
- **2026-10-18** — [코드 위생 · verify 강화](logs/2026/10/DEV_261018.md#14-코드-위생-1차--데드코드-제거--틀린-60s-주석--주석-한국어-통일) — 데드코드·미사용 export 제거, 월드컵 도구 삭제(문서는 logs 보관), 주석 한국어 통일·메모성 주석 318블록 → 정의성(원문은 [보관 로그](logs/2026/10/DEV_261018_COMMENT_ARCHIVE.md)). `verify` 에 strict 타입·ESLint(오류 41 → 0)·knip 편입
- **2026-10-12** — [REF_Auth](guide/REF_Auth.md) — 인증 단일 레퍼런스 신설: 게스트 → Google(GIS)·카카오 구조, link/signIn·충돌·해시 제거 규칙, **Google Cloud·Supabase·Kakao Developers 설정값**, 오류 진단표

- **2026-10-04** — [REF_TTS](guide/REF_TTS.md) — TTS 단일 레퍼런스 신설: **1순위 Gemini 3.8 Flash Lite TTS → 폴백 OpenAI**(10-20 폴백은 Gemini 3.8 Flash 로 교체), 가격(Lite $0.009/분, 2027 2배), 흐름·인증/한도·오류 처리. 🔴 OpenAI `gpt-4o-mini-tts` **2027-01-06 제거** → 폴백 교체 예정
- **2026-10-03** — [TTS 스트리밍 전환](logs/2026/10/DEV_261003.md) — 2.5 TTS 는 스트리밍이 안 되고 2000자에서 **실패**했다. 긴 입력은 두 공급자 모두 **중간을 건너뛴다** → 500자 분할(8/8). OpenAI 기본. 🔴 카드 JSON 을 **철자로 읽던** 결함 → 서버 전처리. `speech` 인증 + 게스트 차단 + 회원 일일 한도. **미배포**
- **2026-09-28** — [luna 60s 절단 · 오늘 날짜 사후 검증](logs/2026/09/DEV_260928.md) — 🔴 사용자가 본 *"서버가 일시적으로 불안정합니다"* 는 지연이 아니라 **실패**였다. `OPENAI_CHAT_TIMEOUT_MS` 60s 는 **근거가 이미 폐기된 값**(도입 2주 전에 `maxDuration 60→300` 이 밝혀져 있었다) → 120s + **타이머를 호출당으로**(예산을 공유해 카드 턴이 반으로 쓰고 있었다). 실측 정상 6~20s(상한의 17%)
- **2026-09-28** — [시각 블록 A/B 3연속 기각 → 구조로 전환](logs/2026/09/DEV_260928.md) — 위치 `end`(Q1, 56턴) · 재진술 `both`(순효과 **p=1.000** — F1 을 줄이고 F2 로 옮겼다) · 렌더 `iso24`(n=14 **p=0.678** 판정 불가). **원인은 문구가 아니다** — 날짜를 직접 물으면 검색이 붙어도 주입값을 쓴다(§13-3). 금지 규칙은 이미 프롬프트에 있다 → 출력 사후 검증 [today-guard.ts](../server/agent/today-guard.ts) 구현(**치환 대신 덧붙이기**, §14). 📐 방법론: n=14 + **교대 배치** · **사전 등록**(주 지표를 순효과로) · 기각 시 손잡이 제거
- **2026-09-25** — [계층 충돌 프로브 · 8단계](logs/2026/09/DEV_260925.md) — 가설 **기각(0/7)**. ⚖️ *"오분류 턴 0/7"* 은 **결함이 아니었다**(§8 — 라우터가 이미 분리, 수정 되돌림). 8단계로 영상·본문 조항을 조건부화해 일반 턴 base **27% 감소**(본문·영상 턴 바이트 동일). 테스트 러너(`&&` 체인이 실패를 가리던 것) 교체
- **2026-09-24** — [프롬프트 계층 분리](logs/2026/09/DEV_260924.md) — 0~7단계 완료. **프롬프트 문구 변경 0건**(바이트 동일 증명). 부수로 **소스 grep 하니스 49건**과 블록이 사라져도 통과하던 순서 검사를 고쳤다. 8·9단계는 응답이 바뀔 수 있어 미착수
- **2026-09-13** — [의존성 보안 업데이트](logs/2026/09/DEV_260913_DEPS.md) — `next` 16.3.5 · `kordoc` 4.13.1. **Critical 0 달성**(24→20건). 남은 High 12건은 전부 안 쓰는 OCR 선택적 의존. **dev 미배포**
- **2026-09-13** — [문서 정리](logs/2026/09/DEV_260913.md) — 🔴 활성 하드닝 계획의 **P0-2 가 이미 해소된 취약점**이었다(model allowlist). 깨진 링크 13건 정리 · TODO §보안을 백로그 → **P0** 로 승격 · 앵커/행번호 검사기 `tests/test-doc-links.mts` 신설
- **2026-09-06** — [Gemini 3.8 도입 계획](plans/models/PLAN_MODEL_3_8_MIGRATION_260906.md) — 검증 설계·비용 상한·선택 옵션과 기본 승격 분리. **모델 호출·코드 변경 없음**
- **2026-09-05** — [하드닝 작업 순서 재정렬](plans/security/PLAN_HARDENING_260822.md#6-작업-순서) — 1순위를 `speech`·`summarize-title` 토큰 검증으로. **전부 미구현**
- **2026-09-04** — [문서 전수 감사](logs/2026/09/DEV_260904.md) — md 161개 링크 전수 검사(깨진 링크 0), 보안 검토 2차 정정, 인덱스 누락 보정
- **2026-09-03** — [보안 검토](logs/2026/09/DEV_260903.md) — `dev` 218파일. 신규 취약점 0건·인증 축 순개선. ⚖️ **09-04 에 두 차례 자체 정정**(SSRF 우회표·우선순위)
- **2026-09-03** — [검색 라우팅 레퍼런스 + 테스트 질의](guide/REF_SearchRouting.md)
- **2026-09-02** — ["검색해"라고 했는데 검색이 안 되던 두 경로](logs/2026/09/DEV_260902.md)
- **2026-08-30~09-02** — [외부 의학·검색 소스와 논문 카드 정착](logs/2026/08/DEV_260830.md), [9월 로그 인덱스](logs/2026/09/README.md)
- **2026-08-23** — [URL 공급자 재검증과 모델/UI/오류 정책](logs/2026/08/DEV_260823.md), [멀티 공급자 라우팅 계획](plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)
- **2026-08-22** — [서버 경계 하드닝 검토](plans/security/PLAN_HARDENING_260822.md)
- **2026-08-18** — 테스트 폴더 재편과 알약/DDG 수정은 [DEV_HISTORY](DEV_HISTORY.md#최근-작업-로그)에 통합 기록
- **2026-08-17** — [Gemini 3.7 검토](plans/models/PLAN_MODEL_3_7_MIGRATION_260817.md), [모델 API 검토](plans/models/PLAN_MODEL_API_REVIEW_260817.md), [작업 우선순위](plans/roadmap/PLAN_PRIORITY_260817.md)
- **2026-08-15** — [검색 정책 작업 로그](logs/2026/08/DEV_260815.md), [배포 검증](logs/2026/08/DEV_260815_DEPLOY_CHECK.md)

8월 날짜별 기록과 계획서의 대응 관계는 [2026년 8월 로그 인덱스](logs/2026/08/README.md)에서 한 번에 볼 수 있다.

## 문서 구조

| 경로 | 역할 |
|---|---|
| `docs/logs/YYYY/MM/` | 실제 구현·검증의 날짜별 작업 로그 |
| `docs/plans/<주제>/` | 계획, 분석, 미완료 항목과 완료 기준. 주제 폴더 `auth`·`security`·`platform`·`models`·`search`·`tools`·`viz`·`ui`·`roadmap`, 목록·상태는 [PLAN_INDEX](plans/PLAN_INDEX.md)(12-24) |
| [`docs/guide/`](guide/README.md) | 현재 동작을 설명하는 기능·아키텍처 레퍼런스 |
| `docs/guide/db/` | 추적되는 DB 스키마와 실행 순서의 유일한 출처 |
| `docs/DEV_HISTORY.md` | 날짜별 핵심 변경을 모은 장기 이력 |
| `docs/TODO.md` | 8~11월에 쌓인 옛 작업 목록(참고). 지금 남은 것은 [PLAN_INDEX 「지금 볼 것」](plans/PLAN_INDEX.md)과 [TC_PENDING](tc/TC_PENDING.md) |
| `docs/tc/` | 사용자가 화면·기기로 확인할 TC 와 결과 |

## 기록 규칙

- 의미 있는 코드 변경과 검증을 마친 날에는 `docs/logs/YYYY/MM/DEV_YYMMDD.md`를 만든다.
- 계획만 작성하거나 분석만 한 날은 `docs/plans/`에 남길 수 있지만, 월별 로그 인덱스에는 그 날짜와 계획서를 함께 표시한다.
- 새 날짜 로그는 `DEV_HISTORY.md`와 해당 월 `README.md`에 링크한다.
- 현재 동작이 바뀌면 루트 `README.md`와 관련 `docs/guide/REF_*.md`도 함께 갱신한다.
- **틀렸거나 지워진 옛 문장을 인용할 때는 ① 사실을 먼저 적고 ② 옛 문장에 취소선(`~~…~~`)과 출처 커밋을 붙인다. 옛 문장에 굵게 표시를 쓰지 않는다.**
  10-31 에 `docs/README.md` 의 낡은 문장(`채팅 모델로서 3.8 은 계획만 있고 코드에 없다`)을 날짜 로그가 **굵게 인용**했더니
  그게 현재 판정으로 읽혔다. 정정 기록은 "무엇이 사실인가" 가 먼저 보여야 한다 → [DEV_261031 §2](logs/2026/10/DEV_261031.md).
- **2026/04~07 은 월 `README.md` 를 만들지 않고 [DEV_HISTORY](DEV_HISTORY.md)로 갈음한다.**
  이 규칙은 08 부터 생겼고 소급하지 않았다 — 그 넉 달의 로그 77개는 `DEV_HISTORY` 가 이미 날짜별로 서술하고 있어
  월 인덱스는 중복에 가깝다. 08·09 인덱스의 가치는 목록이 아니라 *"이 날 무엇이 왜 틀렸나"* 의 **큐레이션**이라
  기계 생성으로는 동급이 안 된다(04~07 H1 의 절반이 `개발 노트 — 2026-04-05` 처럼 무정보다).
  판단 근거는 [09-04 문서 감사 §4](logs/2026/09/DEV_260904.md) — **빈 규칙을 남기는 것보다 규칙을 현실에 맞춘다.**
