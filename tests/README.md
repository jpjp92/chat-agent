# 회귀 하니스

```bash
npm test        # 전부(12-27 기준 94종) — tests/*.mts 를 훑어 하나씩 돌린다
npm run verify  # strict 타입(미사용 변수·매개변수, 하니스 tests/·manual/ 포함) + ESLint 오류 + knip(미사용 파일·export·미선언 의존성) + test
```

## 러너 — 🔴 실패 하나가 다른 하니스를 가리지 않는다

`npm test` 는 [`run-all.mts`](run-all.mts) 하나만 부른다. 2026-09-25 까지는 `package.json` 에
`tsx a.mts && tsx b.mts && ...` 로 19개를 **`&&` 로 엮어** 두었는데, 두 가지가 조용히 깨져 있었다:

- **`&&` 는 첫 실패에서 멈춘다.** 화면엔 "1건 실패"로 보이지만 실제로는
  **"1건 실패 + 미확인 n건"** 이다. 3개가 깨진 날엔 고치고 다시 돌리기를 3번 왕복한다.
- **목록을 손으로 적고 있었다.** 하니스를 새로 만들고 `package.json` 등재를 잊으면
  **조용히 안 돈다.**

러너는 `tests/*.mts` 를 훑어 **전부 돌린 뒤 끝에 집계**하고, 하나라도 실패하면 종료 코드 1 을 낸다.
실전 호출이 드는 것들은 `manual/` 에 있고 **하위 디렉터리는 훑지 않는다** —
그래서 `manual/` 의 파일에는 **`test-` 접두를 쓰지 않는다**(동사 접두: `probe-`·`live-`·`check-`·`audit-`·`sweep-`).

**병렬: `TEST_JOBS=3 npm test`** — n개씩 동시에 돌린다(기본 1 = 순차, 최대 8). 커밋 전 verify 용이다
(순차 ~100 s → 3개 34~44 s, 메모리 +314 MB, DEV_261208 §6). 출력은 섞이지 않게 하니스마다 모아 **끝난 순서로** 찍고,
실패 집계·종료 코드는 순차와 같다. 하니스끼리 파일·포트를 공유하지 않는다는 전제다 — 새 하니스가 공유 자원을 쓰면 순차로 확인한다.

개별 하니스도 같은 계약을 따른다 — **첫 실패에 `throw` 하지 않고** 끝까지 돌린 뒤
`통과 n · 실패 m` 을 찍고 실패가 있으면 `process.exit(1)`. `test-card-followup.mts` 가
`throw` 하고 있어서 176개 중 1번이 깨지면 나머지 175개를 못 봤다(2026-09-25 수정).

2026-08-18 에 `scripts/` 에서 옮겨왔다. 예전에는 `.gitignore` 에 하니스마다 `!scripts/test-*.mts`
예외를 한 줄씩 달았는데, **버릴 것과 남길 것이 한 폴더에 섞여 있던 게 원인**이었다.
폴더를 나눠서 예외를 없앴다 — `scripts/` 는 이제 통째로 무시되는 일회성 습작 전용이다.

## 여기 둘 자격 — 셋 다 만족

① 시크릿·환경변수를 안 읽는다 ② 네트워크를 안 탄다 ③ **프로덕션 로직을 import 해서 잰다**

③ 이 가장 중요하다. 정규식이나 문구를 **복사해 두면 프로덕션이 바뀐 뒤에도 하니스는 계속 초록**이다.
실제로 그런 하니스가 있었다(`test-search-rules.mjs`).

**복사만 위험한 게 아니라 재구현도 위험하다.** 2026-08-31 에 카드 6종(약국·병원·동물병원·법률·
영화·날씨)이 통째로 화면에 도달하지 않는 회귀가 배포됐는데 하니스 16종이 전부 초록이었다.
원인은 SSE 이벤트 루프가 `route.ts` 의 `ReadableStream` 안에 인라인이라 **import 가 불가능**해서,
하니스 3종이 각자 루프를 흉내 냈던 것이다. 흉내 낸 루프에는 실제 결함이 사는 **else-if 분기
순서**가 없었다. 루프를 `server/agent/stream-dispatch.ts` 로 빼고 `test-stream-dispatch.mts` 가
진짜 함수를 태우게 하자 같은 회귀를 재주입했을 때 11건이 동시에 빨개졌다.
→ **import 가 안 돼서 흉내 내고 있다면, 하니스가 아니라 프로덕션 코드를 옮겨야 한다.**

## `manual/` — 수동 네트워크 프로브

