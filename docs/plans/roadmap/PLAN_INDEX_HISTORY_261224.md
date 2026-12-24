# 옛 계획서 목록(2026-06 ~ 12-24)

> 보관용 — 지금 목록은 [PLAN_INDEX](../PLAN_INDEX.md). 날짜별 메모와 당시 상태가 그대로 있어 지금과 다를 수 있다.

- [논문 종합은 고른 모델이 쓴다](../search/PLAN_PAPER_SYNTH_MODEL_261224.md) · Helium 을 골라도 논문 답은 3.5 Flash-Lite 가 썼다 → 조회는 그대로, 종합만 고른 모델(실패하면 역할 모델). 같은 논문으로 비교: 번호 인용 3/10 → 10/10, 종합 +0.9 s(Helium). **1단계 `4434796`** · 2단계 최신 동향 턴(라우터 `trend` → 최근 24개월·웹 확인 동시·번호 겹침 해소): iPSC 카드 최근 논문 1/5 → 4/4. **구현 12-24**, TC TRD 대기.
- [홈 첫 진입 로그인 창](../auth/PLAN_LOGIN_ON_ENTRY_261224.md) · 회원 전용인데 로그인 창이 보낼 때만 떠 늦게 안다 → 홈 위에 탭마다 한 번(안 B, 전용 로그인 화면 C 는 안 함), 문구 「AXVI Agent 시작하기」. **구현 12-24**, TC ENTRY 대기.
- [Gemini Helium 도입](../models/PLAN_GEMINI_HELIUM_261223.md) · 12-18 출시, 1월 이후 Flash 와 같은 단가 + `minimal` 생각 단계 → Hydrogen(2.6배)과 달리 기본 모델 후보. 직접 API 12문항: 더 빠르고 정답 같거나 나음. 앱 경로 실측 12-23(일반 첫 글자 가장 빠름·최신성 4/4, 검색 +1.4 s) → **3.6 내리고 Helium + 3.8, 기본 모델 GPT-6 luna**(구현 12-23).
- [회원 전용 전환 — 게스트 제거 + 등급·모델별 하루 한도](../auth/PLAN_MEMBERS_ONLY_261222.md) · 게스트만 없애면 무료 가입이 무제한 유료 사용자가 된다 → 등급(admin·pro·free)·계열별 하루 한도와 **한 배포로**. 한도 값은 DB `plan_limits`(공개 저장소에 숫자 없음), 로그인 전 홈 화면·보내는 순간 로그인·쓰던 질문 보관, 서버 401, 배포 뒤 Anonymous 끄기. 12-16 안 A 를 이음. **구현 12-22**(확인 못 하면 막음 — fail-closed), 배포·TC 대기.
- [답을 흘려 보내기 — 첫 글자 지연](../models/PLAN_STREAMING_ANSWER_261221.md) · LangSmith 183턴: GPT·Gemini 일반 경로가 답을 다 만든 뒤 한 번에 보내 첫 글자까지 = 턴 전체(p50 4.7 s, 검색 17 s). 0 `firstTextMs` 측정 → 1 GPT 스트리밍 → 2 Gemini. **0·1 구현 12-21**(첫 조각 1.7~2.8 s), 2 대기.
- [배경 오브 켜기 · 브라우저 가장자리 색 잇기](../ui/PLAN_EDGE_COLOR_ORB_261221.md) · 오브가 셸 쌓임 맥락이 없어 iOS 크롬 외엔 안 보이던 것 → `isolation: isolate` + 다크 투명도 2/3, 위아래 띠는 `html` 위→아래 그라데이션·`color-scheme`·안드로이드 `theme-color`(안 B). 구현 12-21, TC EDGE 대기.
- [대화마다 주소 `/c/<uuid>`](../platform/PLAN_CHAT_URL_261221.md) · `history.pushState` 로 주소만(스트림 안 끊김), 사용자 행동에서만 갱신, 30개 밖 딥링크 단건 조회·못 찾으면 `/`, 계정 전환은 `/` 로, `noindex`. 08-02 PLAN_APP_ROUTING 을 이음. **구현 12-21**(DEV_261221 §1), TC CHU 대기 · §8 경쟁 상태 후속.
- [기존 시뮬레이터 개선](../viz/PLAN_SIM_IMPROVEMENT_261220.md) · 사용 현황 집계(경사면 1위·HH 45) → A 뷰어 높이·별자리 휠·화살표 포커스·공통 재생 훅 먼저, B 경사면 재생 → 충돌 재생·HH 비교·MathPlot 2 는 TC 뒤, C biosim 프롬프트 분할. A1~A6(뷰어 높이·별자리 휠·화살표 포커스·공통 재생 훅·자유물체도 초기화·별 좌표 보정) 구현·TC 대기.
- [arXiv 제목 검색](../search/PLAN_ARXIV_TITLES_261219.md) · PubMed 와 같게 `titles` → 요청한 논문·못 찾은 제목, 제목 판정 공통 모듈. 구현·실측(A 4/4) 완료.
- [응답 중지(■) 버튼](../models/PLAN_STOP_RESPONSE_261218.md) · 응답 중 전송 자리가 중지 버튼, 요청 단위 중지 신호를 모델 호출까지 이어 생성을 끊고 나간 본문만 저장. 구현 완료·커밋 대기.
- [개선 우선순위 종합(12-18)](PLAN_IMPROVEMENT_ORDER_261218.md) · 자체 정리 + 외부 검토 2건 대조 → 약 칩·파비콘 이니셜·하니스 타입 검사·논문 라벨·멀티턴 측정·전환 점검·게스트 제거·biosim 압축 순. TC 는 [PLAN_IMPROVEMENT_TC_261218](PLAN_IMPROVEMENT_TC_261218.md).

- [ChatMessage.tsx 리팩토링](../platform/PLAN_CHATMESSAGE_REFACTOR_261217.md) · 1,216줄, 블록 type 목록 4곳 복사(미완성 판정에 `paper` 누락) → 파트 나누기 골든 하니스 먼저, 블록 목록 한 곳·렌더 표·훅 분리. 착수 전.

- [멀티턴 근거 복원(Evidence Recall)](../search/PLAN_EVIDENCE_RECALL_261217.md) · 0단계 측정 완료(12-19): 문제 2.8% 는 전부 11-21 라우터 수정 전 대화 — 1단계·A/B 보류, 운영 표본으로 다시.

- [지역 통계 지도 미리보기](../viz/PLAN_GEO_VISUALIZATION_261216.md) · 시도 인구밀도 단계구분도와 막대 차트 비교, 기획 초안.

- [출처 미리보기 안정화](../search/PLAN_SOURCE_PREVIEW_261215.md) · 초기 UI `23f859c`, 인터랙션 `baf7142`, 이전 대화 복원 `5f6e762`. 배포 후 SRC 실기기 확인 대기.

- [게스트 모드 제거 · 회원 전용 전환](../auth/PLAN_REMOVE_GUEST_MODE_261216.md) · 안 A(익명 계정 제거 + 홈 화면 노출, 첫 전송/첨부 시 Google·카카오 로그인), 기획 확정 대기.
- [연구 질문 목적 분류·검색 경로](../search/PLAN_RESEARCH_SEARCH_261215.md) · `research_goal` + `identify→general` 단일 매핑·`intentFrom` 보정 구현, 라우터 A/B(44/48→47/48)·2모델 종단 실측(9/10) 완료.

- [dev 보안 안정화](../security/PLAN_SECURITY_HARDENING_261215.md) · 의존성·본문 제한·로그 정제·DNS 재바인딩 방어 완료. Next.js 16.5.2 적용 시 분리 verify 73/73, Vercel dev 빌드 확인 대기.

> 작성일: 2026-06-03 (갱신: 2026-12-16)
> 상태: Living index — active priorities, historical plans, and backlog references  
> Purpose: separate active work, completed historical plans, and backlog references.

---

## 지금 순서 (2026-08-02 · 부분 갱신 2026-08-23)

