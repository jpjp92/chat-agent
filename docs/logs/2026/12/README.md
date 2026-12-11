# 2026년 12월 작업 인덱스

| 날짜 | 날짜 로그 | 관련 기록 | 비고 |
|---|---|---|---|
| 12-11 | [DEV_261211](DEV_261211.md) | — | **결정구조 질문에 분자 카드(CHEM-CRYSTAL-01)** — 자리채움 `[B]` 가 SMILES 회수 경로로 "PubChem 검증" → 배지는 이름 조회만, 빈 SMILES 카드 거르기, 결정·고체엔 json:smiles 금지 · 4모델 결정 질문 카드 10/24 → 1/24(화면 0) · **결정구조 시각화 `json:crystal` 1단계**(5유형, NGL 재사용, 좌표는 코드 계산 — 결정 질문 카드 18/24·분자 회귀 16/16) · 화면 검토 뒤 NGL 단위격자 색 버그 우회, **시각화 카드 폭 고정 통일**(본문 길이에 따라 카드 크기가 바뀌던 것, treemap·별자리 누락 포함) |
| 12-10 | [DEV_261210](DEV_261210.md) | [PLAN_OUTPUT_LANGUAGE_GUARD_261210](../../../plans/PLAN_OUTPUT_LANGUAGE_GUARD_261210.md) | **답의 문자 체계 혼입(`алхим술이`) 1단계** — DB 감사 결함 2/1,239(0.16%), 탐지 순수 함수 + `[turn].mixedScript` 그림자 기록(화면·호출 무변경), 4모델 × 6개 언어 224턴 실측 혼입 0·한자 병기 오탐 1 수정 · 교정·답 교체는 보류 |
| 12-09 | [DEV_261209](DEV_261209.md) | — | **verify 최적화 적용** — 러너 `TEST_JOBS` 병렬(기본 순차 유지)·skill 절차 개정(누적 worktree·싼 단계부터·tsc incremental·eslint 캐시·문서 단위는 test 만) · **최근 커밋 대비 문서 현행화**(REF_Physics 재생·REF_Biology biosim·REF_CICD verify·REF_Architecture 2.5 표기 정정·README) |
| 12-08 | [DEV_261208](DEV_261208.md) | — | **사진 속 논문 멀티턴 참조 결함(IMG-PAPER-MT-01)** — `search_papers` 에 `titles`(`[ti]` 제목 검색·일치 검증·`notFound`), 실호출 A2 0/2 → 3/3 · **Gemini 도구 경로가 사진 뒤 호출 전 실패하던 기존 결함 수정**(공개 URL → fileData) · 이미지 업로드 대기 문구를 "이미지 분석"으로 · Codex 리뷰 단계(로컬 skill) · verify 단계별 실측·최적화 후보(캐시·병렬, 정리만) |
| 12-07 | [DEV_261207](DEV_261207.md) | [PLAN_UI_PALETTE_261206](../../../plans/PLAN_UI_PALETTE_261206.md) | **UI 리디자인 가이드 코드 대조·Thinking Orb 색 비교 시안**(정리만 — 추천 A: 오브·아바타·모델 라벨 색 교체) |
| 12-06 | [DEV_261206](DEV_261206.md) | [PLAN_UI_PALETTE_261206](../../../plans/PLAN_UI_PALETTE_261206.md) | **생물 시뮬레이터 배포 후 E2E 6/6**(4조건은 모델 4블록 → 화면 상한 작동 확인) · **UI 그라디언트 팔레트 후보 정리**(주 Aurora·보조 Opal, 구현 안 함) · **포물선 재생 POC**(▶/❚❚, 실시간·4 s 배속, 동작 줄이기 대응) → 웹 테스트 통과·PC 슬라이더 2칸 수정 · **앞으로 할 일 정리**(§6) |
| 12-05 | [DEV_261205](DEV_261205.md) | [PLAN_PHYSICS_SIM_261205](../../../plans/PLAN_PHYSICS_SIM_261205.md) | **물리 도해 시간 진행 기획** — 새 블록 없이 포물선 재생 POC 먼저, 충돌·경사면은 뒤에, 자유물체도 정적 유지 · **생물 프롬프트 압축(−34%)·A/B 프로브, 카드 3개 화면 상한·기본 카드 하나·본문 블록 이름 금지, GPT·Gemini 3.6·3.8 대조** (12-05 생물 시뮬레이터 테스트·수정은 DEV_261204 §7~12) |
| 12-04 | [DEV_261204](DEV_261204.md) | [PLAN_BIO_DIAGRAM_261129](../../../plans/PLAN_BIO_DIAGRAM_261129.md) | **생물 시각화 블록 `json:biosim` 결정** — `json:bio`(분자)와 분리, 지시문으로 구분, 1단계 구현(HH 계산·공통 블록 틀·렌더러·프롬프트·하니스) · CDN·캐싱 보안 점검 확인(PLAN_SECURITY_CACHE_261204) |