- **TTS 프로브**(DEV_261003): `probe-tts-latency.mts`(공급자별 첫 소리) · `probe-tts-chunking.mts`(길이 스윕·분할 비교, `TTS_PROVIDER`·`CONFIGS`) · `probe-speech-route.mts`(라우트 실호출 + **전사 기반 문장 누락 판정**, 🔴 회원 토큰 `TTS_PROBE_BEARER` 필요 — 회원 일일 한도도 소비된다). `--conditions=react-server` 로 실행(`server-only` 우회). 이 셋은 `TIER1=1` 규약을 따르지 않는다 — 키는 `TTS_USE_TIER1` 등 라우트와 같은 env 를 읽는다. `probe-tts-realtime-vs-gemini.mts`(10-20, 폴백 후보 비교 — 원문 유사도 전사 대조, `--only=gemini|realtime`. 로컬에서 Gemini 가 `SELF_SIGNED_CERT_IN_CHAIN` 이면 `NODE_OPTIONS=--use-system-ca`)
- **Decisions 수학 보조 비교**(PLAN_DECISION_ROUTER_261019 §22): `probe-decisions-math.mts [반복=2]`(유료 키, 59문항 × 2모델 — 문항은 `router-math-cases.mts`, 의도 문구는 `decisions-intents.mts` 공용, `DEC_MODEL=` 로 한 모델만, `DEC_DRY=1` 무료 점검)
- **약국 기준 장소 칸**: `probe-pharmacy-near.mts [반복=2]`(유료 키, 12문항 × 2모델 = 48회, 약 $0.05, `OUT` 필수) — `PN_DRY=1` 이면 문항 수만
- **병원 종별·진료과 고르기 비교**: `probe-hospital-type.mts [반복=2]`(유료 키, 40문항 × 3모델 = 240회, 약 $0.2) — 도구 칸 채우기(3.5 Flash-Lite·gpt-6-luna) vs gemini-decision-2, 앱의 병원 도구가 DB 로 보내는 조건으로 채점. `HT_NEAR=1` 이면 역·장소 16문항(기준 장소 칸까지, 64회 약 $0.06), `HT_DRY=1` 이면 호출 없이 채점 경로만
- **의도 전체 비교**(PLAN_DECISION_ROUTER_261019 §23): `probe-intents-all.mts <router|decision> [저장 파일]`(유료 키, 한쪽 431회 — 단일 턴 395·인젝션 5·검색 31, `DRY=1` 무료 점검)
- **라우터 판단 API 프로브**(PLAN_DECISION_ROUTER_261019): `probe-decisions-router.mts` — 현행 라우터 vs OpenAI Decisions 를 같은 질의(`router-cases.mts`, `live-intent-routing` 과 공용)로 교대 측정(정확도·지연·확신도). `--dry` 호출 0회, `--one` Decisions 1회로 응답 형식 확인, `PROBE_OUT=파일` 원자료. 기본 3라운드 = 114회(Decisions 57 · 유료 Gemini 57). 카드 후속 멀티턴은 `probe-decisions-multiturn.mts`(라우터 LLM 층 intent+follow_up 비교, 기본 2라운드 72회). Decisions 호출·질문은 `decisions-client.mts` 공용(문구 `--q=v1|v2`, `--decisions-only` 는 현행 라우터 생략 — 회귀·문구 비교용). 검색 판정·인젝션·긴 입력 지연은 `probe-decisions-extra.mts --search|--inject|--latency`. `--router-only` 는 Decisions 생략(현행 라우터 검증용, 10-23). 라우터 LLM 만 OpenAI 모델로 바꿔 끼운 비교는 `probe-router-gpt.mts --model=gpt-6-luna --set=…`(프롬프트·규칙 그대로, fetch 단에서 가로챔 — 출력의 "가로챈 호출" 수가 0 이면 무효). K-EXAONE 비교는 `probe-router-exaone.mts --set=… --cfg=low|off-schema|off-json|low-json`(Gemini 유료와 교대, 모델 원래 의도·깨진 JSON·429 재시도 집계 — 429 를 라우터에 넘기면 Gemini 키가 블랙리스트에 올라 무효가 되므로 안에서 재시도), 요청 옵션 확인은 `probe-exaone-options.mts`(무료 키, 초당 1회, 11-09 → DEV_261109 §3). **골든셋**(10-23): `router-golden.mts`(동결 검증 세트 — 이 문장으로 프롬프트를 고치면 `router-cases.mts` 로 옮기고 새 문장을 채운다, 기준 `docs/guide/REF_ROUTER_LABELS.md`) · `--set=golden` · `probe-router-judge.mts --compare=gem.json,gpt.json,dec.json`(gpt-6.1-sol 이 기준 문서만 보고 판정, 갈린 문장만 출력 — 정답은 사람이 정한다). 세트 기대값의 `alt` 는 복수 정답. 프롬프트 A/B 는 `ROUTER_VARIANT=reasoning`(프로브에서만 systemInstruction 변형, `router-prompt-variant.mts`). 멀티턴도 `--router-only`. medical_qa 답변 형식(증상·치료 제목·진료 권고)은 `probe-medical-answer-shape.mts`(실제 그래프, 유료). 약 카드 URL 무결성은 `probe-drug-card-urls.mts`(실제 그래프, `MODEL=` 로 Gemini·GPT, 약 5종×회수, 10-24) · 약 답 출처 칩(식약처 링크)은 `probe-drug-sources.mts`(라우트와 같은 스트림 디스패치, 약 4종 × `MODELS=`, 결과 JSON 인자, 10-25)
- **Gemini 4 Hydrogen·Helium 프로브**(PLAN_GEMINI_4_HYDROGEN_261113, 유료 키): `probe-hydrogen-ab.mts [결과.json]` — 한국어 10문항 × 구성(3.8 `low`·Hydrogen `low`·`medium`·지시문 무사고·Helium `minimal`·`low`(12-22)), `EXTRA=1` 환각 2문항 추가, 첫 글자·전체 시간·토큰·지금/1월 이후 비용, 답 본문은 파일로(`ONLY=키,키` 로 구성 선택) · `probe-hydrogen-thinking-off.mts [diag]` — thinking 끄기 설정 변형, `diag` 는 빈 응답의 종료 사유. 스모크는 `probe-gemini-38.mts gemini-4-hydrogen`
- **Gemini Helium 앱 경로 프로브**(PLAN_GEMINI_HELIUM_261223, 유료 키): `TIER1=1 probe-helium-app-path.mts [outDir]` — 실제 그래프로 일반·검색 10문항(T1) × 3.6·3.8·Helium, 실제 쓰인 모델·의도·검색·출처·첫 글자·생각 토큰(fetch 를 감싸 usageMetadata)·1월 이후 턴당 비용. T2(약·날씨·논문)는 도구 의도가 역할 모델로 가서 모델 비교엔 안 쓴다. `ONLY`·`MODELS`·`CASES`
- **논문 종합 모델 비교**(PLAN_PAPER_SYNTH_MODEL_261224, 유료 키): `TIER1=1 probe-paper-synth.mts <outDir>` — 라우터·도구 인자·PubMed/arXiv 응답을 문항별로 고정하고 종합 단계만 모델을 바꾼다(`gemini-3.5-flash-lite` = 바꾸기 전). 종합 시간·토큰·산문 길이·`search_web` 호출. `MODELS`·`CASES`·`RUNS`. 5문항 × 3모델 × 2회 ≈ $0.2
- **GPT 긴 정리 답 "먼저 찾기"**(PLAN_WEB_EVIDENCE §15~§17, 유료 키): `TIER1=1 probe-search-first.mts <outDir> [반복]` — 실제 그래프의 GPT 검색 요청만 가로채 찾기 → 쓰기 두 단계로. 시간·출처 수, 목록과 답 저장
- **최신 연구 동향**(같은 계획 2단계, 유료 키): `TIER1=1 probe-router-trend.mts [반복]` — 기준 커밋과 라우터 판정 A/B(라우터만, 5초) · `TIER1=1 probe-trend-turn.mts <outDir> <모델>` — 종단: 카드 최근 연도 비율·웹 출처·짝 없는 번호·첫 글자. 모델마다 프로세스를 나눠 동시에(arXiv 문항은 429 가 나니 하나씩)
- **키 tier 프로브**(PLAN_GEMINI_PAID_FIRST_261004 §4-0): `probe-gemini-key-tier.mts` — `API_KEY_TIER1` vs 무료 풀을 router·generate·grounding 3축으로 교대 측정(TTFB·전체 중앙/p90·실패 종류). `--dry` 는 호출 0회로 계획만, `PROBE_OUT=파일` 로 원자료 저장. 기본 3라운드 = 72회(유료 36)
- **차트 x축 픽셀 검사**(PLAN_CHART_AXIS_261105): `check-chart-axis-pixels.py` — 운영 `components/chart-axis.ts` 를 esbuild 로 번들해 실제 ApexCharts 와 헤드리스 Chrome 에 띄우고 점의 화면 x 간격(AX-01 8배·AX-04 불규칙 연도)·모바일 가로 스크롤(12개월 없음·30개 있음)·라벨 겹침·y-x 라벨 간격·라벨 잘림·선이 최솟값 아래로 안 꺼짐·눈금 간격을 잰다. 네트워크·키 없음(python playwright 필요)
- **하디-바인베르크·자연선택·포식자–먹이**(PLAN_BIOSIM_POPGEN_261213): `probe-biosim-popgen.mts [반복=1] [모델,…]`(유료 키, 13사례 × 4모델 — biology 의도, 기대 type 의 `json:biosim` 이 `normalizeBioSim` 통과·매개변수(p·q2·관찰 수·적합도)가 질문과 맞는지, 본문 세대 수·χ² 단정, 회귀(HH·미구현 부동에 블록 없음), `POPGEN_SHOW`·`POPGEN_CASES`)
- **수학 의도·그래프**(PLAN_MATHPLOT_261213): `probe-mathplot.mts [반복=1] [모델,…]`(유료 키, 8사례·10턴 × 4모델 — math 의도 비율, `json:mathplot` 이 `normalizeMathPlot` 통과, 풀이 단계·검산, 슬라이더 언급, 회귀(더치페이 general·통계 json:chart), `MATH_SHOW=1` 로 못 미친 답 앞부분) · 계산 답의 첫 줄·최종값은 `MATH_CASES=ORD-`(8문항, 정답을 함께 출력 — 대조는 눈으로), `MATH_ARM=order` / `low` / `medium` 으로 방법 비교·시간·luna 비용, `MATH_ARM=app MATH_CASES=RO-` 는 앱 그대로 회귀 4문항, `MATH_CASES=ACC-` 는 영역별 정답률 24문항(문항·정답은 `math-accuracy-cases.mts` 가 계산), `FRC-` 는 분수 정리·단위 환산 4문항
- **화학 결정구조**(CHEM-CRYSTAL-01, DEV_261211): `probe-chem-crystal.mts [반복=2] [모델,…]`(유료 키, 결정 3사례·분자 2사례 × 4모델 — 결정 질문의 `json:crystal` 카드(형식 판정 통과)·`json:smiles` 0, 분자 질문의 smiles 회귀)
- **분자 카드 PubChem 조회**(PLAN_PUBCHEM_ENGLISH_NAME_261211): `probe-chem-pubchem.mts [반복=1] [모델,…] [기준 git=HEAD]`(유료 키, 한국어 분자 질문 5 × 모델 × 기준 커밋 vs 작업 트리 smiles 조각 A/B — `RENDERER_SECTIONS.smiles` 를 실행 중 바꿔 변형별로 차례로. 블록마다 카드와 같은 순서로 PubChem 실제 조회 → 검증 수, 모델 SMILES 의 ConnectivitySMILES 가 기대 물질과 같은지, `name` 유무, 블록 누락)
- **큰 분자 json:smiles 억제**(DEV_261211, 실측만): `probe-chem-large-molecule.mts [반복=1] [모델,…]`(유료 키, 6질문 × 모델 × A/B — A 지금 smiles 조각, B 끝에 큰 분자 금지 한 줄을 실행 중에만 붙임. 인슐린·셀룰로오스·폴리에틸렌은 카드 없음, 파클리탁셀·반코마이신·카페인은 카드 있음이 맞음, json:bio 수)
- **고분자 반복 단위**(PLAN_POLYMER_REPEAT_UNIT_261212): `probe-chem-polymer.mts [반복=1] [모델,…] [기준 git=HEAD]`(유료 키, 8질문 × 모델 × A/B — A 기준 커밋 smiles 조각, B 작업 트리. 고분자는 `*` 정확히 2개, 인슐린은 smiles 없음, 저분자는 `*` 없는 카드가 맞음, 고분자 SMILES 출력, `POLY_CASES=vancomycin` 사례 고르기)
- **고유명사 보존**(PLAN_ENTITY_FIDELITY_261211): `probe-entity-fidelity.mts [반복=2] [모델,…] [기준 git=HEAD]`(유료 키, `url_cache` 원문을 앱과 같은 `[URL_CONTENT]` 형식으로 — 기준 커밋 vs 작업 트리 `[LANGUAGE ENFORCEMENT]` A/B, 원문 개체형 라틴 토큰 보존 수·관찰된 음역형·원문 밖 라틴 단어·혼입. 본문 출력 없음, `ENTITY_URL` 로 다른 URL)
- **문자 체계 혼입**(PLAN_OUTPUT_LANGUAGE_GUARD_261210): `audit-mixed-script.mts [일수=30]`(호출 0 — 저장된 답을 운영 탐지 함수로 훑어 날짜·문자 체계·문제 단어·trace 만 출력, 본문 없음) · `[PROBE_LANG=ko|en|es|fr|ja|zh] probe-mixed-script-models.mts [반복=2] [모델,…]`(유료 키, 같은 8주제를 그 언어로 × 모델 4 × 반복, 실제 그래프 — ja·zh 는 UI English. 모델별 혼합 단어·언어별 기대 문자 밖 단어 답 수, 12-10 ko 64턴 + 5개 언어 160턴 실측)
- **멀티턴 근거 복원**(PLAN_EVIDENCE_RECALL_261217 §7): `audit-evidence-recall.mts [일수=60] [표본 경로]`(호출 0 — Supabase 대화에서 검색 답 뒤 후속 턴의 출처 유무·창 밖·입력 크기 집계, 수작업 판정 표본은 `/tmp`·`reference/` 에만 — 경로 검사)
- **GPT 답 길이**(DEV_261219 §10): `probe-verbosity.mts [반복] [팔,…]`(실제 그래프 8사례 × 반복 × 팔 — luna 운영·`luna-gptlen`(GPT 용 길이 문장 후보)·verbosity low/high·effort low·gemini 기준, fetch 를 감싸 Responses 요청에만 값을 넣음, 본문 글자 수·제목·목록·카드·지연·출력 토큰, 원문은 `VERB_OUT`)
- **자유물체도 수직항력**(PLAN_SIM_IMPROVEMENT_261220 A8): `probe-freebody-normal.mts [반복=1] [기준 커밋]`(gpt-6-luna, 사례 3 × 반복 × A/B — 30° 위로 당김·수평 당김+마찰·엘리베이터, 판정은 지금 코드 `normalizePhysics`→`solveNormal` 로 카드 N·ΣF 방향·본문 N)
- **수학 의도 라우팅**(PLAN_MATHPLOT_261213 §9-12): `probe-router-math.mts [반복]`(유료 키, 라우터 59회 — 적분·분포 확률·수열·좌표·개념 설명·문장제가 math 로, 생활 계산·비 올 확률·혈액형·인구 분포는 그대로, `ROUTER_ARM=before` 로 넓히기 전 정의와 비교) · 카드는 `MATH_CASES=AR- probe-mathplot.mts`
- **병원 검색 진료과**(DEV_261227 §14): `probe-hospital-subject.mts [반복=2] [기준 커밋=HEAD]`(유료 키, 8문항 — GPT-6 luna 가 병원 도구에 보낸 진료과·종류, 병원 지시문이 기준 커밋과 다르면 전후 비교)
- **생물 시뮬레이션**(PLAN_BIO_DIAGRAM_261129 §6): `probe-router-biosim.mts`(유료 키, 라우터 12회 — 활동전위·TTX 질문이 biology 로, 포물선·회로·인슐린·인구 그래프는 그대로) · `probe-biosim-generation.mts [반복] [git 기준]`(gpt-6-luna, 사례 10 × 반복 × 2 — 기준 커밋 vs 작업 트리 biosim 조각 A/B, 두 조각이 같으면 멈춤, 블록 개수·type·매개변수·금지 문구·본문 블록 이름 판정, 토큰·지연·사례별·유형별 통계, `BIOSIM_SHOW=1` 이면 답 출력, `BIOSIM_CASES=전류,피셔` 사례 고르기, `BIOSIM_MODEL=gemini-3.8-flash` 면 Gemini 유료 키) · `audit-biosim-blocks.mjs [시작 ISO]`(호출 0 — DB 에 저장된 json:biosim 블록의 type·매개변수만 출력, 미구현 type·비교 카드끼리 2개 이상 다른 매개변수·4개 이상 블록 경고)
- **연구 질문 목적 분류**(PLAN_RESEARCH_SEARCH_261215): `probe-router-research-goal.mts [반복=2]`(유료 키 `TIER1=1`, 24건 × 2안 × 반복 = 96회 — 현재 `router.ts` AS-IS vs `research_goal` 후보 TO-BE 교대 A/B 비교) · `probe-research-e2e.mts [모델목록]`(유료 키 `TIER1=1`, 5건 × 2모델 = 10턴 — `compileAgentGraph()` 종단 실측)
- [Gemini 모델 프로브](manual/gemini-3-8/README.md): 오프라인 앱 연결 감사, 제한된 SDK/LangChain 호환성 검사, 3.6/3.7/3.8 intent별 정답률 비교. 전부 기본 dry-run이며 `--live`에서만 키를 읽고 호출한다.

`tests/manual/`은 외부 공급자·실사이트 상태를 재현하는 수동 진단 도구다. 환경변수와 네트워크를
사용할 수 있지만 `npm test`에는 포함하지 않는다. 자동 회귀 하니스의 위 세 조건과 섞지 않으며,
실행 시 외부 API 크레딧이 소모될 수 있다.