> **2026-12-15 첫 화면·사이드바 개편** — [PLAN_HOME_SIDEBAR_261215](../ui/PLAN_HOME_SIDEBAR_261215.md) · 계정 설정을 사이드바 하단으로 통합하는 개발용 미리보기.
> 🔴 **2026-11-22 gemini-2.5-flash 종료(12-01) 대응:** [PLAN_GEMINI_25_SHUTDOWN_261122](../models/PLAN_GEMINI_25_SHUTDOWN_261122.md) — 공식 공지: 12-01 부터 2.5 Flash 요청이 **3.5 Flash-Lite 로 자동 전환**(깨지는 API 변경 있음). 우리 코드의 2.5 Flash 역할 10곳(라우터·무료 키 검색 강등·약 검색·미디어 핀·LangChain 도구 경로 전부·법령 해석·알약 식별 등). 위험: ① 3.5 Flash-Lite 는 **무료 검색 불가** → 게스트 검색 ② 2.5 경로가 보내는 `thinkingBudget` 을 3.5 가 거부하면 전부 400(3.6 은 거부) ③ sampling 파라미터 무시·향후 400. T1 호환성 스모크(<$0.05)부터. Hydrogen 도입은 이 뒤로. **11-22: `thinkingBudget: 0` 400 확인, T3 라우터 후보 완료(3.5 FL 정리 제안) · Decisions 가이드 문구 재측정 → PLAN_DECISION_ROUTER §20 · 11-23 의도 v4 + gemini-decision-1 골든·새 검증 100%(§21, 하이브리드 후보 — 12-01 뒤) · g5 기준값 0.7 확인·인젝션 10/10(§21-2) · 2.5 종료 경로 전수·T1/T2 완료(§7·§8) · 11-24 역할·품질 비교 → 전부 3.5 FL·게스트도 유료 키(§8-1~§9) · 의학 운영 경로 재측정으로 medical_qa `medium` 정정, 일반 20문항 × 2회 동등(7.90/8.03) → 구성 확정(§8-4~§8-7) · 11-24 도구 의도 실측·400 방지·약 정보 근거화(e약은요·도구 안 허가사항 검색, §10) · 11-25 약 도구 지연 조정(§10-6).**
> **2026-12-13 생물 2단계 — 하디-바인베르크·자연선택:** [PLAN_BIOSIM_POPGEN_261213](../viz/PLAN_BIOSIM_POPGEN_261213.md) — 사용자 결정으로 심장 주기보다 먼저. `json:biosim` type `hardy-weinberg`(p·q2·관찰 수 χ²)·`selection`(상대 적합도 재귀, 초우성·저우성 평형), 결정론. 라우터 정의 보강 뒤 HW 의도 24/24·카드 21/24, 선택 8/8. 커밋 — 배포 뒤 TC
> **2026-12-13 생물 시뮬레이터 기관계 재생:** [PLAN_BIOSIM_ORGAN_261213](../viz/PLAN_BIOSIM_ORGAN_261213.md) — 외부 정리안(11개 기관계·공통 재생 엔진) 검토: `json:biosim` type 추가로, 계산 근거가 있는 것부터 하나씩 — 심장 주기(`cardiac-cycle`: 단계 시간·판막 상태표·CO=HR·SV) 먼저, 재생 루프는 포물선에서 공통 훅으로 떼어 냄. 3D 장기·외부 사진 제외. 결정 12-13: 생물 2단계 먼저, 그림은 직접 SVG
> **2026-12-13 수학 시각화:** [PLAN_MATHPLOT_261213](../viz/PLAN_MATHPLOT_261213.md) — P0 표 안 수식 `|` 보정 + 새 `math` 의도·`json:mathplot`(식·매개변수만, 계산·끊김·슬라이더는 클라이언트, eval 없는 파서). 4모델 실측(의도 32/32·카드 16/16), luna 검산 형식 지시 A/B. 커밋 — 배포 뒤 TC·Phase 2(확대·이동·교점) 남음 → [REF_Math](../../guide/REF_Math.md)
> **2026-12-13 병원·약국 장애 대체:** [PLAN_PLACE_FALLBACK_261213](../tools/PLAN_PLACE_FALLBACK_261213.md) — 심평원·약국 API 무응답이면 카카오 로컬 검색(HP8·PM9)으로 같은 카드·지도, 한 번 실패하면 3분 건너뜀(50초 대기는 첫 사람만). 웹 검색은 카드·좌표가 없어 기각. 실호출·화면 확인, 커밋
> **2026-12-13 장소 카드 인라인 지도:** [PLAN_INLINE_MAP_261213](../tools/PLAN_INLINE_MAP_261213.md) — 약국·병원(좌표 있음)·동물병원(인허가 TM 좌표 → 위경도)·영화관(지점 416곳 좌표표 새로) 카드 안에 카카오맵 번호 핀. 키 없으면 지도 없이 지금처럼, SDK 는 카드가 보일 때만, 키는 `/api/map-key`(서버 env). 영화관 좌표표 399/416, 고른 핀 색 뒤집기·누르면 이동. 커밋 — 배포 뒤 TC
> **2026-12-12 긴 SMILES 생성 루프 막기:** [PLAN_SMILES_LOOP_GUARD_261212](../viz/PLAN_SMILES_LOOP_GUARD_261212.md) — gpt-6-luna 가 펩타이드형 큰 약물 SMILES 를 쓰다 무한 반복(지금 프롬프트에서도 4/14), 비스트리밍이라 끝까지 생성·DB 에 1만 자 저장. A 큰 분자는 `smiles` 비우고 `name` 만(PubChem 구조) + B' 보내기·저장 전 깨진 블록 제거. 스트림 중 끊기는 OpenAI 스트리밍 전환 뒤.
> **2026-12-12 고분자 반복 단위 카드:** [PLAN_POLYMER_REPEAT_UNIT_261212](../viz/PLAN_POLYMER_REPEAT_UNIT_261212.md) — 셀룰로오스·폴리에틸렌을 단위체 조각 SMILES 로 그려 고분자 전체처럼 보임(PubChem 에 고분자 CID 없음), 금지 한 줄 A/B 는 실패(gemini-3.8 무시·gpt-5.6 반코마이신 회귀). 금지 대신 반복 단위 SMILES 양 끝 `*`(2개면 고분자) → 카드가 괄호 + n, PubChem 조회 없이 "반복 단위" 배지. 상태: **기획**(렌더러 → 미리보기 → 프롬프트 → 64턴 A/B).
> **2026-12-11 분자 카드 PubChem 영어 조회명:** [PLAN_PUBCHEM_ENGLISH_NAME_261211](../viz/PLAN_PUBCHEM_ENGLISH_NAME_261211.md) — GPT 가 한국어 답에서 `text` 를 한국어로 써 PubChem 이름 조회 실패("AI 생성")·콜레스테롤 틀린 구조 그대로. 블록에 `name`(영어 조회명) 필드, 표시는 `text` → 한국어 5질문 × 4모델: 검증 13/20 → 20/20, 화면 오답 2 → 0. 분자 그림 배율·칩 머리·여백 자르기도 같은 날.
> **2026-12-11 고유명사·지표·설정값 보존(음역 방지):** [PLAN_ENTITY_FIDELITY_261211](../models/PLAN_ENTITY_FIDELITY_261211.md) — URL 요약에서 Inkling→잉클링·Pi→파이·Terminal-Bench→터미널 벤치. 원인 `[LANGUAGE ENFORCEMENT]` 의 "Write every word in Korean"(10-09) → 일반 단어 혼입만 막고 이름·버전·지표·설정값은 원문 철자로 다시 씀. A/B 16턴: GPT 음역 2/4턴 → 0/4, 보존 2배, 혼입 0. 첨부 이미지 확대 보기(공용 `ImageLightbox`).
> **2026-12-11 생물·화학 카드 다크 모드 색:** [PLAN_DARK_VIZ_CARDS_261211](../viz/PLAN_DARK_VIZ_CARDS_261211.md) — 결정·분자·생물 3D 만 불투명 회색 `#1e1e1f`·검정 뷰어라 남색 앱 위에서 너무 어둡고 따로 놂 → 카드 `white/[0.07]`(차트·물리와 같은 계열), NGL 캔버스 투명 + 남색 원형 그라데이션 뷰어(`lib/viz-theme.ts`), 다크 보라 원자 밝게. 라이트 그대로.
> **2026-12-11 세로가 짧은 화면(노트북) 최적화(기획):** [PLAN_SHORT_VIEWPORT_261211](../ui/PLAN_SHORT_VIEWPORT_261211.md) — 그램(배율 200%, 세로 ~635)에서 결정 카드가 화면을 다 차지해 조작 버튼이 입력창에 가림. 기준을 폭이 아니라 화면 높이로: 3D·캔버스 카드 뷰어 `clamp(260px,45dvh,400px)`, 세로 760px 이하에서 입력창 한 줄·여백 축소(안내 문구는 그대로). 카드 미리보기에 노트북 1280×640 뷰포트로 전후 비교.
> **2026-12-11 카드 미리보기·스크린샷(§8 결정, 1단계 진행):** [PLAN_CARD_PREVIEW_SHOTS_261211](../viz/PLAN_CARD_PREVIEW_SHOTS_261211.md) — dev 전용 미리보기 다섯 번째 `app/dev/card-preview`: `ChatMessage` 에 json 블록 content 를 넣어 카드 폭(`hasFixedCard`)까지. 본문 없음/짧음/김 × 데스크톱·모바일 × 라이트·다크를 Python Playwright(이미 설치, 캐시 Chromium 1187 — 의존성·knip 예외 없음)로 찍고 폭·넘침·높이 자동 판정. 표본은 `lib/crystal/samples.ts`(test-crystal 입력 + 저장 블록). dev 서버 + Chromium 중엔 verify·probe 동시 금지.
> **2026-12-11 결정구조 시각화:** [PLAN_CRYSTAL_VIZ_261211](../viz/PLAN_CRYSTAL_VIZ_261211.md) — 새 블록 `json:crystal`. LLM 은 유형·원소만, 좌표·결합·배위수는 `lib/crystal` 계산, 그리기는 기존 NGL(PDB `CRYST1`·`CONECT`). 1단계 5유형(perovskite·rocksalt·cesium-chloride·fcc·bcc) 구현·4모델 실측. 2단계 후보: 팔면체 면·유형 추가·실제 왜곡 구조(COD).
> **2026-12-10 답의 문자 체계 혼입:** [PLAN_OUTPUT_LANGUAGE_GUARD_261210](../models/PLAN_OUTPUT_LANGUAGE_GUARD_261210.md) — GPT-5.6 luna `алхим술이` 계기. 저장 답 결함 2/1,239(0.16%). 1단계 = 모델 공통 순수 함수 탐지 + `[turn].mixedScript` 그림자 기록(완료, 4모델 64턴 혼입 0). LLM 교정·답 교체(SSE)는 빈도가 오를 때까지 보류.
> **2026-12-05 물리 도해 시간 진행(기획):** [PLAN_PHYSICS_SIM_261205](../viz/PLAN_PHYSICS_SIM_261205.md) — 물리 카드도 생물 시뮬레이터처럼. 새 블록 없이 `json:diagram` 유지, 포물선 재생·일시정지 POC 먼저(시간 슬라이더·순간 속력 이미 있음), 충돌·경사면은 시간별 위치 계산이 새로 필요해 뒤에, 자유물체도는 정적 유지. **12-06 1단계(포물선 재생) 구현·웹 확인**(PC 통과, 폰 세부 확인 남음).
> **2026-12-06 UI 그라디언트 팔레트(정리만):** [PLAN_UI_PALETTE_261206](../ui/PLAN_UI_PALETTE_261206.md) — 외부 검토한 10종 중 주 Aurora·보조 Opal 후보. 데이터 색(그래프 변수)과 장식 색 분리, 작은 면적·2~3색 토큰. 구현 안 함 — 착수하면 Thinking Orb 부터. **12-07 외부 리디자인 가이드 코드 대조·오브 색 비교 시안(§4·§5), 추천 A(세 곳 색 교체).**
> **2026-12-04 CDN·캐싱 보안 점검(외부 리뷰 확인):** [PLAN_SECURITY_CACHE_261204](../security/PLAN_SECURITY_CACHE_261204.md) — 사용자 첨부 공개 버킷은 맞지만 알려진·보류(AWS 이전 때). 새로 고칠 것: 이미지 프록시(크기·시간 상한 없음, 상류 Content-Type 그대로라 SVG 가능, 리다이렉트 최종 호스트 미검사) · `url_cache` 가 토큰 URL 본문도 14일 공유 · 응답 헤더 `private, no-store` 명시(등급은 P2 — Vercel CDN 은 s-maxage 없으면 저장 안 함). **12-13 A~C 구현**(하니스 test-security-cache).
> **2026-11-29 개체군·진화생물학 시각화(기획):** [PLAN_BIO_DIAGRAM_261129](../viz/PLAN_BIO_DIAGRAM_261129.md) — 외부 시안(피셔 성비 5카드) 검토: 개념 그림을 DB 에 쌓지 않고 물리 도해처럼 LLM 은 모델·파라미터만, 수치는 순수 함수, 그리기는 SVG 템플릿 8종(P0: 개체군 그리드·적응도 곡선·세대 변화). 아이콘은 CC0/PD 출처(PhyloPic·Bioicons) 34개를 버킷 `bio-icons` + 테이블 `bio_icons` 에 적재. 신경과학 래스터+PSTH(`neuro-raster`, P0~P1)·해부도 부위 강조(`anatomy-map`, P1) 템플릿 추가. 구현은 약 식별 다음.