### 🔴 `TIER1=1` — 기본으로 붙이되, 함정 둘을 알고 붙인다

프로덕션 Gemini 는 **무료 키 12개 로테이션**(`API_KEY`~`API_KEY12`)이고, `TIER1=1` 은 그것을
**전부 지우고 `API_KEY_TIER1` 유료 키 단독**으로 바꾼다. OpenAI 는 애초에 `OPENAI_API_KEY_TIER1`
하나뿐이다. 프롬프트·응답 품질 측정은 **유료 키로 돌리는 게 기본**이다 — 무료 키가 일일 쿼터로
마르면 라우터가 규칙 폴백으로 떨어져 측정이 조용히 오염된다(전부 `general` 이 된 사례가 있다).

**함정 ① 티어가 모델 경로를 바꾼다.** [models.ts](../server/models.ts) 의 `freeTierSearch` 는
*과금 사실*이다 — 3.x 는 무료티어에서 Google Search grounding 이 **429** 라
`needsSearchFallback` 으로 **2.5 로 강등**된다. 유료 키로 돌리면 그 강등이 안 걸려
**프로덕션과 다른 경로를 재게 된다.**
→ **검색이 끼는 측정은 `gemini-2.5-flash` 로 핀한다.** `freeTierSearch`·`groundingReliable` 이
둘 다 true 인 유일한 모델이라 **무료·유료 어느 키로도 같은 경로**를 탄다. 기본 모델 3.6 도
검색 턴이면 결국 2.5 로 오므로 이게 프로덕션 경로이기도 하다.
(3.6 을 유료 키로 직접 그라운딩시키면 **TIER1 실측 정답률 2/5** 인 경로가 열린다 — 모델 품질
잡음이 측정하려던 효과를 덮는다.)

**함정 ② 키 로테이션을 안 탄다.** 유료 키 **하나**로 돌므로 429 처리·블랙리스트·키 순환은
전혀 실행되지 않는다. **쿼터·429·로테이션을 재는 측정에 `TIER1=1` 을 붙이면 안 된다.**

⚠️ 모델 캡이 **실호출로 검증됐는지**도 본다. `gpt-6-luna` 의 캡은 아직 **모델 카드 기재값뿐**이라
(`live-openai-chat-models.mts` 가 그걸 재는 하니스다) A/B 팔로 쓰면 모델 불확실성이 섞인다 —
검증된 `gpt-5.6-luna` 를 쓴다.

- `probe-model-usage.mts`: 사용량 집계가 공급자 원본 숫자와 같은가 — 유료 9회(약 $0.03). `save` 를 주면 DB(development)에 더한다
- `npm run audit:url-openai -- <URL>`: `OPENAI_API_KEY_TIER1`로 장애 표본의 웹 검색과 정확한 URL 출처 확인
- `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/live-paper-card.mts [모델] [질의]`: 그래프를 실제로 돌려
  논문 카드가 나오는지 확인(PubMed·arXiv 양쪽 — 질의 주제에 따라 라우터가 고른다).
  **식별자(PMID/arXiv ID·DOI·URL·제목)와 근거 등급/심사여부를 도구 출력과 대조**한다 —
  모델이 카드를 다시 쓰던 시절 3개 모델 중 1개만 통과했고, 그래서 카드를 코드가 고정하게 바꿨다.
  🔴 **`TIER1=1` 을 붙여라** — 무료 키가 일일 쿼터로 마르면 라우터가 폴백해 비의생명 논문 질의가
  `general` 로 강등되고, 코드는 멀쩡한데 라우팅 회귀처럼 보인다(실측으로 3회 오진했다).
  하니스가 폴백을 감지하면 경고를 찍는다
- `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/live-paper-routing.mts [반복수]`: 논문 라우팅 3분기(pubmed·arxiv·없음)
  누수율 측정. 🔴 **`TIER1=1` 을 붙여 유료 키로 돌려야 한다** — 무료 키 12개로 45회를 돌리면
  라우터가 429 로 죽고 규칙 폴백(→ general)으로 떨어져 측정이 통째로 오염된다(실측)
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/live-paper-multiturn.mts [모델]`:
  논문 카드 **멀티턴** 7턴을 실제 그래프로 이어 돌린다. 단발 하니스가 못 보는 자리다 —
  후속 설명이 재조회하는가 · 번호가 대화 너머로 유지되는가(LLM 변별 판정기) · 새 주제는 재조회되는가 ·
  다른 도메인(날씨)을 납치하지 않는가 · 지난 턴 카드 번호가 새 카드에 흘러들어오는가.
  🔴 route.ts 의 마커 처리를 **같은 함수로** 재현한다 — 복제하면 사용자가 보지 않는 글을 검사하게 된다
- `IMG_URL=<공개 이미지 URL> npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-image-paper-multiturn.mts [모델] [--only A|B]`:
  **사진 속 논문 멀티턴**(IMG-PAPER-MT-01, DEV_261208). 클라 히스토리 → `buildHistoryMessages`(창 밖 강등 포함) → 그래프로
  A(사진 → 검토 → 논문 찾기 → "사진에 있던 논문") · B(제목 → 모호한 "그 논문" → 두 번째 논문) 6턴. 원본 PMID 가 카드에
  있는지·`requested`·`notFound`·모델이 넘긴 `titles` 를 찍는다. Gemini 는 TIER1 단독, 기본 모델 gpt-6-luna. `VERBOSE=1` 이면 본문 출력
- `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-retraction.mts`: 실제 PMID 4건으로
  PubMed 응답을 직접 본다 — 철회 판정(40323973), 통짜 초록의 꼬리 제거(27055821), 초록 자체가
  없는 논문(23306139·24468694). 오프라인 하니스는 규칙을 보고 이건 **데이터**를 본다
- `npx tsx --env-file=.env tests/manual/probe-paper-tool.mts [검색어]`: 프로덕션 `paperTool` 을 실호출해 `json:paper` 카드가
  제대로 나오는지 확인 (필수 필드·등급·DOI 보유율)
- `TIER1=1 npx tsx tests/manual/live-intent-routing.mts [반복수]`: 의도 분류 **정확도와 지연**을 함께 잰다.
  라우터 모델을 바꿀 때 전후를 같은 자로 재는 용도다 — 라우터는 매 턴 serial-blocking 이라 정확도만
  보고 올리면 안 된다. 실측 오분류 7종 + 막으면 회귀인 진짜 조회 12종 (§6.28)
- `TIER1=1 npx tsx tests/manual/live-card-suction.mts [반복수]`: 화면 카드가 **다음 턴의 무관한 질의를
  끌어당기는지** 를 대조군(카드 없음)과 나란히 잰다. 카드 7종 × 질의 8. `intent` 만이 아니라
  `needsSearch` 와 카드 후속 플래그를 함께 본다 — 의도는 맞고 근거만 조용히 바뀌는 결함이 있다(§6.22).
  `TIER1=1` 없이 돌리면 429 → 규칙 폴백으로 전부 `general` 이 돼 측정이 무의미해진다
- `npx tsx tests/manual/probe-arxiv-latency.mts <결과 json 경로>`: arXiv 조회 32번의 응답 시간·성공률·캐시 적중(유료 호출 0, 간격 3.1초, 3~5분)
- `npx tsx tests/manual/probe-openalex.mts <결과 json 경로>`: OpenAlex 로 arXiv 논문 찾기 — 시간·제목 일치·지어낸 제목·처음 올린 때(LLM 호출 0, 검색 36번, `ONLY_NEW=1` 이면 10번)
- `npx tsx tests/manual/audit-paper-cards.mts <표본 저장 경로> [일수=60]`: 저장된 논문 카드의 질문·검색어·제목을 표본 파일로(PAPER-04, 유료 호출 0·읽기만). 관련성 판정은 제목을 읽고 한다. 표본은 저장소 밖이나 `tests/manual/data/` 에만
- `npx tsx --env-file=.env tests/manual/probe-paper-relevance.mts [--arxiv] [--subject] [질의부분일치]`: 카드에 **주제와
  무관한 논문**이 섞이는 비율을 잰다. 두 지표의 분리력을 비교한다 — 평면 용어 커버리지(실측상 **못 쓴다**:
  무관 75% vs 관련 50%)와 주제어 존재(코퍼스 수록량이 가장 적은 용어). 필터를 넣은 뒤로는 0건이 정상이라
  회귀 감시용이 됐다(5/50 → 0/49, §6.23). `--subject` 는 **개입어가 질병어보다 흔한 질의**를 더한다 —
  거기서 주제어가 뺏겨 fail-open 이 발동한다(18질의 중 2종, §6.27). 대안 규칙 ③의 분리력도 함께 찍는다
- 🔴 **논문 도구의 스키마·설명을 만졌으면 `live-paper-card.mts` 를 두 공급자 모두에서 돌린다.**
  Gemini(LangChain)와 OpenAI(strict function calling)는 파라미터 정의를 공유하지 않았던 적이 있어,
  한쪽만 고친 회귀가 2026-09-03 에 `gpt-5.6-luna` 에서만 보였다(Gemini 는 정상이었다).
- `npx tsx tests/manual/live-arxiv-query.mts [질의…]`: arXiv 검색어 조립을 **실제 API 로** 태워
  상위 5건의 관련도를 잰다(11케이스, 케이스당 2회 호출 · 3초 간격이라 ~80초). 조립을 만졌으면
  이걸 돌리기 전에는 판단할 수 없다 — 실제로 이 프로브가 *"범용어를 AND 에서 뺀다"* 는 수정이
  `graph neural network` 를 0/5 로 무너뜨리는 걸 잡아 되돌리게 했다.
  ⚠️ **숫자만 보지 말고 제목을 읽을 것** — 관련도는 정규식 근사고, 느슨한 정규식이 회귀를 숨긴 적이 있다.
- `npx tsx --env-file=.env tests/manual/probe-paper-apis.mts`: PubMed E-utilities·CrossRef 가 실제로 검색되고
  DOI·인용 URL 을 주는지 검증 (NCMIK OpenAPI 는 `kwd` 를 무시해 폐기했다 — 그 판정을 재현한다).
  `NCBI_KEY` 없이도 돌지만 §4 에서 429 가 난다
- `npx tsx tests/manual/check-legacy-image-field.mts`: `chat_messages` 실제 컬럼과 첨부 저장 형태를 조회해 `Message.image` 하위호환 필드 제거 가능 여부 판단 (Supabase 자격증명 필요)
- `npx tsx tests/manual/check-real-broken-citation.mts`: 생 URL 이 노출됐던 실제 DB 답변에 정리 규칙을 적용해 마커 보존/노출 0 확인 (Supabase 자격증명 필요)
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-layer-conflict.mts --live [--rounds 7]`:
  **`fetch` 를 eutils 에만 가로채** PubMed 장애/0건을 만들고 **실제 그래프**를 돌린다. 장애를
  "근거 없음" 판정으로 바꿔 말하는지 + 조회가 비었을 때 사용자에게 줄 게 남는지 측정
  (Gemini 키 소모, 라운드당 2회). `--rounds` 기본 7 — 단발 판정을 막는다
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-time-block-position.mts --live [--rounds 7] [--only a|c] [--provider gemini|openai]`:
  9단계 Q1 — 시각 블록을 base **앞**(현재)과 맨 **끝**에 두고 진짜 그래프로 비교(PLAN §10-11 사전 등록).
  a 팔은 프로세스 시계를 **내일 00:20 KST** 로 옮겨 "가장 새 검색 자료 = 주장된 오늘의 전날"을
  만든다 — 2026-08-24 결함과 같은 구조. 모델 고정: `gemini-2.5-flash`(티어 무관 같은 경로) ·
  `gpt-5.6-luna`(실호출 검증된 캡). Gemini·OpenAI **유료 키 둘 다** 소모, 기본 56턴(~112 모델 호출)
- `npx tsx --env-file=.env.local --tsconfig tests/tsconfig.probe.json tests/manual/probe-openai-stream.mts`:
  **GPT 답 스트리밍 실호출** — 첫 조각까지·전체 시간, 조각 합 = 완성본인지(검색 답은 인용 정리로 달라 끝에 바꿔 끼움). 4회(검색 2) ≈ $0.03, 회원 키(PLAN_STREAMING_ANSWER_261221)
- `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-openai-latency.mts --tail` → 이어서 `--report`:
  luna(OpenAI Responses) **호출 지연 분포**. `OPENAI_CHAT_TIMEOUT_MS` 120 은 아직 추정이라
  실측으로 다시 정하기 위한 것(DEV_260928 §11, TODO §5-e). **API 키를 안 쓴다** — 프로덕션
  `vercel logs --follow` 를 받아 적는다.
  - 🔴 **`--tail` 은 사용자가 직접 돌린다.** 켜 둔 채 웹에서 luna 로 질문해야 줄이 생긴다.
  - 🔴 **"며칠 뒤 로그 긁기" 는 안 된다.** 무료티어는 런타임 로그 보존이 짧아 `vercel logs --json`
    레코드가 `"logs":[]` 로 온다 — 요청 줄만 남고 console 본문이 사라진다(2026-09-28 실측).
  - `--report` 는 저장본만 읽는다(재호출 0). 판정은 길이가 아니라 **상한 대비 여유**로 한다.
  - 기본 프로젝트는 운영 `chat-agent`(12-19 `chat-agent-dev` 에서 이름 변경 — 옛 운영은 `chat-agent-legacy`).
  - 수집본은 `tests/manual/data/` 로 가며 **gitignore 돼 있다** — 사용자 질문·검색어가 섞인다.
- `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-q2-exposure.mts`:
  9단계 Q2 의 **노출 범위**를 센다 — 런타임 컨텍스트 × 턴 규칙 15조합 중 몇이 실제로 **공존**하는지.
  오프라인·**API 키 0**(조립기만 돌린다). 결과 7/15 이 계획의 *"카드 후속만 해당"* 주장을 정정했다
  (그중 카드+턴규칙은 2건뿐). 🔴 표지가 base 에 이미 있으면 **선행 검증이 exit 1 로 막는다** —
  문자열 표지를 쓰다 15/15 전부 거짓 양성이 났던 자리다(DEV_260928 §10)
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-grounding-date.mts --live`:
  **그라운딩이 주입 날짜를 덮어쓰는가** — §5-a 의 기각 가설을 재확인한다. 답: 덮어쓰지 않는다
  (검색 ON/OFF 6회 모두 주입값, `src=10` 포함). ⚠️ 첫 시도는 ON 팔에서 `src=0` 이 나와 **무효**였다
  (순수 날짜 질문은 검색을 안 붙인다) — 질문을 바꿔 검색을 실제로 붙인 뒤에야 조건이 성립한다