> **2026-11-28 이미지 약 식별:** [PLAN_PILL_IDENTIFY_261128](../tools/PLAN_PILL_IDENTIFY_261128.md) — 실사진(위더스세픽스캡슐)으로 따라가 보니 각인 결정론 경로가 끊겨 LLM 웹 검색(8~10s·회차마다 다름)에 정확도가 걸려 있었다. 약학정보원 '시작'→'포함' 검색·병렬화·각인 토큰 분리로 정답 후보 2위, exact 면별 대조(G9)·두 DB 0건 웹 폴백(G8)·제형 필터(G11)·로고/사진 후보 표(G13). 다음: 면별 상태 스키마·카드 판정표(P1), 평가 세트(P2).

> **2026-11-25 날씨 + 미세먼지 복합 질문:** [PLAN_WEATHER_COMPOSITE_261125](../tools/PLAN_WEATHER_COMPOSITE_261125.md) — 함께 물으면 카드 없이 검색만 해 날씨 수치가 기상청과 어긋났다(최저 -4° → 4°). 카드는 유지하고 카드 밖 부분(미세먼지·자외선)만 **선택 모델**이 검색 — 그래프 대신 카드 뒤 단계(route)에서. 판단 답(검색 없음)은 역할 모델 유지. **구현(§7)** — 라우팅 21/22, 검색 답 기온 오류 0(GPT 3.3~4.4s · Gemini 낮은 thinking 4.5~5.2s).

> **2026-11-25 날씨 카드 5일 예보:** [PLAN_WEATHER_MID_FORECAST_261125](../tools/PLAN_WEATHER_MID_FORECAST_261125.md) — KMA 단기예보는 뒷날을 일부 시간만 줘 5번째 날이 `0°/0°`. 중기 육상·기온 API 는 기존 키로 정상(66~244ms) · 지점 좌표는 OWM 위치 변환 불가(실패 48·오배치 19) → 이름 매칭 + 시·도 대표 도시 표로 확정(활용신청 불필요). 해외는 OpenWeather 그대로. 선행으로 국내 지명 위치 오류(175곳 중 60곳 — 외국·다른 동네·못 찾음)를 시·군 좌표표로 고침(§2-2). **구현 완료(§6)** — 중기 2콜 병렬·일부 시간만 있는 날 제외.
>
> **2026-11-22 Gemini 4 Hydrogen 추가 · 3.6 내리기:** [PLAN_GEMINI_4_HYDROGEN_ADOPT_261122](../models/PLAN_GEMINI_4_HYDROGEN_ADOPT_261122.md) — 기획. Hydrogen 을 "깊이 생각하는" 선택지로 넣고, 같은 단가의 3.8 이 있어 3.6 은 숨김(서버 허용 목록엔 남김). 🔴 3.6 은 지금 **기본 모델**이고 무료티어 긴 입력(`fastLongInput`)을 직접 처리하는 유일한 3.x — 기본을 3.8 로 바꾸면 URL 턴이 2.5 로 강등된다(3.8 무료티어 실측 T1 먼저). 결정 D1~D7, 테스트 T0~T4(~$0.8).
>
> **2026-11-22 웹 검색 답변 품질:** [PLAN_WEB_SEARCH_QUALITY_261122](../search/PLAN_WEB_SEARCH_QUALITY_261122.md) — 검색이 켜진 **뒤**의 품질. W1 출처 표시: GPT 턴 imf.org 가 "기타 출처"(분류가 제목을 봄 — Gemini 는 제목=도메인이라 우연히 맞았다)·칩에 페이지 제목·제목 마크다운 원문 → 도메인 한 곳에서 구해 분류·라벨에 쓴다(유료 호출 0). W2 최신성: Gemini 배터리 차트가 출처 3개로도 2024 라인업 — **운영 경로 첫 재현**, PLAN_RECENCY `[RECENCY]` 규칙 이어받음. 원인은 Flash 가 기억 속 버전 번호로 검색어를 만드는 것 — "오늘 연·월로 현재 라인업부터" 규칙 팔(E1) Flash 0/6 → 10/10, Gemini 4 는 맞지만 55~110s. E3: 운영 프롬프트 안에선 규칙이 묻혀 효과 없음 → 기준 연·월을 사용자 메시지에 붙이는 V3 구현(갤럭시·맥북 개선, 아이폰 미해결). 다음: V5 라인업 사전 조회.
>
> **2026-11-20 최신 정보 질문 흔들림:** [PLAN_RECENCY_SEARCH_261120](../search/PLAN_RECENCY_SEARCH_261120.md) — "최신 모델" 질문이 가끔 옛 라인업으로 답함. 원인: 출처 게시일 비교 규칙 없음 · 검색어에 기억 속 버전 번호 · 정정 턴 재검색 안 됨. 독립 프로브 120회는 전부 정답(재현 안 됨) — `[RECENCY]` 규칙은 날짜 명시·검색어 연월만 올림. 11-20 정정 턴: 가드 예외 수정 + 한국어 짧은 정정을 라우터 LLM 이 검색 off(ko 15/24, 다른 언어 18/18), 11-21 라우터 needs_search 문구 운영 반영(ko 21/24, 골든 회귀 무변화). 다음: `[RECENCY]` 규칙 → 운영 경로 재현.
>
> **2026-11-15 UI 실측 도면:** [PLAN_UI_MEASURE_261115](../ui/PLAN_UI_MEASURE_261115.md) — 외부 검토안(dimensional-drawing) 대조. SourceBar 실측은 "도면"보다 **실측 하니스**로(출처 1~2개 칩에 `min-h` 없음 — 터치 목표 미달 가능성이 첫 질문). 사용자 응답용 AnatomyCard 는 11-03 판단대로 보류. 상태: 미리보기·실측 완료, 칩 34.5px → 44px 반영(항상 적용 A안).

> **2026-11-15 공개 준비:** [PLAN_PRODUCTION_READINESS_261115](../platform/PLAN_PRODUCTION_READINESS_261115.md) — 소규모 공개 기준으로 남은 일을 4단계로. **A 공개 전 필수 6**(운영 DB `trace_id` SQL · 운영 이관 점검 · 회원 호출 한도 · 비용 상한 · 개인정보 문구 · 재시도 편차/`Retry-After`) · B 공개 직후 5(알림 최소판 등) · C 일반 공개 4(턴 예산 등) · D 유료 수준 4(공유 차단기·공급자 전환 등). 상태: 계획.

> **2026-11-13 Gemini 4 Hydrogen:** [PLAN_GEMINI_4_HYDROGEN_261113](../models/PLAN_GEMINI_4_HYDROGEN_261113.md) — 모델 ID·접근·가격·thinking 확인(과금 없음). Hydrogen 은 지금 3.8 Flash 의 2배지만 3.8·3.6 이 2027-01-01 같은 값으로 오른다. 기본 thinking `high`. **11-15 0·1단계 실행(39회, 약 $0.09)** — 10문항 품질 동률(정답 7/7), Hydrogen 이 첫 글자 +0.7s·비용 약 5배(1월 뒤에도 2.6배: thinking 을 끌 수 없다) → 도입 보류, 2단계 미진행. thinking 끄기 조사: 스위치 없음, 지시문 방식은 40% 빈 응답(`MALFORMED_RESPONSE`) — 최저는 `low`.

> **2026-11-12 안정성:** [PLAN_STABILITY_261112](../platform/PLAN_STABILITY_261112.md) — 외부 검토안 P0~P3 를 코드와 대조해 순서를 다시 정함. ① 요청별 `unhandledRejection` 리스너 → 모듈 1개 ② user 저장 await 위치·저장 로그 ③ `[turn]` `routerMs`·`needsSearch` ④ 측정 뒤 라우터 제한 시간. 근거 재사용 규칙(P1-1)·구조 개선(P2·P3)은 보류. 상태: ①~④ 완료(④는 11-15, 5초 잠정 — 공개 뒤 조정).

> **2026-11-08 턴 ID:** [PLAN_TRACE_ID_261108](../platform/PLAN_TRACE_ID_261108.md) — Supabase(원문)·Vercel(`[turn]`)·LangSmith(실행)를 매 턴 새 무작위 `traceId` 하나로 잇는다. `session_id` 는 밖으로 안 낸다(원문까지의 길은 DB 안에서만). T1 루트 run ID·`[turn]` → T2 루트 메타데이터·커밋 → T3 `chat_messages.trace_id`. 상태: T1 완료(11-09 배포 검증) · T2 완료(11-09 배포 확인) · T3 완료(11-09) · T4·T5 보류.

> **2026-11-07 LangSmith:** [PLAN_LANGSMITH_TRACING_261107](../platform/PLAN_LANGSMITH_TRACING_261107.md) — 관측만 추가(그래프·SDK 직접 호출 유지). 켜기만 하면 상태·프롬프트 원문은 자동 전송되고 Gemini·OpenAI 직접 호출은 안 보인다 → L0 숨김 Client·오류 코드화·응답 뒤 `after()` 전송, L2 공통 래퍼 span, L3 `[turn]` 메타데이터 재사용. **L0·L2 완료(11-07)** — 스위치 `CHAT_TRACING`(`LANGSMITH_TRACING` 은 항상 false), SDK 직접 호출 9곳 span(모델·검색·토큰·출처 수), 원문 모드는 로컬(배포 dev 는 허용 스위치까지)·별도 프로젝트, 오버헤드 +5ms/턴. 11-08: 문장 안 민감정보 가림·모델 입력 기록·캐시 토큰.

> **2026-11-06 차트 출처:** [PLAN_CHART_SOURCE_261106](../viz/PLAN_CHART_SOURCE_261106.md) — 차트 숫자의 근거. 실측: grounding 은 본문에만 붙고 차트 블록은 0/6, 출처는 도메인으로 A/B/C 구분 가능, 환율은 회차마다 값이 다름. **실측 3차 완료**: 앱 경로(유료) 차트-본문 불일치 0/42 · 라우터는 통계 질문 전부 검색 on · 후보 프롬프트가 "최근"에 오래된 값 3/11 → 1/12 — 실제 위험은 검색 off 턴의 기억 차트·환율 시점 오류("최근 12개월"에 2024 값)·기준 혼재. **설계 확정** — P1-2A 프롬프트·출처 분류 → P1-2B `origin`·출처 칩 영역 안내·상대 날짜 검사 → P1-2C 실측/잠정/전망. 원칙: 출처 분류는 수치 검증이 아니다(표시는 하단 출처 칩, 차트 헤더 아님).

> **2026-11-05 차트 P1-1:** [PLAN_CHART_P1_261105](../viz/PLAN_CHART_P1_261105.md) — y축 만·억 축약(`1000.0k` 제거)·툴팁 원본+단위·`yAxis.unit`(원자료 단위, 축약과 분리)·점 적은 numeric 선 관측점 마커·명시 요청 시 값 2개 막대. **P1-1 구현**, P1-2 출처·스키마 검증.

> **2026-11-05 차트 x축:** [PLAN_CHART_AXIS_261105](../viz/PLAN_CHART_AXIS_261105.md) — 숫자 x 를 범주로 놓아 간격이 사라지던 결함(그려지지만 좌표가 틀림). 불규칙·`{x,y}` 숫자 x 는 numeric 축(간격 보존·깔끔한 눈금·`straight`·가로 스크롤 없음), 등간격·문자열·막대는 범주. 완료 기준은 픽셀 간격(헤드리스 9/9). **P0 완료(실화면 확인)**, P1 스키마·단위·출처, P2 함수 좌표 생성.

> **2026-11-05 요청당 구조화 로그:** [PLAN_TURN_LOG_261105](../platform/PLAN_TURN_LOG_261105.md) — 응답 200 과 기능 성공 구분(차트 블록 누락·JSON 깨짐·값 부족 숨김이 로그로는 성공). 요청당 `[turn]` JSON 한 줄(의도·판정 출처·검색·모델 강등·출처 수·블록 n/ok·결과). 허용 목록 필드·열거값 강제·사용자 내용/식별자 0·오류는 코드만·PII 주입 하니스. 기존 검색어 로그 2곳 정리 포함. 장기 로드맵 L0~L5(구간 시간·클라이언트 결과·테이블·경보·OTel — 착수 조건별), OTel·스팬은 보류. **L0 구현·운영 확인(11-05).**

> **2026-10-05 모션 UX · 추천 문구:** [PLAN_MOTION_UX_261005](../ui/PLAN_MOTION_UX_261005.md) — Codex 기획안을 코드와 대조. 🔴 `animate-in` 계열 49곳이 플러그인 미설치로 **무효** → 살리기가 0단계. 오브는 이미 있음. 단계형 Thinking 은 SSE 상태 이벤트가 선행. 추천 칩 재구성(약·Python 제외, 데스크톱 전용 유지). **추천 칩 구현(10-05)·Thinking Orb 구현(10-09)**, 0단계·나머지 1단계 미구현. 11-21 §7 재검토: 외부 UI·Motion 개선안 대조 — 1차 = 0단계(무효 animate 클래스 46개·10파일 정상화·토큰·reduced-motion) + Orb→아바타 crossfade + 하단 액션 fade-in(완료 신호 대신), 완료 체크·생성 중 문구는 기각.

> **2026-10-18 코드 위생(주석·데드코드):** [PLAN_CODE_HYGIENE_261018](../platform/PLAN_CODE_HYGIENE_261018.md) — 전수조사: 주석 한국어 81%·영어 18%, 혼합 파일 110개, 메모성 주석 1,251줄. 🔴 "Vercel 60s 캡" 틀린 주석 9곳(실제 300s). 데드 파일 2개(월드컵 도구 — 개인정보처리방침 문구도 잔재), 미사용 변수 30개. **10-18 적용**(데드코드·60s·한국어 통일·메모성 주석 318블록 → 정의성, 원문은 로그 보관·이모지 제거). knip·strict 타입·ESLint 를 verify 에 편입(10-18). 남은 것: 주석 규칙 명문화.

> **2026-10-19 라우터 판단 API 검토:** [PLAN_DECISION_ROUTER_261019](../models/PLAN_DECISION_ROUTER_261019.md) — 의도 분류를 OpenAI Decisions API(확률·확신도 반환)로 섞을 수 있는지 9개 세트 약 1,000회 측정. 하이브리드(확신도 0.7 미만만 현행)가 정확도 현행 이상·p50 약 1,030ms → 250ms, 인젝션도 Decisions 10/10(현행 8/10). 검색 판정은 Decisions 가 더 나빠 제외. **하이브리드 적용 보류.** 현행 라우터 1차 개선(§16, 미배포): 날씨·영화 규칙 구제가 LLM 판정을 덮어쓰던 것을 막아 단일 턴 95 → 103/107, 인젝션 5/5, 분야별 새 세트 96/102. Jev 는 API 접근 후. **10-20 재평가(§17):** 넣는다면 병렬(직렬은 검색 판정이 애매한 턴을 느리게 만든다), 비용 차이 월 1달러 미만, Gemini 사용자 메시지도 매 턴 OpenAI 로 가므로 처리방침 확인 → 운영 비율 측정 · shadow 후 판정. 11-18 §19: Gemini Decision 1(11-11 출시) 검토 — 보류 유지, 재개 시 1순위 후보(전송처가 Google 그대로·검색 판정 가능 여부가 관건).

> **2026-10-18 tests/ 로컬 전용 전환(대기):** [PLAN_TESTS_LOCAL_ONLY_261018](../platform/PLAN_TESTS_LOCAL_ONLY_261018.md) — 나중에 tests/ 를 레포에서 뺄 때의 체크리스트. package.json `test`·`verify` 하니스 단계, knip 진입점, tests 전용 devDependencies, 문서 링크 정리. 시점은 사용자 결정.

> **2026-10-10 미디어 첨부 라우팅:** [PLAN_MEDIA_ROUTING_261010](../models/PLAN_MEDIA_ROUTING_261010.md) — 재측정: 3.x 업로드 영상·PDF **429 0건**(08-08 결론 소멸), GPT 는 PDF 직접 처리 ✅(2~7s). 게스트 2.5·무료, 회원 3.x·유료(실패 2.5), GPT+PDF 직접, GPT+영상·오디오는 Gemini 분석 → GPT 정제. 미구현.

> **2026-10-10 자료 요약 템플릿 통합:** [PLAN_SOURCE_SUMMARY_261010](../search/PLAN_SOURCE_SUMMARY_261010.md) — 한 줄 요약은 **이 턴의 새 자료 + 요약 의도**일 때만(코드 판정), 같은 자료 후속 턴은 헤딩 없이 답(멀티턴 반복 제거). 템플릿 한 함수로 통합 — url·document·text·image·video·youtube. 전역 규칙 제거로 Gemini 일반 질문 요약도 구조적으로 해소. 미구현.

> **2026-10-09 UI 개선 후보:** [PLAN_UI_TRENDS_261009](../ui/PLAN_UI_TRENDS_261009.md) — 최신 AI 채팅 트렌드 중 가능성 높은 6개만. 우선순위: 모션 0단계 → 정지 버튼·스크롤 존중 → 단계형 상태(SSE, Orb 상태 활용) → 출처 정리 → 다시 생성. 미구현. (같은 날 Thinking Orb 는 MOTION_UX §3-1 로 구현)

> **2026-10-04 Gemini 유료 키 우선:** [PLAN_GEMINI_PAID_FIRST_261004](../models/PLAN_GEMINI_PAID_FIRST_261004.md) — 회원은 유료 키 먼저 → 실패 시 무료 로테이션, 게스트·무인증 라우트는 무료만. `GEMINI_PAID_FIRST` 스위치. 측정 완료(§6·§7) → **10-05 운영 배포·스위치 on**. 남은 것: 로그 `key: paid|free` 확인·재측정(§8).

> **2026-10-02 TTS 스트리밍:** [PLAN_TTS_STREAMING_261002](../models/PLAN_TTS_STREAMING_261002.md) — 공급자는 측정(TTFB)으로 결정,
> **2026-10-03 dev 구현**([DEV_261003](../../logs/2026/10/DEV_261003.md)) — 500자 분할 스트리밍, OpenAI 기본, `speech` 인증·게스트 차단·회원 일일 한도. 미배포(운영 DB SQL 선행).
> **2026-10-20 폴백 교체(§10):** OpenAI `gpt-4o-mini-tts`(2027-01-06 제거) → `gemini-3.8-flash-tts`. `gpt-realtime-2.1-mini` 는 날짜·뜻을 바꿔 읽어 탈락, 2.5·3.1 TTS 는 11-17 종료. 현재 1순위 Lite → 폴백 3.8 Flash.