- `TIER1=1 npx tsx tests/manual/probe-chart-source-tiers.mts`: 차트 질문의 grounding **출처 도메인 분포**와
  출처 구간이 `json:chart` 블록을 덮는지(6 호출, 유료). 11-06: 덮은 횟수 0/6 — 출처는 본문에만 붙는다
- `TIER1=1 npx tsx tests/manual/probe-chart-text-consistency.mts [outDir]`: 출처 붙은 본문의 (시점, 수치) 와
  차트 같은 시점 값 비교(16 호출, 유료). 원문은 outDir 에 저장(redirect URL 제외) — PLAN_CHART_SOURCE_261106 §3
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chart-app-path.mts [outDir] [runs]`: 위 비교를
  **앱 경로**(route.ts 와 같은 그래프·디스패치 — 라우터·검색 게이트·강등)로. 실제 모델·검색 여부를 함께 기록.
  11-06: 강등 0/16 · 실제 불일치 0/42(자동 7 은 전부 오탐) — 위험은 환율 시점 오류·기준 혼재
- `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chart-router-search.mts`: 통계 차트 질문 16개의
  라우터 **검색 판정만**(생성 없음). 11-06: 15/16, 통계 질문은 전부 on
- `npx tsx tests/manual/bench-tracing-overhead.mts [반복]`: LangSmith 추적 오버헤드 — 가짜 모델·전송으로 끔/숨김/원문 모드의 턴당 시간 비교(비용 0). 11-07: 숨김 +5.4ms · 원문 +7.8ms
- `TIER1=1 [FROM=n] npx tsx tests/manual/probe-chart-fresh-ab.mts [outDir] [runs]`: 빠르게 변하는 시계열 6개를
  직전 규칙(prev) vs 현재 `prompt.ts` 의 `[STATISTICS SOURCING]`(cur)으로 A/B(24 호출, 10분 넘음 — `FROM` 으로 나눠 돌린다).
  prev 는 스크립트 안 `PREV_RULE` 로 현재 블록을 바꿔 만든다 — 규칙을 다시 고치면 PREV_RULE 도 갱신.
  11-06: "최근" 에 오래된 값 3/11 → 1/12 · 11-07 보강안: 제목 기간 4/12 → 12/12, 공식 0 고지 0/5 → 2/3
- `TIER1=1 npx tsx tests/manual/probe-chart-origin.mts [outDir] [runs]`: 모델이 `json:chart` 의 `origin`
  (provided·function·external)을 맞게 쓰는지 + 후보 규칙이 함수·사용자 숫자 차트를 망가뜨리지 않는지(20 호출). 11-06: 20/20
- `npx tsx --env-file=.env.local --tsconfig tests/tsconfig.probe.json tests/manual/live-citation-followup.mts [model] [후속발화]`:
  그 대화를 히스토리로 재생해 **실제 그래프**로 후속 검색 턴을 돌리고 생 URL 노출 여부 확인 (Gemini 키 소모)

2026-08-23 네트워크 실측 요약:

- Wikidocs direct/Jina/일반 Puppeteer는 Cloudflare challenge로 실패
- ScrapingBee `render_js=true + premium_proxy=true + country_code=kr`는 신규 글 200·5.66s·12,460자
- GPT-5 mini와 GPT-5.6 Luna는 신규·미색인 Wikidocs 글 실패; 과거 색인 글은 일부 성공
- GeekNews는 Chrome/141 direct 200·169ms·7,604자, browserless도 200·4.4s·동일 7,604자
- Brunch 실주소 캐시 우회 요청은 `scrapingbee-static` 200·8.89s·4,507자

전체 판정과 URL별 수치는 [`DEV_260823`](../docs/logs/2026/08/DEV_260823.md)에 고정한다.

## 하니스가 실제로 잡는지 확인할 것

**통과하는 테스트는 공짜다. 실패할 수 있는 테스트만 값이 있다.**
2026-08-18 오전에 "레거시 첨부 이미지가 보이는가"를 최우선 롤백 기준으로 세웠는데,
그 경로는 공개 URL 직행이라 **RLS 와 무관해서 애초에 실패할 수 없는 테스트**였다.
→ 새 케이스를 넣을 땐 **고친 코드를 잠깐 되돌려 실패하는지 보고** 넣는다.

## 목록

| 파일 | 무엇을 지키나 |
|---|---|
| `run-all.mts` | **하니스가 아니라 러너다** — 위 "러너" 절 참조. 수집이 0건이면 실패한다(규칙이 깨진 것을 통과로 세지 않는다) |
| `test-intent-rules.mts` | 의도 분류 룰 — 잡아야 할 것 / 잡으면 안 될 것 양방향 + **논문↔소프트웨어 산출물 가드**(`레포 검색` 이 arXiv 카드로 가지 않는가 / 진짜 논문 요청은 유지되는가) |
| `test-search-policy.mts` | 검색 on/off 판정 + **공급자별 tier 400**(Gemini 의 이미지+grounding 제약을 OpenAI 턴에 적용하지 않는다 — 대조군으로 `provider` 미지정 시 기존 동작 고정). 멀티턴 가드는 라우터 LLM 이 검색 on 으로 본 턴을 덮지 않는다(DEV_261122 §10) |
| `test-weather-followup.mts` | 날씨 후속 발화 + 날짜 경계(KST 자정) |
| `test-card-followup.mts` | 약국·병원·동물병원·법률 카드 후속 판정 + fast-pass 내부 지시문 차단 + Gemini 도구 강제 + 약국 현재 영업 상태 계약 + 라우터가 수학 등으로 본 질문은 카드 후속 아님 · 카드와 다른 지역·진료과만 적으면 새 조회(12-29) · 따옴표로 감싸도 같음(01-02) |
| `test-storage-name.mts` | 업로드 파일명 정규화 — 확장자 보존은 `parse-document` 가 의존하는 계약 |
| `test-pill-messages.mts` | 알약 응답 문구·파싱·웹 폴백 게이트·라우터 지름길 |
| `test-pill-face-match.mts` | **MFDS exact 면별 대조** — 앞·뒤 각인 OR 검색 1건을 exact 로 보던 것(앞 ABC/뒤 123 사진에 ABC 만 가진 약이 카드로), 읽은 면의 코드가 각각 있어야 일치(PLAN_PILL_IDENTIFY_261128 G9) |
| `test-pill-web.mts` | **약 식별 웹 후보** — "후보 줄"(제품·제조사·각인·제형·색상·URL) 파싱(낱알식별 도메인 밖 링크 버림)과 서버가 만드는 웹 후보 표 + DB 참고 표(생성 모델이 규칙 충돌로 웹 후보를 버리던 것, 11-28) |
| `test-pill-vision.mts` | **약 식별 비전 정규화** — 면별 상태(미촬영 면 검색 제외)·혼동 글자 대안 거르기·재촬영 조건(각인 못 읽음 + 나쁜 사진/판독 불가 면)·확인 못 한 면(11-29, P1) |
| `test-pill-crop.mts` | **약 사진 알약 영역 자르기** — 합성 이미지로: 작게 찍힌 알약만 자르고, 이미 큰 알약·비슷한 후보 둘·물체 없음은 원본(엉뚱한 곳을 자르면 원본보다 나빠진다, 11-29 P2-6 A) |
| `test-message-parts.mts` | **답 본문 → 파트 나누기 골든**(`lib/message-parts.ts` `splitMessageParts`, 블록 목록 `lib/chat-blocks.ts`) — ChatMessage 리팩토링 안전망. 표본 42개(블록 17종·정규화 탈락·깨진 JSON·카드 여럿·날씨 순서·전처리 — 블록 앞/끝 글 차이 포함·스트리밍 미완성/`$$`/표)의 파트 종류 + JSON 해시, 계약 9개(목록의 모든 블록이 미완성일 때 감춰짐·표본이 목록을 덮음·고정 폭 예외 movie·weather·약 칩 `extractDrugChips` 끝 쉼표·칩 없음 — DEV_261218 §5). 골든은 의도된 동작 변경일 때만 바꾼다(`GOLDEN_PRINT=1` 로 다시 뽑기, 12-17 1단계: 미완성 `paper` 감춤) (PLAN_CHATMESSAGE_REFACTOR_261217) |
| `test-chat-markdown.mts` | **채팅 답 마크다운 물결표** — 렌더러와 같은 `CHAT_REMARK_PLUGINS` 로 파싱: 코드 표기·코드 블록 안 `~` 원문 유지(`0.01&#126;0.99` 노출 회귀), 한 문단 범위 여러 개에 취소선 없음(`singleTilde: false`), `~~ ~~` 취소선 유지, ChatMessage 에 엔티티 치환 재도입 금지 (DEV_261217 §5) · 말풍선 틀에 `wordBreak: 'break-all'` 이 되살아나지 않는지(카드 영어 단어 갈림, DEV_261219 §6) · 붙은 인용 번호 묶기(12-24) |
| `test-ddg-parse.mts` | 웹 검색 HTML 파싱 — 실제 응답 조각을 픽스처로 고정 |
| `test-thinking-config.mts` | Gemini 모델별 thinking level/budget 하한과 강등 규칙 |
| `test-openai-url-fetch.mts` | OpenAI URL 폴백 모듈 + 기본 OFF 기능 플래그 + ScrapingBee 선행 배선 + **논문 카드 종합단계 웹검색**(명시 검색 요청일 때만·논문 intent 만·과거참조 제외, 그리고 실제로 `web_search` 툴이 실리는지 배선까지) |
| `test-chat-models.mts` | 모델 레지스트리·Responses 멀티턴·strict function calling·카드 fast-pass/약품 합성·Gemini `googleSearch`/OpenAI `web_search` 매핑·실제 `url_citation` 번호화·quota/UI 오류 정책 |
| `test-drug-fallback.mts` | 약품 제품명/성분명 분기·Search 모델 = 역할 모델(3.5 Flash-Lite)·첫 시도 유료 키·키 회전·내부 MFDS/쿼터 fallback 비노출 |
| `test-chart-axis.mts` | 차트 x축 판정 — 숫자 x·불규칙 숫자 범주는 numeric(간격 보존), 등간격·문자열·막대는 category, 깔끔한 눈금 간격·양끝 배수, 연.월 범주(`2025.11`·전부 `YY.MM`)는 category. 픽셀 간격은 `manual/check-chart-axis-pixels.py` |
| `test-tracing.mts` | LangSmith 추적 정리 — 가짜 전송으로 실제 멀티파트 본문을 받아 질문·이메일·URL·스트리밍 토큰·오류 메시지 없음, 입출력 `{}`·오류 이름만·토큰 수만 `usage_metadata`, `CHAT_TRACING`·키 없으면 꺼짐. SDK 호출 span(노드 자식·모델·검색·토큰·출처 수, 꺼짐이면 원본 그대로), 원문 모드(배포는 허용 스위치까지·Production 불가·base64 길이만·식별자 `[id]`·문장 안 이메일·전화·키 가림·공유 참조는 순환 아님·별도 프로젝트·검색 칩·헤더·서명 제거·리다이렉트 `[redirect]`), Gemini 캐시 토큰 `cache_read`, 배포 원문은 dev 브랜치만, 민감 의도·첨부 턴은 루트 종료까지 보류 후 숨김, 대화 내역은 마지막 사용자 메시지부터·Storage URL 가림, OpenAI 응답 `instructions`·`tools` 되돌림 제거·캐시 토큰, 시스템 지시 속 앞 턴 출처 제목 개수만, LangChain 메시지 정규화·URL 쿼리 제거·사용자 없는 대화 배열 fail-closed, LangSmith 429(한도 초과) 때 응답 정상·재시도 없이 전송 정리·일시 중지 중 전송 0, 무응답 서버는 요청 상한에서 실제 중단·재시도 없음·정지 해제 뒤 전송 재개. T2 루트 메타데이터 — 턴 값 전엔 루트 끝 보류·동시 2턴 값 안 섞임·자식 바로 전송·부모 관계 유지·원문 없음·오류 턴 `releaseTurn`·다른 요청 대기 trace 안 건드림·대기 상한 뒤 메타데이터 없이 전송 |
| `test-source-kind.mts` | 출처 성격 분류 — 점 경계 접미사·공식/2차 목록, 흉내 도메인·호스트명 아닌 제목은 기타, 개수 집계 |
| `test-source-page-meta.mts` | Gemini 출처의 실제 주소·제목 — 제목 고르기(og·엔티티·euc-kr·차단 화면 제외), 같은 주소 한 번·동시 6개·시간 상한, `uri` 유지, 실패해도 조용히, 앱은 `done` 에서 끝나고 제목은 뒤늦게(옛 탭 호환) (DEV_261224 §16) |
| `test-cut-off.mts` | 중간에 끊긴 답 — GPT·Gemini 종료 표시, `[turn]`, 저장(`end_state` 열이 없어도 답은 저장), 화면 배선 (DEV_261224 §20) · 멈춘 답 뒤 "이어서" 규칙이 그 턴에만 붙는가 (DEV_261226 §31) |
| `test-chat-title.mts` | 대화 제목 — 보내는 양 제한, 모델마다 한 번, 유료 키 하나, 하루 한도를 넘으면 질문 앞부분 (DEV_261224 §23 · DEV_261225 §21) |
| `test-copy-text.mts` | 답 복사 글 — 카드 JSON·경유 주소 제거, 번호별 출처 목록, 코드·수식·일반 링크 유지, 카드뿐인 답은 글로, 범위 번호의 논문도 목록에 (DEV_261224 §17 · DEV_261226 §4) |
| `test-source-meta.mts` | 출처 미리보기 메타 — 유효 출처 필터의 번호·순서 보존/원본 불변/빈 입력/DB null 호환, `http(s)` 전용 URL 검증, Gemini 리다이렉트 도메인 보정, 제목·도메인 중복 숨김, 발췌문 HTML/공백/길이 정제 |
| `test-research-routing.mts` | 연구 질문 목적 분류·파생 — `parseResearchGoal` 폴백, `identify→general+needs_search` 단일 매핑, `paper_source` 3분기, `resolveIntentFrom` 정상 파생 vs 가드 구분 |
| `test-security-downloads.mts` | 응답 본문 상한·스트림 취소·본문 지연 중 abort·로그의 URL 인증정보 제외 |
| `test-chart-format.mts` | 차트 숫자 표시 — y축 만·억(영어 k·M·B) 축약, 툴팁 원본 수치+단위, 이미 축약된 단위(`만 명`) 재축약 안 함, 점 적은 numeric 선만 관측점 마커, `null` 보존 |
| `test-gemini-citations.mts` | Gemini 인용 — 히스토리에 마커 되먹임 금지(근본 원인)·본문 생 redirect URL 비노출·한글 바이트 오프셋 삽입·스트리밍 청크 경계 |
| `test-turn-log.mts` | 요청당 `[turn]` 로그 — 블록 n/ok 판정·열거값 밖 → other·이메일·URL·가짜 `[turn]` 줄 미포함·오류는 코드만·키 집합 고정·`turnMeta` 가 클라이언트 SSE 로 안 나감·`turnFields` = `[turn]` 줄(LangSmith 루트 메타데이터와 같은 값)·`retries`·`retryReasons`(중복 없음·밖은 other·상한 20)·`turnRetry` 비노출 |
| `test-process-guard.mts` | 떠돌이 rejection — 실제 `ChatGoogleGenerativeAI` 에 깨진 스트림(가짜 fetch) 동시 3개: 오류는 각 호출 catch 로·버려진 SDK `response` Promise 떠돌이 0건·리스너 프로세스당 1개·로그 요약에 오류 문구 없음 |
| `test-chat-message-save.mts` | 턴 메시지 저장 — user → assistant 순서·앞 저장 실패해도 뒤 진행·로그는 `event·role·traceId·code` 뿐(DB 문구·입력값 없음)·코드 정규화·DB reject 떠돌이 0건·종료 뒤 `settle` 상한·동시 턴 격리 |
| `test-sidebar-width.mts` | 사이드바 폭 — 범위(220~440) 안 정수·저장값이 숫자가 아니면 기본값·범위 밖은 범위 안으로 |
| `test-retry-reasons.mts` | 재시도·폴백 **실패 주입**(가짜 fetch) — 라우터 429·503·멈춤·무효 키: 키 바꿔 1회 → 규칙 분류, 제한 시간에 끊김, 사유 열거값만 · LangChain 503·429·타임아웃·끊김·INTERNAL 사유 · 400 은 재시도 없음 · OpenAI 429·5xx·끊김 재시도(최대 2회)와 끝내 실패 시 로그 코드·화면 분류, 할당량·400·401·타임아웃은 재시도 없음 · 떠돌이 rejection 0건 · 논문 종합 = 고른 모델, 실패하면 역할 모델(12-24) |
| `test-brand-assets.mts` | manifest 아이콘 파일·크기, 공유 이미지 1200×630·용량, 기준 주소 `axvi.app`, 대화 주소 noindex(12-24) |
| `test-trend-research.mts` | 최신 연구 동향 턴 — 카드 논문과 같은 웹 출처는 카드 번호로 합침(다른 논문·논문 사이트가 아닌 곳은 그대로), 어느 턴에 붙는가, 기간은 코드가 넣고 최신성 단어 제거, 논문·웹 번호 겹침 없음(Gemini 스트림·GPT), 웹 확인 실패 문안, 안 쓴 출처 제거, 본문 논문 번호 → 칩 링크(코드·수식·없는 번호 제외), GPT 동향도 정정된 논문의 초록 제외, GPT 웹 확인 목록의 번호 매기기·만료 링크 제외·미리보기 링크, 범위 번호 `[2–4]` 펼치기·통계 구간 제외, 웹 확인 시작 날짜, 카드 뒤 임상시험(제목 조건·기존 논문 유지·검색 실패)·논문 번호 목록(12-24~26) |
| `test-openalex.mts` | arXiv 논문의 OpenAlex 조회 — 번호·처음 올린 연월·게재 판정·초록 복원, 검색어 변환, OpenAlex 실패·0건이면 arXiv 로 내려가는 갈래(fetch 바꿔 끼움, 네트워크 없음) |
| `test-paper-card.mts` | 논문 카드 — 근거 등급 판정(추정 금지)·초록 결론 추출과 꼬리 보일러플레이트 제거·철회 판정(정반대 값 구분)·검색어 붕괴 방어·인용할 수 없는 논문의 분리·**멀티턴 후속 판정**(재조회 vs 카드 대화)·**카드 범위 밖 인용 마커 제거**(스트림 배선 포함)·프롬프트 계약·배선. **소스를 정규식으로** 본다 · 제목 검색(PubMed 단어별 `[ti]`·arXiv `ti:` 구절→단어 AND)·주제 결과 안전망·arXiv `titles` 두 경로·정책 `[SPECIFIC PAPERS]`(DEV_261219 §5·§7, 실측 `manual/probe-arxiv-titles.mts`) |
| `test-stream-dispatch.mts` | **SSE 이벤트 루프** — 가짜 이벤트를 넣고 나온 프레임을 본다. 카드 8종이 각자 나가는가, **else-if 체인에서 앞 분기가 뒤를 삼키지 않는가**, law_qa 억제, sports 게이트, generator 밖 토큰 차단, 청크 경계 인용, 출처 중복 제거. 모델도 네트워크도 없다 | §9 는 **빈 카드 선전송 금지** — 카드를 먼저 보내면 `fullAiResponse` 가 채워져 생성기의 산문이 통째로 폐기된다(§6.30). §10 은 **오늘 날짜 사후 검증**([today-guard.ts](../server/agent/today-guard.ts), DEV_260928 §14) — 오검출 방어 6건이 핵심이다(정상 답변에 정정이 달라붙으면 안 된다). 🔴 날짜를 리터럴로 쓰지 않고 오늘에서 **상대**로 만든다 — 고정 날짜는 그날 하루만 맞고 이후엔 조용히 초록으로 남는다
| `test-stop-response.mts` | **응답 중지(■)** — 턴 중지 신호(`server/turn-abort.ts`)가 감싼 요청 안에서만 호출 신호에 합쳐지는가, 중지 뒤 OpenAI 요청이 바로 끊기고 **다시 보내지 않는가**(끊긴 연결이 `fetch failed` 모양이어도 — 가드를 빼면 요청 4회로 실패), 서버·화면 배선(route·generator·langchain·요청 함수·훅·입력창·말풍선). 가짜 fetch, 네트워크 없음 | 실측은 `manual/probe-stop-response.mts`(회원 키, < $0.01) · PLAN_STOP_RESPONSE_261218 |
| `test-theaters.mts` | **상영관 지역 매칭** — `"성남"` 이 CGV **울산성남**(울산 남구)을 물어온 게 계기다. 다른 도시 지점 배제 4건, 같은 도시 안 비접두 매칭 유지(동수원·북포항), 별칭, 시·도 단위 질의 차단, 메가박스 상영관 이름(관 번호 먼저·특수문자), 다크 글자 대비. 데이터는 `data/theater-branches.json` 이라 네트워크 없다 |
| `test-tts-split.mts` | **TTS 분할** — 조각 ≤ 500자·첫 조각 짧게·문장 중간 절단 금지·내용 보존. 🔴 상한이 깨지면 공급자가 **오류 없이 중간을 건너뛴다**(PLAN_TTS §4-2) |
| `test-tts-retry.mts` | **TTS 조각 재시도** — 첫 바이트 전에만·상한 3회·영구 4xx 제외·사용자 취소 시 중단·**걸린 시도는 첫 바이트 타임아웃으로 끊고 넘어간다**(로컬 61초 500 재현)·abort 를 무시하는 SDK 탈출. 가짜 생성기, 네트워크 없음 |
| `test-tts-speakable.mts` | **TTS 전처리** — 카드 JSON·코드 펜스(닫히지 않은 것 포함)·URL·인용 번호·수식 제거, 표·글머리표 정리. 🔴 카드 JSON 이 새면 **철자로 읽고** 기호 조각은 오디오가 안 온다(DEV_261003 §3) |
| `test-prompt-assembly.mts` | **프롬프트 조립 골든** — 최종 인스트럭션의 길이·해시를 의도 5종 × base 4개 언어로 고정한다. 계층 재배치가 "구조만 바꿨다"를 증명할 자다([PLAN_PROMPT_LAYERING](../docs/plans/models/PLAN_PROMPT_LAYERING_260923.md)). 🔴 2026-09-24 이전엔 **만들 수 없었다** — 조립 결과가 generator 클로저 지역 변수라 오프라인 관측이 불가능했다(§7-6). 턴 조건(카드·재구성·날씨 후속)이 실제로 얹히는지도 함께 본다. 시각은 고정값이라 해시가 흔들리지 않는다. **턴 빌더 6종의 문구도 직접 검사**한다(인라인 리터럴이던 시절엔 소스 grep 밖에 없었다) |
| `render-paper-card.mts` | 논문 카드 — **실제로 렌더한 HTML** 을 본다. 철회/초록없음 칸이 정말 그려지는가, 두 칸이 섞이지 않는가, 4개 언어 문구, 빈손 분기, 옛 카드 하위호환, §R8 요청한 논문·관련 논문·못 찾은 제목(일반 검색엔 표시 없음, 조회 실패엔 상자 없음, 답 본문 → 파트 → 화면까지 필드 유지 — DEV_261219 §3). 위 하니스와 겹치지 않는다(정규식은 "코드가 파일에 있다" 까지만 말한다) · arXiv 카드 칩·못 찾음 문구 출처별(DEV_261219 §7) |
| `test-model-labels.mts` | 모델 선택 UI 문자열 — **리팩터링 전 골든** 대조(섹션 3 + 모델 6 × 4개 언어 × 라벨/설명), 컴포넌트로 문자열이 되돌아오지 않는 구조 보장, 빈 값·언어 폴백, 렌더 지점 배선 |
| `test-doc-links.mts` | **문서 링크·앵커·행번호** — `docs/**` 의 상대링크를 전수 검사한다. 파일 부재와 `.md` 앵커 부재는 실패, 코드 `#L` 행번호는 **`docs/logs/` 안에서만 경고**(날짜 로그는 그날의 기록이라 코드가 움직였다고 고치지 않는다). 코드블록·인라인 코드는 제외한다 — 안 거르면 인용 마커 예시 `[1](A)` 가 대량 오탐이다. 계기: [DEV_260913](../docs/logs/2026/09/DEV_260913.md) |
| `test-doc-index.mts` | **문서 인덱스 등록** — 날짜 로그가 월 `README`·`DEV_HISTORY` 에, 계획서가 `PLAN_INDEX` 에, `REF_*` 가 `guide/README` 에, `.sql` 이 `guide/db/README` 에, 하니스가 이 파일에 올라 있는지. 링크 검사기는 *있는 링크가 깨졌나* 를 보고 이쪽은 *있어야 할 링크가 없나* 를 본다(10-31 누락 6건) |
| `test-key-tier.mts` | **Gemini 키 등급** — 회원 유료 키 우선·실패 시 무료 로테이션·게스트는 무료만(PLAN_GEMINI_PAID_FIRST) |
| `test-math-normalize.mts` | **수식 후처리** — 여러 줄 `$$` 를 붙여 쓴 열두 모양 → 빨간 원문 0(DEV_261229), 실제 렌더 체인(remark-math → rehype-katex)으로 줄 첫머리 `$$식$$ 문장` 삼킴 재현·보정, 펜스 블록+목록 등 정상 입력은 바이트 동일(DEV_261009 §2-2). LaTeX 명령이 든 단일 `$…$` 를 인라인 수식으로 올리고 통화·코드는 그대로, 화학식은 정체(DEV_261122 §9). 표 안 `$$…$$` 의 `|`(절대값·조건부 확률)가 표 칸으로 쪼개지던 것 보정 — gfm 체인으로 칸 수 확인(PLAN_MATHPLOT_261213 §1) |
| `test-mathplot.mts` | **수학 그래프(json:mathplot)** — 수식 파서 값(여러 표기 `^` `**` `2x` `|x|` `π` `sin x` `x^(1/3)`)·거부(실행·접근 시도·모르는 이름·길이·깊이·노드 상한, eval·new Function 없음)·블록 정리(못 읽는 식만 표시·매개변수 거름·범위 보정)·곡선 끊기(tan·1/x·floor, 가파른 연속은 잇기)·자동 y 범위·눈금·확대·이동(배율·한도·커서 자리·＋/− 기준점·눈금 글자)·구간 넓이(정적분·정규분포 확률 참값, 발산은 값 없음, 이상한 `area` 는 칠만 뺌), 배선(라우터 math·프롬프트 조각·채팅 블록·검색 끔)(PLAN_MATHPLOT_261213) · 특징점·점근선(근·극값·교점, 매개변수 조합 240개를 공식과 대조) |
| `test-google-id.mts` | **Google 로그인(ID 토큰)** — Google 에 해시 nonce 만, 돌아올 주소는 우리 주소, 🔴 `state` 다르면 거절·토큰은 주소에서 지움·저장값 한 번만, 취소와 실패 구분, 카카오 토큰은 안 건드림, 버튼은 iframe 없이 우리가 그림, 계정 연결·익명 로그인 없음 |
| `test-stream-preview.mts` | **GPT 스트리밍 미리보기 출처 링크 숨김** — `([도메인](url))`·도메인 라벨 링크 제거, 덜 온 링크 보류, 조각마다 이어 붙이기만(단조), 조각 미리보기는 `streamText` 를 보낸 앱에만(옛 탭 호환) (DEV_261223 §4) |
| `test-session-read-retry.mts` | **대화 목록·대화 열기 재시도** — 연결 실패·5xx 는 한 번 다시, 4xx·🔴 쓰기 요청은 다시 하지 않음 (DEV_261225 §16) |
| `test-model-usage.mts` | **모델 사용량 집계** — 공급자 3종 토큰(🔴 Gemini 생각 포함)·검색 횟수, 실제 SDK 에 가짜 응답(429·스트림·중지, 🔴 음성을 멈춘 직후 저장, 토큰이 온 뒤 끊긴 스트림), 동시 요청 안 섞임, 저장 실패는 로그만, 🔴 세지 않는 호출 자리 없음, SQL 칸·권한 (PLAN_MODEL_USAGE_261225) |
| `test-attachment-cleanup.mts` | **대화를 지우면 첨부도 삭제** — 실제 supabase-js 에 가짜 서버: 🔴 자기 폴더만(남의 폴더·약 사진·옛 경로·웹 링크 제외), 다른 대화가 쓰거나 확인 못 하면 남김, 칸이 없는 DB, 실패는 개수만 로그, 읽기 → 삭제 → 응답 뒤 순서, service_role 없음, 첨부 상한과 안내 문구가 저장소 한도와 같음 (DEV_261225 §22·§23) |
| `test-ui-language.mts` | **처음 쓸 화면 언어** — 고른 언어 → 브라우저 언어 순서 → 영어, 자동으로 정한 값은 저장하지 않음 (DEV_261225 §18) |
| `test-shared-rules.mts` | **함께 쓰는 판정** — 사용량 제한(429) 입력 표·화면 오류 분류, Google 경유 주소, 상영표 엔티티(잘못된 숫자에 예외 없음), 🔴 앱 코드에 사본이 다시 생기지 않는지 (PLAN_CODE_CLEANUP_261225) |
| `test-member-quota.mts` | **회원 하루 한도·회원 전용** — 🔴 대시보드용 뷰에 개인정보 없음, 고른 모델의 계열, 🔴 확인 못 하면 막음(RPC 실패·값 없음 → 503, admin 만 통과), 차감된 서버 오류 턴만 되돌림(service_role), 게스트 401·한도 429, 보조 라우트 503(제목만 예외 — 한도 초과일 때만 막음), 로그인 뒤 `/c/<uuid>` 만 복귀(🔴 토큰 해시 보존, 그냥 홈이면 옛 주소 잊기), 공개 저장소에 한도 숫자 없음 (PLAN_MEMBERS_ONLY_261222) |
| `test-openai-pdf.mts` | **GPT PDF 직접** — PDF part → Responses `input_file`(업로드·링크 `file_url`, 인라인 `file_data`, image_url 분기보다 먼저), 핀은 영상·오디오만, 링크 다운로드 400 만 2.5 재시도, generator 배선 (DEV_261011) |
| `test-chat-route.mts` | **대화 주소 `/c/<uuid>`** — 경로 규칙(uuid·대문자·끝 `/`·잘린 값·`/c/abc`→bad), push/replace(같은 주소 안 쌓음·쿼리 유지·첫 메시지는 `/` 일 때만 차지), 배선(사용자 행동에서만 주소 갱신·인증 중 null 에서 안 건드림·딥링크는 첫 목록 뒤·popstate), 세션 API 400·404, `/c/[id]` noindex, 로그아웃·계정 전환은 `/` (PLAN_CHAT_URL_261221) |
| `test-edge-color.mts` | **배경 오브·가장자리 색** — 셸 `isolate`(없으면 오브가 셸 배경 뒤로 숨음)·다크 오브 투명도·`--edge-top/bottom`·`color-scheme`·`html` 위→아래 그라데이션·`body` 배경 없음·`theme-color` 배선(PLAN_EDGE_COLOR_ORB_261221) |
| `test-openai-stream.mts` | **GPT 답 스트리밍** — SSE 읽기(조각 경계·CRLF·완성/실패/조각 뒤 끊김은 나간 만큼), `onTextDelta` 있을 때만 `stream: true`·함수 도구는 followup 만, 조각 전 오류 재시도, 디스패치(미리보기 → 완성본이 다를 때만 `replaceText`, 중복 없음, 상태 표시 안 함), 배선(route 중지 저장·`firstTextMs`·클라이언트 바꿔 끼우기) (PLAN_STREAMING_ANSWER_261221) |
| `test-route-auth.mts` | **API 라우트 인증 소스 계약** — 공개 허용목록(`client-log`·`proxy-image`) 밖의 모든 라우트가 토큰을 실제로 검증하는지(`requireProfile` 또는 user-scoped DB/Storage), 인증이 본문 파싱·직행 분기보다 앞인지, proxy-image 가 약품 호스트 허용목록을 쓰는지(DEV_261017) |
| `test-drug-card-urls.mts` | **약 카드 URL 덮어쓰기** — 모델이 깨뜨린 `image_url`·`mfds_url`·`connectdi_url` 을 `[MFDS_DRUG_DATA]` 후보 값으로(후보 선택·못 고르면 원문·null 처리, DEV_261024 §7) |
| `test-drug-imprint.mts` | **MFDS 각인 정리** — `PRINT_BACK` 이 "마크" 일 때 `MARK_CODE_*_ANAL` 분석값으로 "마크(dHP)" 를 만들고 비전 호출을 생략하는지(마그네스정, 2026-10-18) |
| `test-drug-easy-info.mts` | **e약은요 용법 조회** — 태그 제거·숫자 보존, 이름 조회는 질의로 시작하는 품목만, 미수록·HTTP 오류·키 없음은 null, 실패 로그에 키 없음(네트워크 없음, PLAN_GEMINI_25_SHUTDOWN §10-5) |
| `test-openai-text-repair.mts` | **OpenAI 최종 텍스트 보정** — 사설 영역 인용 표지·`turn0search0` 잔재 제거, 울타리 없는 약 카드 JSON 을 `json:drug` 로 감싸기(다른 JSON·산문은 그대로, DEV_261018 §9) |
| `test-law-plan.mts` | **법령 조회 계획** — `law_qa` 기본 body, 조사 뗀 토큰 조문 매칭(DEV_261018 §11) |
| `test-ssrf.mts` | **SSRF 판정** — `new URL()` 정규화를 거친 hostname 으로 대괄호 IPv6·IPv4-mapped·NAT64·숫자 IP·메타데이터 주소 차단, 공인 주소 통과, 스킴·자격증명 거부, 로컬 서버로 내부 주소 리다이렉트 Location 거부(DEV_261010) |
| `test-pdf-sniff.mts` | **PDF 응답 판별** — Content-Type 없이 `Content-Disposition` 파일명·`%PDF-` 본문만으로 PDF 를 가려내는지(KDI `callDownload.do` 형), HTML·다른 첨부는 PDF 로 오인하지 않는지, 대체 스크래퍼가 돌려준 PDF 텍스트 판별(DEV_261014) |
| `test-physics-diagram.mts` | **물리 도해 계산·배치** — 경사면 힘 방향(내적)·샘플 수치·포물선, 충돌 운동량 보존·에너지 비증가, 자유물체도 알짜힘·평형, 경사면 672·포물선 600·충돌 324·자유물체도 288 장면 라벨 겹침, 충돌 재생 화면 속도 = 계산 속도, `parameters`/`forces` 형식 판정(PLAN_PHYSICS_SVG_261103) |
| `test-biosim.mts` | **생물 시각화 계산** — Hodgkin–Huxley 정점(+30~45 mV)·과분극·문턱 아래 무발화·TTX·긴 자극 연속 발화·gNa/Vm/gK 정점 순서·0/0 지점 유한, `json:biosim` 형식 판정(모르는 type 거부·범위 자르기·기본값)(PLAN_BIO_DIAGRAM_261129 §6) · 하디-바인베르크(p²·2pq·q²·q2 역산·χ² 알려진 값·erfc·100칸 격자 합)·자연선택(중립 불변·방향성 단조·열성이 우성보다 느림·초우성 p* 수렴·저우성 갈림·w̄ 비감소·적합도 비 불변·정규화)(PLAN_BIOSIM_POPGEN_261213) · 로트카–볼테라(보존량·한 주기 평균 = 평형·작은 진폭 주기·포식자 늦은 정점·극단값)(PLAN_BIOSIM_PREDPREY_270102) |
| `test-pdb-id.mts` | **생물 3D pdbId 형식** — 4자리·wwPDB 확장 ID만(대소문자·공백 정리), 경로·쿼리 섞인 값 거부, 렌더러가 검사한 ID만 RCSB 주소에 넣고 틀린 ID 는 로딩 없이 오류 문구(DEV_261211) |
| `test-place-map.mts` | **장소 카드 인라인 지도** — 동물병원 인허가 좌표(EPSG:5174 TM) → 위경도가 proj4 결과와 1e-5° 이내, 지도에 찍을 좌표 판정(0·한국 밖 제외), 영화관 좌표표 조회, 카드 4종이 `PlaceMap` 을 쓰고 키 없으면 지도를 안 그리며 SDK 는 화면에 들어올 때만(PLAN_INLINE_MAP_261213) |
| `test-tool-fields.mts` | **도구 명세 두 벌의 칸 대조** — Gemini(zod)와 GPT(`local-tool-registry.ts`)의 칸·필수 여부·고를 수 있는 값이 9개 도구에서 같은지, 새 도구가 빠지지 않았는지. 서버가 넣는 칸만 예외(12-30) |
| `test-hospital-hours.mts` | **병원 진료시간** — 요양기호를 DB 에서 먼저 찾고 없거나 오류일 때만 심평원 기본목록, 이름이 같은 다른 병원은 주소로 가름, 둘 이상 맞으면 고르지 않음(2027-01-02) |
| `test-hospital-phone.mts` | **병원 전화번호 정리** — 빠진 지역번호를 주소로 붙임(시도와 다른 시군구 포함), 대표번호·이어 적은 번호·번호가 아닌 값(2027-01-02) |
| `test-place-fallback.mts` | **병원·약국 공공 API 장애 대체** — 심평원 무응답이면 카카오 로컬 검색으로 같은 카드(`source: 'kakao'`, 구 밖 제외), 한 번 실패한 API 는 3분 건너뜀, 키 없으면 기존 실패 안내, 카카오 약국은 영업 여부 모름(후속 사실 블록이 "닫음" 으로 세지 않음), 카드 출처 표시(PLAN_PLACE_FALLBACK_261213) · 심평원이 멈추면 겹쳐 부르고 12초에 카카오(12-29) + 병원 DB 사본 조회 조건·카드 형식, 시군구 코드(12-29) + 기준 장소에서 가까운 순(반경 넓히기·간판 먼저·좌표 고르기·장소 칸 바로잡기, 12-29) + 약국 기준 장소·개편 전후 구 이름·자정 넘는 영업시간(`lib/pharmacy-hours.ts`, 12-29) |
| `test-security-cache.mts` | **이미지 프록시·URL 캐시·응답 헤더 보안** — 바이트 시그니처로 형식 판별(SVG·HTML 거부), 10MB 상한(길이 헤더·스트림), 프록시가 리다이렉트 최종 호스트 검사·상류 Content-Type 미사용·10초가 본문 읽기까지, 토큰·서명·계정 URL 은 공유 캐시 제외, 만료 행 정리, `/api/*` `private, no-store`, showtimes·parse-document 오류 응답에 내부 원문 없음(PLAN_SECURITY_CACHE_261204 §3·§5) |
| `test-polymer.mts` | **고분자 반복 단위 카드** — `*` 정확히 2개면 반복 단위(0·1·3개는 일반 분자), 괄호 위치(결합 55% 지점·수직·갈고리 안쪽)·n 자리, 렌더러가 PubChem 조회 안 함·괄호는 여백 자르기 전·저장 이미지에도·배지 4개 언어(PLAN_POLYMER_REPEAT_UNIT_261212) |
| `test-smiles-guard.mts` | **깨진 json:smiles 블록 걷어내기** — 닫히지 않은 루프 블록은 끝까지·상한(1,500자) 넘는 블록은 그 블록만 제거, 정상 긴 SMILES(반코마이신)·이름만 블록은 그대로, 최종 메시지·SDK 완성본 콜백 둘 다 배선(PLAN_SMILES_LOOP_GUARD_261212) |
| `test-weather-summary.mts` | **날씨 카드 한 줄 설명** — 카드 데이터로 만든 문장 형식, 한국어 연결형·조사, 4개 언어, 오류 카드 제외, 여러 도시에서 각 카드 아래에 짝지어 붙는지, 실제 SSE 루프에서 문장이 카드 뒤인지(DEV_261015 · 아래로 옮김 DEV_261125 §11-7) |
| `test-weather-freshness.mts` | **날씨 신선도** — 현재·예보 조회는 캐시하지 않고(좌표 변환만 캐시), 관측 시각이 3시간보다 오래됐거나 깨지면 카드로 내보내지 않는다(KMA 시간 초과 폴백 때 3일 전 OWM 캐시가 나간 사고, DEV_261125 §7) |
| `test-weather-kr-places.mts` | **국내 시·군 좌표표** — 국내 지명은 OWM 위치 변환 없이 표로 푼다. OWM 이 틀린 중기 지점 59곳(속초 못 찾음·구리 → 중국·경기 광주 → 광주광역시)이 제 도 안에, 동명·표기 변형·"시·군 + 구"·해외 제외 고정(PLAN_WEATHER_MID_FORECAST_261125 §2-2) |
| `test-weather-mid.mts` | **날씨 중기예보 합치기** — 단기예보의 일부 시간만 있는 날(11-29 자정 한 점 → `0°/0°`)을 버리고 기상청 중기(4~10일 뒤)로 잇는다. 구역 코드·발표 시각·파싱·문구·합치기·중기 실패 시 단기만(PLAN_WEATHER_MID_FORECAST_261125) |
| `test-weather-answer.mts` | **날씨 카드 뒤 짧은 답** — fast-pass(카드 + 한 줄)만 나간 턴에서만 역할 모델 답을 붙인다(산문이 이미 있거나 오류 카드면 안 붙임). 프롬프트 계약(날씨만 물으면 NONE·1–2문장·카드에 없는 정보는 없다고·요일 미리 계산), route 배선, KMA 시간 초과 5s·지연 로그, 역질문("찾아볼까요?") 다음 "응" → 라우터 `lookup` → 검색(직전 답 끝까지 보기), 날씨 + 미세먼지 복합 질문(카드 유지·카드 밖만 선택 모델 검색·날씨 수치는 카드만)(DEV_261125 §11·§12) |
| `test-image-multiturn.mts` | **이미지 멀티턴** — 히스토리 미디어 창(`mediaWindow`)을 지나 턴별로 모델이 이미지를 받는지·새 이미지 식별·창 밖 강등을 관측. 3턴째 강등은 **현재 동작 기록**(바꾸면 기대 갱신) (DEV_261010 §2-4). ④ LangChain(Gemini) 도구 경로가 https 이미지를 fileData 로 넘기는지 라이브러리 변환기로 (DEV_261208 §4) |
| `test-loading-status.mts` | **응답 대기 문구** — 상황별 판정(알약 `'정'` 오판·영상·arXiv·문서 형식 9종), 4개 언어 키 완비·문구 원칙("..."·괄호·소요시간·모델명 금지), 훅이 URL 처리 뒤 한 번 정하는지, shimmer reduced-motion (DEV_261010 §2-11) |
| `test-new-messages.mts` | **등장 모션 "새 메시지" 판정** — 기록을 열고 마운트·세션 전환·기록 로딩·한 번에 3개 이상 복원은 모션 없음, 새 대화 첫 질문(null → 세션 id)·같은 세션 새 턴은 모션, StrictMode 이중 호출 결과 동일 (PLAN_MOTION_UX_261005 §7-3) |
| `test-recency-hint.mts` | **최신 제품 질문 기준 시점 힌트** — 최신 제품·버전 표현(ko·en·es·fr)만 판정(옛 모델 지정·날씨·시각·직전 결과 참조는 제외), 사용자 시간대 연·월, Gemini `contents`·LangChain 메시지의 마지막 사용자 턴에만 붙이고 원본 불변, 두 공급자 경로 배선, 라인업 문구는 제품을 물을 때만·연구 턴은 연·월만 (PLAN_WEB_SEARCH_QUALITY_261122 §3 W2) |
| `test-status-event.mts` | **서버 진행 상태** — 라우터 → `lookup`(카드 후속 제외), 실제 검색 → `searching`(라우터 needsSearch 만으론 안 보냄), 중복·본문 후 금지. 실제 LangGraph `streamEvents` → 디스패처 → SSE 경로 (DEV_261010 §2-12) |
| `test-language-guard.mts` | **문자 체계 혼입 탐지** — 한 단어 안 한글+키릴·한자 등(`алхим술이`·`십数만`, DB 감사 실사례)은 잡고 그리스 기호·한영 조사·일본어·괄호 없는 한자 병기(`사士`)는 통과, 카드·코드·URL·LaTeX 보호, `[turn].mixedScript`·LangSmith 메타데이터 배선과 본문 미노출 (PLAN_OUTPUT_LANGUAGE_GUARD_261210) · **문장부호 뒤에 붙은 드문 문자 토막**(`높아집니다.ાજુ`, 12-17 GPT-5.6 luna — 마침표로 갈려 낱말 혼합으로 안 잡혔다)은 잡고 공백으로 떨어진 외국어 단어·붙은 라틴/한자는 제외 |
| `test-pubchem-badge.mts` | **화학 카드 PubChem 배지** — 이름으로 찾았을 때만 "PubChem 검증", SMILES 로 되찾은 것은 AI 생성(`[B]` 사례), 빈 SMILES 카드 거르기, 렌더러·ChatMessage 배선, smiles 조각의 결정·고체 금지 문구(가짜 fetch, CHEM-CRYSTAL-01 · DEV_261211) |
| `test-constellation-catalog.mts` | **별자리 별 좌표 보정** — 12-20 운영 오리온 답(Bellatrix·Alnilam·Saiph 뒤섞임)을 이름으로 표 값에(`data/bright-stars.json`, d3-celestial BSD-3), 한국어·두 표기 섞음·악센트·프랑스어 별칭, 표 밖 이름은 모델 값 그대로 (PLAN_SIM_IMPROVEMENT_261220 A6) |
| `test-crystal.mts` | **결정구조 계산** — 5유형 배위수·Z·최근접 거리(교과서 값), 그림 원자 수·결합 수·겹침 없음, PDB 칸 형식(CRYST1·HETATM·CONECT), 입력 검증(모르는 type·원소 기호 아님·격자 상수 표 우선·범위), 프롬프트 유형 목록 = 코드·chemistry 전용, ChatMessage 배선 (PLAN_CRYSTAL_VIZ_261211) |

## `server-only` 를 임포트하는 모듈 직접 돌리기

`server/**` 상당수가 `server-only` 를 끌어와 tsx 로 바로 안 돌아간다. 스텁으로 우회한다:

```bash
npx tsx --env-file=.env.local --tsconfig tests/tsconfig.probe.json <스크립트>
```

## OpenAI 채팅 모델 라이브 테스트

`gpt-5.4-mini`와 `gpt-5.6-luna`를 실제 Responses API로 한 번씩 호출한다.
API 비용이 발생하므로 일반 `npm test`에서는 실행하지 않는다.

```bash
npm run test:openai-live
```

`.env.local` 또는 `.env`에 서버 전용 `OPENAI_API_KEY_TIER1`이 필요하다.
테스트는 키 값을 로그에 출력하지 않는다.

2026-08-23 실측:

- GPT-5.4 mini 멀티턴: 성공, 약 1.41s
- GPT-5.6 Luna 멀티턴: 성공, 약 1.52s
- 자동 회귀 `test-chat-models.mts`: 66개 통과
- 라이브 `live-openai-chat-models.mts`: GPT-5.4 mini / GPT-5.6 luna / **GPT-6 luna** 각각 멀티턴 + strict function call 확인(실제 비용, 자동 테스트 제외)
- 라이브 `manual/openai-6-luna/compare-luna.mts`: **gpt-6-luna 를 gpt-5.6-luna 와 같은 입력으로 나란히** 돌려
  멀티턴·function·websearch·image 네 축의 결과 **종류**가 같은지 대조한다. capability 값을 모델 카드만 보고
  적었기 때문에 필요한 검증이다 — 카드는 공급자 문서지 우리 요청 경로(Responses + strict function + hosted search)의 측정이 아니다.
  `npx tsx tests/manual/openai-6-luna/compare-luna.mts` (OPENAI_API_KEY_TIER1 필요, 축 하나라도 갈리면 exit 1)