> 🔴 **2026-09-28 다음 단계 순서:** [PLAN_NEXT_REVIEW_260928](PLAN_NEXT_REVIEW_260928.md) —
> `fetch-url` 사다리 예산(설계 판단, 호출 0) → `[ACTIVE_WEB_SEARCH]` 경로 불일치(측정 선행) →
> 9단계 Q2(팔을 공존 7조합에서 고른다) → `hasVideoPart` 개명. **P0 보안은 그 문서 범위 밖**이고
> 우선순위는 여전히 더 높다(성격이 달라 섞지 않았다 — 기준은 아래 하드닝 §6).
> 그 문서 §4 가 오늘 배운 방법론 6개를 모아 뒀다 — 측정에 들어가기 전에 읽는다.

> **2026-09-06 모델 도입:** [Gemini 3.8 계획](../models/PLAN_MODEL_3_8_MIGRATION_260906.md) — 검증 준비·제한된 비교 → 하드닝 1·2 후 선택 옵션 공개 → 기본 승격 별도 판단. 3.7 기본 승격을 선행하지 않는다. 기본은 현재 3.6이며 아래 과거 모델 전환 순서와 충돌하면 이 계획을 따른다.
>
> **2026-09-22 측정 완료 — 기본 모델 현행 유지:** 3.6·3.7·3.8을 두 축으로 342회 쟀다([DEV_260922](../../logs/2026/09/DEV_260922.md)).
> 비검색 생성 252회·검색 grounding 90회가 **전부 통과해 정답률이 무승부**다. 지연은 3.6이 가장 빨랐고,
> 이진 채점 밖의 변별은 단일 `$` 누출(3.6만 4/84) 하나뿐이다. **3.6을 내릴 근거도 3.8을 올릴 근거도 없다.**
> 🔴 [3.7 계획 §2](../models/PLAN_MODEL_3_7_MIGRATION_260817.md)가 기록한 **3.6의 grounding 결함(정답률 2/5·검색어 항상 1개)은 둘 다 재현되지 않았다**(30/30, 검색어 평균 1.43·1.47·1.41).
> 단 3.8이 검색 없이 3건을 맞혀 **문항이 세 모델 중 누구도 시험하지 못했으므로**, "3.6이 나아졌다"가 아니라 "이 문항으로는 못 가린다"로 읽는다.
> 다음은 **문항 난이도 상향 후 재측정**이다 — grounding 문항의 판정 기준은 *검색을 끄면 틀리는가*다. 3.8 등록·배포는 미실시.

> **2026-09-23 프롬프트 전수 검토:** [PLAN_PROMPT_LAYERING_260923](../models/PLAN_PROMPT_LAYERING_260923.md) — **9단계까지 실행, 진행 중**.
> 🔴 **A/B 3건이 모두 기각됐다** — 시각 블록 위치 `end`(Q1) · 재진술 `both`(§8, 순효과 p=1.000) ·
> 날짜 렌더 `iso24`(§13, n=14 p=0.678 **판정 불가**). 남은 §5-a 는 문구가 아니라 **구조**의 문제로
> 재정의됐고(DEV_260928 §13-4), 구조 후보 ① **출력 사후 검증**을 구현했다(§14, `today-guard.ts`).
> 📐 이 계획이 남긴 **방법론**이 결과보다 오래 간다: n=14 + **교대 배치**(드리프트가 효과로 둔갑하는 것을
> 막는다, 추가 비용 0) · **사전 등록**(주 지표를 *순효과*로 박아 "F1 줄었으니 성공" 을 막는다) ·
> **기각되면 실험 손잡이를 지운다**(`dateFormat` 제거 완료). 기각도 결과이며 §13 이 그 기록이다.
> 계층이 없는 게 아니라 **6층이 이미 있고 3층의 이름이 내용과 다르다.** 4개 언어 × 19개 의도를 실행해서 쟀다.
> 🔴 **계층화의 근거는 캐시가 아니다(실측으로 뒤집힘)** — 분 단위 시각이 base **앞에** prepend 되는 건 맞지만(`generator.ts:87`),
> 9/22 코퍼스의 `cachedContentTokenCount` 를 세니 **시각 블록 없이 prefix 를 완전 고정한 프로브에서도 히트 17/252(6.7%)** 였다
> (기본 모델 3.6 은 84회 중 0회). prefix 를 지켜도 6.7%이므로 근거는 **검사 가능성 + 조건부 주입 절감**으로 옮긴다.
> 🔴 **base 의 약 35%(7,393자)가 조건부인데 무조건 들어간다** — 영상·소스준수 블록이 *자기 적용 조건을 산문으로* 쓰고 있고,
> 그 조건은 이미 코드에 불리언(`isYoutubeRequest`·`hasVideoData`·`webContent`)으로 있다. 의도 축이 아니라 **입력 소스 축**(`SOURCE_SECTIONS` — URL 은 첨부가 아니지만 같은 축)이 필요하다.
> 그 외: 조립기가 **둘**(Gemini `generator.ts` / OpenAI `chat.ts`)이라 `assemble.ts` 는 양쪽을 다 통과해야 한다 ·
> 턴 규칙 인라인 2,865자가 회귀 검사 밖 · `INTENT_FOCUS_HINTS` 비대(`paper_search` 6,534자 vs `sports` 0자).
> 🔴 **2026-09-24 점검: 0단계가 실행 불가능이었다** — `finalInstruction` 이 generator 클로저의 지역 변수라
> 스냅샷을 뜰 수 없는데 이후 단계의 `before === after` 가 전부 거기 매달려 있었다(순환). 게다가 조립 도중
> **심평원 API 를 친다**(`generator.ts:151`) — 떼어내면 골든 테스트가 외부 API 에 의존한다.
> → **이음매 만들기(사실/규칙 분리)가 0단계**가 되고, 그 단계만은 바이트 동일로 증명할 수 없어 행위 수준으로 검증한다.
> 순서: 이음매 → Snapshot(**계층별 해시**) → 턴 규칙 추출 → contract test → 경계 정리 → 정책 구조화 → base 2분할 → 첨부 축 → **배치 A/B** → 장문 가독성.
> 1~3 은 내용·순서 불변(안전 구간), 4 이후는 측정 동반. 가독성 결함 5건은 **9/23 선반영**(§13).

아래 Active Priorities 표는 **영역별 목록**이고, 이건 **시간 순서**다. 둘이 어긋나면 이쪽이 최신이다.

> 📌 **2026-08-23 모델 공급자 축:** OpenAI 일반 Responses, 로컬 도구 8종 function calling,
> generator의 Gemini 키 선행 의존 제거까지 완료했다. 다음 모델 작업은 공급자별 initial router와
> dev UI 카드/합성 종단 검증이다. 상세는
> [PLAN_MULTI_PROVIDER_ROUTING_260823](../models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)을 따른다.