- 라이브 `manual/openai-6-luna/compare-tools.mts`: **로컬 도구 11종 계약**을 두 모델로 나란히 잰다 —
  도구를 부르는가 · 인자를 제대로 채우는가(`서울 강남구` → `sido=서울`) · fast-pass 는 그대로 통과시키고
  synthesize 는 데이터를 산문에 반영하는가. **도구 정의는 프로덕션에서 import 하고 `execute` 만 스텁**이다
  (정의를 복사하면 스키마가 바뀐 뒤에도 초록으로 남고, 진짜로 태우면 외부 API 11개의 그날 상태가 모델 비교에 섞인다).
  🔴 **셀당 3회 반복이 필수다.** 초판은 1회였고 `arxiv_search` 에서 6-luna 만 실패한 것처럼 보였는데,
  3회씩 돌리니 **5.6-luna 가 2/3 으로 더 자주 실패**했다 — 모델 차이가 아니라 그 케이스가 흔들리는 것이었다.
  원인은 픽스처였다: 가짜 arXiv ID 가 **미래 날짜**(2609=2026년 9월)라 모델이 결과를 통째로 버렸다.
  → **픽스처가 그럴듯하지 않으면 모델이 아니라 픽스처를 재게 된다.**
  `npx tsx --tsconfig tests/tsconfig.probe.json --env-file=.env.local tests/manual/openai-6-luna/compare-tools.mts [반복수]`
- 라이브 `manual/openai-6-luna/compare-quality.mts`: **정답률**을 잰다. 앞의 둘은 *계약*을 봤고
  (계약이 같다고 답이 같지는 않다) 이건 같은 질문·같은 프롬프트에서 **맞히는가**를 본다.
  🔴 픽스처와 채점기는 `gemini-3-8/tc-intents.mts` 를 **import** 한다 — 복사하면 한쪽을 고친 뒤
  조용히 어긋나고, 그러면 3.6·3.7·3.8 수치와 **나란히 놓을 수 없게 된다**(자가 달라진다).
  ⚠️ **천장에 부딪힐 수 있다.** 같은 14문항으로 Gemini 3종을 쟀을 때 252회가 전부 통과해 변별이 0이었다
  (DEV_260922). 전부 만점이면 "같다"가 아니라 **"이 문항으로는 못 가린다"** 로 읽고 난이도를 올린다.
  단일 `$` 누출은 합격·불합격이 아니라 **지표로만** 찍는다 — 3.8 측정에서 유일한 변별 축이었다.
  `npx tsx --tsconfig tests/tsconfig.probe.json --env-file=.env.local tests/manual/openai-6-luna/compare-quality.mts [라운드수]`
- 라이브 `manual/probe-named-paper.mts`: 제목으로 가리킨 논문 정리 — 초록 핵심 4개, 두 판을 한 연구로, 정정된 숫자, 내부 사정 노출(유료, DEV_261224 §24)
- 라이브 `manual/probe-source-wording.mts`: "출처와 함께" 질문에서 Gemini 가 출처를 글로 또 적는지, 지시문 한 줄 유무 비교(유료 12턴, DEV_261224 §21)
- 라이브 `manual/probe-continue-cut.mts`: 멈춘 답 뒤 "이어서" — 거절 없이 끊긴 자리부터 쓰는지, 표·새 질문은 평소대로인지(유료 6턴 ≈ $0.02, DEV_261226 §31)
- 자동 회귀 `test-drug-fallback.mts`: 15개 통과