> 📌 **서버 경계의 최신 순서는 [PLAN_HARDENING §6](../security/PLAN_HARDENING_260822.md#6-작업-순서)** (2026-09-05).
> 실제 토큰 검증·기능별 호출 제한 → 게스트 저장 실패 시 생성 중단 → 공통 SSRF 판정·이미지 허용목록 →
> DNS/연결/리다이렉트 보호·남은 비용 라우트 정책 → 원자적 쿼터 순서다. 테스트·CI는 각 변경에 동반한다.
> 현재 무인증 라우트는 **6개**(2026-10-03 dev 에서 `speech` 인증 구현 — 배포 시 5개), model allowlist는 구현돼 있다. 기존 main 배포·컷오버 조건은 유지한다.
>
> 📌 **버그·레거시 축의 우선순위는 [PLAN_PRIORITY_260817](PLAN_PRIORITY_260817.md)** — 실패의 나쁜 정도로
> 줄 세운 것이다. 아래 표(인증 컷오버 축)와 별도로 읽되, ~~**Storage IDOR-3 는 컷오버 앞에 두기를 권한다**~~
> → **2026-08-17 이행됨**: Phase 1(인증 + `${uid}/` prefix + Storage RLS) 완료·dev 배포·실측(`da2fe65`·`d7d5c10`).
> Phase 2(비공개 버킷)는 컷오버 뒤로 미뤘다 — `attachment_url` 백필이 선행이라 별개 작업이다.
>
> ⚠️ **이 표는 인증 컷오버 축으로만 쓰여 있다.** 8/15~17 의 검색 판정 재설계·의약 라우팅·룰 폴백
> 정밀도·날씨 후속 작업은 여기 반영돼 있지 않다 — 그 축의 현재 상태는
> [DEV_260815_DEPLOY_CHECK](../../logs/2026/08/DEV_260815_DEPLOY_CHECK.md) 상단 표를 볼 것.
> 두 축을 한 표에 합칠지는 미정(합치면 컷오버 순서가 흐려진다).

| # | 할 일 | 배포 필요 | 근거 |
|---:|---|---|---|
| ~~0~~ | ~~프로덕션 사전 점검 SQL~~ | — | **✅ 2026-08-02 완료** — 🔴 두 항목(의존 뷰·`_legacy` 충돌) 모두 clear, `auth.users`=0. 실데이터 **이관 안 함**·**사전 안내 안 함** 확정 ([PROD_ROLLOUT §2-A-1](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md)) |
| **0-B** | 🔴 **main Vercel env 3개 교정 — 그 전까지 재배포 금지** | ❌ | [PROD_ROLLOUT §E-1·§E-2](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md). `.env.local`(stg) 값이 main 에 들어갔다. `NEXT_PUBLIC_*` 2개 프로덕션 값으로 교체 + `SUPABASE_SERVICE_ROLE_KEY` 삭제. **머지와 무관하게 현재 main 코드도 읽는 변수**라 지금 배포하면 파일 업로드가 깨진다. 🔴 **2026-08-17 정정 — `SUPABASE_SERVICE_ROLE_KEY` 는 삭제가 아니라 프로덕션 값으로 교체한다.** 이 행이 삭제를 지시한 본래 이유는 *"스테이징 값이 main 에 들어갔다"* 인데, 실제로는 **키가 계속 필요하다**: Phase 1 로 스토리지 라우트가 admin 을 떠나 남은 소비자는 `app/api/fetch-url/route.ts` 하나이고, 그 `url_cache` 는 **공유 캐시라 RLS 정책을 둘 수 없다**(anon INSERT 를 열면 임의 본문을 심어 모델에 주입하는 **간접 프롬프트 인젝션** 경로가 된다) → `service_role` 만 통과시킨다. `supabaseAdmin ?? supabase` 폴백이라 키를 지우면 **조용히 anon 으로 강등되고 에러도 안 난다.** ⚠️ 부수 발견: **dev DB 에는 `url_cache` 테이블이 아예 없었다**(인증 MVP 가 빈 프로젝트를 새로 세웠는데 `auth-mvp-schema.sql` 에 이 테이블이 없다) → 복원 `docs/guide/db/url-cache.sql`. ([PRIORITY §5-2](PLAN_PRIORITY_260817.md)) |
| 1 | **Google Console — 승인된 도메인에 `chat-gem.vercel.app` 추가 시도** | ❌ | [PROD_ROLLOUT §5-1](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md). 5분·무료로 B안의 성패가 갈린다. 거부되면 자체 도메인이 필요해 A(유료 Custom Domain)와 비용이 비슷해진다 — **로고·페이지 준비보다 먼저** |
| ~~2~~ | ~~`CONTACT_EMAIL` 실제 주소로 교체~~ | — | **✅ 완료** — `app/legal/LegalPage.tsx` 는 실제 주소를 쓴다. 이 행이 "지금 순서" 최상단에 남아 외부 리뷰가 **최우선 미해결**로 오독했다(2026-08-17) |
| 3 | dev 푸시·배포 후 **화면 확인 3종** | ✅ | 수식(§3-1)·극장 매칭(§3-3-1)이 `4a8141a` 로 배포됐으나 **아직 눈으로 안 봤다** + 신규 `/privacy`·`/terms` ([DEV_260801 §5](../../logs/2026/08/DEV_260801.md)) |
| 4 | **인증 프로덕션(main) 컷오버** | ✅ | [PROD_ROLLOUT](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md) 순서대로. 별도 세션·유지보수 창 |
| 5 | 프론트 구조 작업 — [ChatMessage 분리](../platform/PLAN_CHATMESSAGE_REFACTOR_260801.md) + [URL 라우팅](../platform/PLAN_APP_ROUTING_260802.md) | ✅ | 둘 다 `App.tsx`·훅을 건드린다. **컷오버와 섞지 않는다** — 문제 시 원인 분리가 안 된다 |
| 6 | [백로그](PLAN_BACKLOG_260801.md) B1 → A1 → C1 측정 → A2 | — | 재발 방지 · 폴백 크래시 · 커버리지 |
| ~~7~~ | ~~[비한국어 커버리지](../models/PLAN_LANG_COVERAGE_260805.md)~~ | — | **✅ 2026-08-05 완료** — 측정(날씨 es/fr 11/11 · 영화 en 8/8) → 규칙 다국어화 **기각**, 렌더러 i18n 12/12 구현·화면 검증. 부수 발견은 [BACKLOG A3](PLAN_BACKLOG_260801.md)(CGV 실패가 "상영 없음"으로 보임)로 분리 |

> **2026-08-08**: 업로드 첨부(영상·대용량 PDF) 분석 실패 3건 수정 — [DEV_260808](../../logs/2026/08/DEV_260808.md). `models.ts`·`generator.ts` 변경이라 **컷오버와 겹치는 파일이 아니다**. dev 배포 후 실제 UI 확인만 남음.

> **2026-08-16 (5)**: ✅ dev 배포 후 실측 — **C2 통과**. 재설계에서 **유일하게 위험 방향으로 움직인 변경**(URL 첨부 + 명시 검색요청 시 grounding ON, tier 300 > 200)이 검증됐다. 네이버 뉴스로 2턴: 1턴 `요약해줘`로 기준선 확보 → 2턴 `검색해서 팩트체크 해줘`에서 **출처 10개가 붙었는데도 수치가 하나도 안 바뀌었다**(우려하던 "다른 기사 요약" 실패 모드 미재현). **기준선을 먼저 잡은 것이 판정을 쉽게 만들었다** — 대조군 없이 팩트체크 응답만 봤다면 맞는지 알 수 없었다. 함께 룰 폴백 K1(날씨 오탐 없음)·K8(병원 정탐 유지) 통과. 🔴 남은 최고 위험은 **H·J 의약 시퀀스** — 지어낸 약품명이 이 앱 최악의 실패이고 로컬에서 실제로 재현됐다. [DEV_260815_DEPLOY_CHECK](../../logs/2026/08/DEV_260815_DEPLOY_CHECK.md)

> **2026-08-16 (4)**: ✅ 룰 폴백 정밀도 작업 **완료**(로컬 GREEN, 미배포) — 오탐 **35 → 0**, 회귀 0, 회귀 가드 34건 유지. 하니스 `scripts/test-intent-rules.mts`를 먼저 세운 것이 결정적이었다: 착수 후 **오탐 8건을 추가로 발견**(`이번 달 일정`·`달러 환율`·`태양광 발전`→astronomy, **`Gemini 모델 비교`→astronomy** ← 이 앱의 주력 모델명, `cancer 치료제`→astronomy, `국회의원 정수`→hospital), 게다가 수정 중 만든 새 오탐(`A안과 B안` → 진료과 `안과`)과 이스케이프 결함(`\\s`)까지 그 자리에서 잡혔다. 교훈: **오탐 측정은 프로브 발화의 상상력에 상한이 걸린다 — 토큰 단위 감사를 먼저 할 것.** [PLAN_INTENT_RULES_PRECISION_260816](../models/PLAN_INTENT_RULES_PRECISION_260816.md)

> **2026-08-16 (3)**: 🔴 룰 폴백 정밀도 문제 발견 — `classifyIntentByRules` 오탐 **27건**(정탐 16·미포착 3). 최악은 `분기별 매출을 막대 차트로 그려줘` → **astronomy**(`별\s` 패턴이 `분기별 `를 물고, first-match-wins라 뒤에 있는 data_viz에 닿지도 못함). 라우터 LLM이 429/503으로 죽었을 때만 발동하지만 무료티어에선 상시 조건에 가깝다. `weather`·`movie_search`는 구제 경로라 **LLM 성공 시에도** 오탐이 산다. 계획: [PLAN_INTENT_RULES_PRECISION_260816](../models/PLAN_INTENT_RULES_PRECISION_260816.md)

> **2026-08-16 (2)**: 로컬 검증에서 3건 추가 수정 — ⓐ 제형 어휘 기반 의약 intent 복구(`인공 타액제`가 general로 새며 MFDS 경로 우회) ⓑ drug 툴 폴백이 "훈련 지식으로 상세히 쓰고 **못 찾겠다고 하지 마라**"고 지시해 제품명을 지어내던 것 교체 + 검색 실패를 할당량/오류/결과없음 3분류 ⓒ 재구성 요청(`표로 정리해줘`) 턴에 항목이 추가되던 결함 — 라우터가 `follow_up=refine`을 판정하고도 state로 안 넘겨 generator가 몰랐다 → `state.reformatTurn` 신설. 🔴 부수: `next.config.ts`의 `removeConsole`이 **서버 로그까지 지워** `[SearchPolicy]`가 프로덕션에 존재한 적이 없었다(클라 `console.log`는 0개 — 지키던 게 없었다) → `KEEP_LOGS` 게이트. 검증·쿼리: [DEV_260815_DEPLOY_CHECK](../../logs/2026/08/DEV_260815_DEPLOY_CHECK.md)

> **2026-08-16**: Step 4·6 구현 완료(로컬 GREEN, 미배포) — 게이트를 tier 기반 신호 제출로 전환 + `prevSearched`를 실제 grounding 출처로 교체. 배포 검증은 [DEV_260815_DEPLOY_CHECK](../../logs/2026/08/DEV_260815_DEPLOY_CHECK.md). 검증 중 파생 발견 2건: ⓐ `인공타액제`류 제형 명칭이 의약 키워드에 없어 `general`로 떨어짐 → `gray`+라우터 LLM 한 표로 검색 여부가 갈린다 ⓑ 검색 OFF 턴에 "실시간 검색 없이…" 고백 문구가 조건을 무시하고 샌다 → [PLAN_SEARCH_SUGGEST_CHIPS_260816](../ui/PLAN_SEARCH_SUGGEST_CHIPS_260816.md)(프롬프트 침묵화 + 추천 칩)

> **2026-08-15**: 검색 의도분류 누락 진단 — [DEV_260815](../../logs/2026/08/DEV_260815.md) · 재설계 계획 [PLAN_SEARCH_POLICY_260815](../search/PLAN_SEARCH_POLICY_260815.md). 테스트 하니스(`scripts/test-search-policy.mts`)까지 완료, **구현 착수 전**. `router.ts`·`search-gate.ts`·`intent-rules.ts` 변경이라 **컷오버와 겹치는 파일이 아니다**. 부수 발견: 기존 검증 스크립트가 이미 RED였다(문서는 초록이라 주장) — 계획 §4 C5.

**1~3 은 4를 막지 않는다.** 1은 브랜딩(기능 아님), 3은 이미 배포된 것의 사후 확인이다.
**0-B 가 막는 것은 `main` 브랜치 배포뿐이다.** 3(dev 푸시)은 chat-agent-dev 프로젝트를 배포하므로 무관하다 — main 프로젝트는 dev 브랜치를 Preview 로만 빌드하고, 프로덕션 배포는 `main` 브랜치에서만 일어난다.

---

## Active Priorities

| Priority | Area | Plan | Status | Next action |
|---:|---|---|---|---|
| P1 | **멀티 공급자 모델 라우팅** | [PLAN_MULTI_PROVIDER_ROUTING_260823.md](../models/PLAN_MULTI_PROVIDER_ROUTING_260823.md) | OpenAI 일반 생성·Gemini 키 분리·로컬 도구 8종 strict function calling 완료. 두 GPT 모델 chat+function 라이브 통과 | 공급자별 initial router → dev UI 카드/합성 종단 → 모델 전환 스냅샷 UX |
| — | Security | [PLAN_SECURITY_VERIFICATION.md](../security/PLAN_SECURITY_VERIFICATION.md) | Bucket whitelist verification guide; SSRF/redirect blocking applied (DEV_260504) | IDOR-1/2는 인증 MVP로 해소(라우트 삭제 + RLS). 남은 IDOR-3(Storage prefix)·xlsx·CSP는 `docs/TODO.md` §보안 |
| — | Security | [PLAN_SECURITY_REVIEW_261023.md](../security/PLAN_SECURITY_REVIEW_261023.md) | 외부 보안 재검토 10항목을 dev HEAD 로 검증(9 맞음 · `url_cache` 포이즈닝 과장) + 처리 순서 | ✅ ①~③ 10-24 · ④ 10-25 완료. 보류: client-log 레이트리밋 · PDF 파싱 취소 · 키 네이밍 |
| — | Security | [PLAN_SECURITY_REVIEW_261031.md](../security/PLAN_SECURITY_REVIEW_261031.md) | 로컬 실행 검증(`npm audit`·인증 계약 하니스·락파일 대조) — 앱 코드 변동 없고 신규는 의존성·형상 | 수정 미착수. 1순위 `npm ci`(로컬이 취약한 `xlsx` 0.18.5) · `zod` `>=4.6.6` |
| — | Cost | [PLAN_OPENAI_COST_REVIEW_261014.md](../models/PLAN_OPENAI_COST_REVIEW_261014.md) | 30일 $6.69(10월 $5.12/$120). 비용 70% 가 대량 실측 5일, 웹 검색 43% | 실측 반복 횟수 설계 · 시각 블록 날짜만(프롬프트 캐시) 검토 |
| — | Physics viz | [PLAN_PHYSICS_SVG_261103.md](../viz/PLAN_PHYSICS_SVG_261103.md) | 물리 도해 SVG 운영 반영 4단계 — LLM 은 물리량만, 방향·라벨 자리는 코드 | ✅ 1~3단계(형식·렌더러·프롬프트·포물선 배치, 로컬 두 모델·모바일 확인). ✅ 완료(11-04) — 네 타입 SVG, canvas 제거. 남은 것: 의도·도해 생성 구조화 로그(TODO 0-i) |
| — | Inline viz | [PLAN_INLINE_VIZ_REVIEW_261015.md](../viz/PLAN_INLINE_VIZ_REVIEW_261015.md) | 외부 기획안 검토 — 본문 중간 렌더·general 자동 차트·스트리밍 플레이스홀더는 이미 있음. 블록 목록 3벌 중복(`paper` 불일치) | 현황 측정 → ChatMessage 분리 계획 실행 + 블록 단일 레지스트리 → 신규 블록 하나씩 |
| — | Public route auth | [PLAN_PUBLIC_ROUTE_AUTH_261017.md](../auth/PLAN_PUBLIC_ROUTE_AUTH_261017.md) | 외부 보안 리뷰(dev) 대조 — `fetch-url`·`sync-drug-image` 무인증 + service_role 쓰기(HIGH), sync-drug-image 캐시 히트 inflight 누수(MEDIUM-3, 실제 버그) | inflight 수정 → `requireProfile` 4개 라우트(fetch-url·sync-drug-image·showtimes·parse-document 직행) + proxy-image 호스트 허용목록. 쿼터는 다음 |
| P1 | **인증 MVP (실행)** | [PLAN_AUTH_MVP_260709.md](../auth/PLAN_AUTH_MVP_260709.md) | **스테이징 검증 완료 (2026-07-14)** — 익명로그인 + Google `linkIdentity` + RLS. Bearer 세션. 라우트가 유저 id 불요(`user_id default auth.uid()` + RLS) → IDOR-1/2 소멸. 구현 로그 [DEV_260714](../../logs/2026/07/DEV_260714.md) | **프로덕션 이관만 남음** — SQL 3종 + 대시보드 3종(Anonymous·**Manual Linking**·Google) + Google Cloud 운영 콜백 URI |
| P1 | **인증 dev 이관 런북** | [PLAN_AUTH_DEV_ROLLOUT_260716.md](../auth/PLAN_AUTH_DEV_ROLLOUT_260716.md) | **✅ dev 이관 완료 (2026-07-19)** — 스테이징을 dev 상시 DB 로 승격(main DB 미변경). dev 머지·배포 후 스테이징(서울) 정상 바인딩·로그인/대화/업로드 실동작 확인. 검증 중 버그 3개 수정 + 함수 리전 icn1 최적화([DEV_260719](../../logs/2026/07/DEV_260719.md)) | **프로덕션 이관은 별도 단계** → [PLAN_AUTH_PROD_ROLLOUT_260719](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md) |
| P1 | **인증 프로덕션(main) 이관 검토·런북** | [PLAN_AUTH_PROD_ROLLOUT_260719.md](../auth/PLAN_AUTH_PROD_ROLLOUT_260719.md) | **검토·대기 (실행 전)** — main 은 라이브 프로덕션 DB(`gaomgqnpsjtabrvwnpad`) 공유라 dev 와 달리 **원자적 컷오버 필수**. 선행 외부설정(대시보드 토글·Google 콜백·env·**함수 리전 icn1 대시보드 설정**·버킷) → SQL(`_legacy` rename) → main 배포 최소간격. 롤백(rename 되돌리기)·검증 8+2종·미결(IDOR-3·동의화면 도메인) 정리 | 별도 세션에서 유지보수 창에 실행. 실데이터 이관 여부 결정 |
| P1 | **로그인 경로 정비** | [PLAN_AUTH_SIGNIN_PATHS_260715.md](../auth/PLAN_AUTH_SIGNIN_PATHS_260715.md) | **구현 완료 (2026-07-15, tsc 0) — 수동 OAuth 검증 대기** — 계정 선택창(`prompt=select_account`) · 대화 0개 게스트(=캐시 지운 사용자) 로그인 직행 · 설정 "다른 계정으로 로그인". 🔴 철칙 정정: "활성 세션이면 signInWithOAuth 금지" → **"승계할 게스트 데이터가 있을 때 금지"** | 브라우저 3건(§5 a/b/c) 확인 후 완료. 카카오는 의도적 제외(§7) |
| P1 | 인증 MVP 테스트 전략 | [PLAN_AUTH_MVP_TEST_260709.md](../auth/PLAN_AUTH_MVP_TEST_260709.md) | **검증 완료 (2026-07-14)** — 자동 40건(RLS 18 · identity 10 · limit 6 · routes 6) + 수동 OAuth 5건 통과. 🔴 **교훈: 자동 40건이 초록불인 채로 실제 리다이렉트에서만 버그 3개가 나왔다**(identity 동기화·리다이렉트 에러 무시·캐시 유출) — §5 수동 검증을 남긴 이유 | 프로덕션 이관 후 동일 스위트 재실행(스테이징 가드 `STG≠PROD` 유지) |
| — | 인증 전체 설계 (참조) | [PLAN_AUTH_SUPABASE_260708.md](../auth/PLAN_AUTH_SUPABASE_260708.md) | 참조 설계 — Kakao/이메일/Naver, Storage 유저 prefix(IDOR-3), 쿠키 세션 대안 등 MVP 범위 밖 항목 보관 | MVP 완료 → 다음은 Storage prefix(IDOR-3) → Kakao → 이메일 |
| P1 | Image generation (test/policy) | [PLAN_OPENAI_IMAGE2_INFOGRAPHIC_TEST_260602.md](../viz/PLAN_OPENAI_IMAGE2_INFOGRAPHIC_TEST_260602.md) | 1st test complete, policy/routing design done | Add Korean case-set, report aggregation, intent/layout guardrail tests |
| P1 | Image generation (integration) | [PLAN_IMAGE_GEN_SERVICE_INTEGRATION_260603.md](../viz/PLAN_IMAGE_GEN_SERVICE_INTEGRATION_260603.md) | Integration design approved | Start P0: extract `server/image/` core modules from test script |
| P1 | i18n cleanup | [PLAN_I18N_CLEANUP_260602.md](../ui/PLAN_I18N_CLEANUP_260602.md) | Steps 1·2 done (2026-06-04) | Decide step 3 shared-module boundary before extracting `src/i18n/` |
| P2 | 비한국어 경로 커버리지 (es/fr) | [PLAN_LANG_COVERAGE_260805.md](../models/PLAN_LANG_COVERAGE_260805.md) | **✅ 완료 (2026-08-05)** — 날씨 **es/fr 11/11**, 영화 **en 8/8**(ko 회귀 유지). 회색지대까지 통과해 **영화 규칙 다국어화는 기각**(규칙은 LLM 판정보다 우선순위가 높아 잘못 늘리면 지금 맞는 걸 틀리게 만든다). 🔴 측정 전 **하니스 결함 2건**을 코드 읽기로 먼저 잡았다(`WM_LANG=es` 가 "영어로 묻고 스페인어로 답하기"를 재고 있었다). 렌더러 12종 전수 조사 → **i18n 구현 완료**: 정상 6 · 🔴 죽은 i18n 1(Diagram — 번역은 있는데 prop 미전달) · 미구현 5(도구 카드). API 계약값(`'휴무'`·`'상급종합'`)은 **제어 흐름 키라 한글 그대로 상수화**, 고유명사·주소는 유지 | **없음** — es 화면 검증까지 통과. 부수 발견 2건(동물병원 `'정상'` 미매칭 · CGV 0건)은 별건으로 분리 |
| P1 | Mobile/session UX | [../TODO.md](../../TODO.md) | Backlog item | Add minimum recovery for missing current session on mobile resume |
| P3 | 날씨 전용 툴 (KMA+OWM) | [PLAN_WEATHER_TOOL_260706.md](../tools/PLAN_WEATHER_TOOL_260706.md) | **구현 완료 (2026-07-06, [DEV_260706](../../logs/2026/07/DEV_260706.md))**. `server/lib/weather` 코어 + weatherTool(멀티도시) + WeatherRenderer + router intent/해석가드 + on_tool_end 스트리밍. grounding 15s+ → 결정론 카드 ~1s. tsc 0·라이브 스모크(서울/전주/부산=KMA·Tokyo=OWM) 통과. 예외처리(fetch 타임아웃·빈데이터 폴백·에러카드) 포함 | (선택) Supabase TTL 캐시. 필요 시 weatherContext 멀티턴. [TODO §P3 ⓪](../../TODO.md) |
| P2 | Frontend performance | [PLAN_LIGHTHOUSE_FRONTEND_OPTIMIZATION_260602.md](../platform/PLAN_LIGHTHOUSE_FRONTEND_OPTIMIZATION_260602.md) | Measured, selected quick wins | Apply quick wins after P0/P1 stability work |
| P2 | Search/thinking latency | [PLAN_THINKING_LATENCY_260602.md](../models/PLAN_THINKING_LATENCY_260602.md) | Major fix applied, residual checks remain | Recheck non-search `thinkingLevel: "low"` before changing |
| P2 | 앱 URL 라우팅 (세션별 주소) | [PLAN_APP_ROUTING_260802.md](../platform/PLAN_APP_ROUTING_260802.md) | **설계만 (착수 전, 2026-08-02)** — 앱 본체가 `/` 하나라 새로고침·북마크·뒤로가기가 대화를 따라가지 않는다. `app/c/[sessionId]` 얇은 래퍼 + `lib/chatRoute.ts`(경로↔상태 단일 소스) + **`history.pushState`**(🔴 `router.push` 는 트리를 리마운트해 **SSE 스트림이 끊긴다**). 동기화 지점은 `selectSession`/`createNewSession`(push)·`removeSession`(replace)·`popstate`. 함정: auth 초기화 중 `userId` 가 잠시 null 이라 URL 을 `currentSessionId` 로 미러링하면 **딥링크가 지워진다**. 레퍼런스 `reference/past/code/cowork26` | **인증 컷오버 이후.** ChatMessage 분리와 한 묶음으로 검증 |
| P2 | ChatMessage.tsx 분리 | [PLAN_CHATMESSAGE_REFACTOR_260801.md](../platform/PLAN_CHATMESSAGE_REFACTOR_260801.md) | **설계만 (착수 전, 2026-08-01 v2)** — 924줄. 분리 기준은 "용도"가 아니라 **무엇이 언제 바뀌는가**: ⓐ 반복 작업(렌더러 추가)이 한 파일에서 **8곳**을 건드린다 — 렌더러 목록이 4번 따로 선언(드리프트는 현재 0건이나 하나만 빠져도 조용히 깨짐), `smiles`→`chemical`·`treemap`→`chart` 매핑이 else-if 코드 속에만 존재 ⓑ 마크다운 결함 2건이 회귀 스크립트를 통과 — 전처리를 import 할 수 없어 복붙해 둔 탓([DEV_260801 §3-4-1](../../logs/2026/08/DEV_260801.md)). 순서 = **① `lib/renderers.ts` 레지스트리(데이터화) → ② 파싱부(433–568, 클로저 의존 `content`·`isStreaming` 뿐) 추출 + 테스트 import 전환 → ③ 뷰 → ④ 훅**. v1의 "파싱 먼저"를 뒤집음(else-if 13분기가 레지스트리로 사라질 코드라 두 번 만지게 됨) | **인증 프로덕션 컷오버 이후 착수.** ①+②로 목적의 8할. 검증 여력 없으면 ②→① 순서 허용(②는 순수 이동) |
| P2 | generator.ts 리팩토링 | [PLAN_GENERATOR_REFACTOR_260621.md](../platform/PLAN_GENERATOR_REFACTOR_260621.md) | 1·2·4-A·3-A 완료(`04d291c`·`cce3baf`·`0fec111`+3-A 커밋대기, **1148→685줄 -40%**, 동등성 19,423 0 fail + 3-A dev E2E 4종) | 다음=3-B(SDK 경로 분리 → `sdk-path.ts`, dev E2E 필수). (선택)4-B 에러술어 수렴. 필수 아님 |
| — | 웰컴 화면 UI 정비 | [PLAN_WELCOME_UI_REVAMP_260628.md](../ui/PLAN_WELCOME_UI_REVAMP_260628.md) | **구현 완료 (2026-06-28, [DEV_260628](../../logs/2026/06/DEV_260628.md))**. 모델 선택기 반응형 하이브리드·추천 칩(`SuggestChips`)·웰컴 한 줄·반응형 입력창 배치·폭 4xl 통일. tsc 0. **후속 [DEV_260703](../../logs/2026/07/DEV_260703.md)**: 컴포저 반응형 하이브리드(모바일=1행 복원/데스크톱=2단, flex-wrap+`sm:basis-full`)로 textarea 폭 낭비 해소·모바일 사이드바 제목 편집 밑줄 보정 | (선택) 웰컴 ChatInput 단일 마운트화, es/fr 칩 문구 검수. 빌드 CI 확인 |

---

## Image Generation Plan Split

The current Image2 document is intentionally broad: it contains raw test results, service policy, routing design, Korean QA, and implementation notes. Before implementation, split the work mentally into these tracks:

| Track | Source section | Deliverable |
|---|---|---|
| Test evidence | 1st generation results, subtype/style smoke tests, cost observation | Report aggregation script and quality/cost summary table |
| Korean QA | Korean normal/dense/style tests, Korean test matrix | `--case-set korean` and manual QA checklist |
| Routing design | Language routing, intent-based generation control, layout taxonomy | Typed schema and deterministic prompt builder rules |
| Service limits | Usage limits, queue policy, metering fields | Job table/queue design and credit policy |
| UI integration | Implementation considerations | Image job status UI and result renderer |

Recommended next order:

1. Add report aggregation for existing `report-*.json`.
2. Add `--case-set korean` without changing production code.
3. Run only low-cost Korean/layout tests needed to close decision gaps.
4. Convert the tested schema into production router/prompt-builder code.
5. Add queue/limit/metering before exposing image generation broadly.

---

## Completed Or Historical Plans

| Plan | Current use |
|---|---|
| [PLAN_NEXTJS_MIGRATION.md](../platform/PLAN_NEXTJS_MIGRATION.md) | Historical reference. Next.js migration completed. |
| [PLAN_LATENCY_SEARCH_ROUTING.md](../search/PLAN_LATENCY_SEARCH_ROUTING.md) | Historical. 구현 완료했으나 **§4-2·§6-2·§6-3·§7·§9-B 폐기** (2026-08-15) → [PLAN_SEARCH_POLICY_260815](../search/PLAN_SEARCH_POLICY_260815.md). 핵심 통찰(§1 직교성)·§5 라우터 합승은 유효. |
| [PLAN_CHANGES_LATENCY_SEARCH_ROUTING.md](../search/PLAN_CHANGES_LATENCY_SEARCH_ROUTING.md) | Change summary. ⚠️ 검증표 수치 **스테일** — `verify-intentrules-search.mts`는 22/22가 아니라 현재 20/22 RED. |
| [PLAN_DB_MIGRATION.md](../platform/PLAN_DB_MIGRATION.md) | Evergreen migration/reference doc. Use only when Supabase project migration is active. |
| [PLAN_ERROR_HANDLING.md](../platform/PLAN_ERROR_HANDLING.md) | Architecture reference and backlog. |
| [PLAN_KORDOC_INTEGRATION_260620.md](../tools/PLAN_KORDOC_INTEGRATION_260620.md) | **구현 완료 (2026-06-21)**. HWP 4종(`.hwp/.hwpx/.hwp3/.hwpml`) kordoc 파싱(구조 보존 표) — `app/api/parse-document` 라우트(4MB 임계값: 직행 multipart / Storage 경유) + ChatInput 연동 + search-gate(첨부 문서 grounding off). 보안 IDOR 대응(경로검증·remove 제거). 로그 [DEV_260621 §6·§7](../../logs/2026/06/DEV_260621.md). 백로그: 고아파일 TTL·앱 전역 인증/유저별 prefix. |
| [PLAN_MODEL_API_REVIEW_260817.md](../models/PLAN_MODEL_API_REVIEW_260817.md) | **측정 결과의 출처 문서.** `MODEL_CAPS` 실측 프로브 + Gemini 공식 가이드 6종 대조(2026-08-17). 후속 항목은 [TODO §보안 "모델·API 레퍼런스 검토 후속"](../../TODO.md)에 열려 있다(Files API 전환 검토·프로브 A·공급자별 initial router). |
| [PLAN_MODEL_3_7_MIGRATION_260817.md](../models/PLAN_MODEL_3_7_MIGRATION_260817.md) | 기본 모델 3.6 → 3.7 전환 설계. §5-1·§5-2 진행 가능, 기본 전환(§5-3)은 **긴 히스토리 측정 1건 대기**. 🔴 검색 폴백은 2.5 유지(별개 축). 근거는 위 API_REVIEW. |
| [PLAN_STREAMING_PARTIAL_260623.md](../models/PLAN_STREAMING_PARTIAL_260623.md) | **설계 기획 — 구현 대기 (2026-06-23).** SDK 경로 부분 스트리밍(general 산문 한정). 선행 분석 [PLAN_THINKING_LATENCY_260602](../models/PLAN_THINKING_LATENCY_260602.md). |
| [PLAN_THEATER_BRANCHES_DATA_260627.md](../tools/PLAN_THEATER_BRANCHES_DATA_260627.md) | `data/theater-branches.json`(3사 532지점) 데이터 관리 정비. 영화 도구는 구현 완료이고 이건 **데이터 갱신 절차** 쪽. 관련 [REF_Movie](../../guide/REF_Movie.md)·`lib/theaters.ts`. |
| [PLAN_CONSTELLATION_POSTER_REDESIGN_260707.md](../viz/PLAN_CONSTELLATION_POSTER_REDESIGN_260707.md) | 별자리 렌더러 웜 골드 포스터 리스킨 설계. **프로토타입 검증 완료 · 컴포넌트 반영 전.** 별도 사본이 `docs/superpowers/plans/2026-07-08-constellation-poster-redesign.md` 에도 있다. |

---

## Cleanup Rules

- Keep detailed experiment logs in dated plan files.
- Keep implementation priorities in this index and `docs/TODO.md`.
- When a dated plan becomes implemented, record the implementation in `docs/logs/DEV_YYMMDD.md` and move remaining work into `docs/TODO.md`.
- Avoid editing completed historical plans unless correcting factual errors or adding a clear completion note.