자동 하니스는 `insufficient_quota` 외에도 `credit_balance_exhausted`, 조직/프로젝트 spend limit,
조직 usage limit을 영구 소진으로 분류하고, 일시적 429는 `rateLimit`으로 남는지 확인한다. 공급자
원문 오류 문자열이 SSE UI 경로에 직접 들어가지 않는 것도 함께 검사한다.

2026-08-18 에 **웹 검색이 전 검색에서 출처 URL 을 0건 반환하던 버그**를 이걸로 한 번에 잡았다
(DDG 가 속성 순서를 바꾸고 `uddg=` 리디렉션을 폐지 → 정규식 두 개가 동시에 죽어 있었다).
없었으면 로그 왕복으로 몇 바퀴 돌았을 것이다.

### 출처 UI 브라우저 회귀 (2026-12-16)

`python3 tests/manual/check-source-preview.py --url http://localhost:3100/dev/source-bar-preview --output-dir /tmp/source-preview-check`

Python Playwright와 Chromium 필요. 서버는 먼저 실행하고 다른 무거운 검사와 병행하지 않는다. 실제 ChatArea fixture로 393/640/767/768/1280px, 잠금·최종 칩 복원·전체 목록 전환·모의 스트리밍·스와이프/취소·PC 키보드/외부 닫기·가로 화면·4개 언어·다크·일반/감소 모션을 검증한다. 외부 HTTPS 요청은 차단하므로 CDN 폰트·파비콘의 시각 재현은 제외. 모델 호출 0, 결과 JSON과 스크린샷은 output-dir에 저장한다.
