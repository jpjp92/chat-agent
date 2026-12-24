# 개선 우선순위 종합(12-18)

- 작성일: 2026-12-18 KST
- 상태: 진행 — 위에서부터 하나씩. 끝난 항목은 상태만 바꾸고 경위는 DEV 로그에 · 12-19 재정리: 0~4·7·8 완료 · **12-21 재정리 §1-0**(지금 할 일), TC·TC 뒤 개발은 §1-1
- 근거: 자체 정리(TODO 12-18) + 외부 검토 2건(GPT 우선순위 검토, Claude 듀엣 개선점)을 코드와 대조 — [DEV_261218 §5·§6](../../logs/2026/12/DEV_261218.md)
- 테스트: 항목별 TC 는 [PLAN_IMPROVEMENT_TC_261218](PLAN_IMPROVEMENT_TC_261218.md) 한 곳에

## 1. 순서

| 순서 | 항목 | 규모 | 막힘 | 상태 |
| --- | --- | --- | --- | --- |
| 0 | 약 칩 파싱을 카드와 같게(`extractDrugChips`) | 소 | — | 완료 `6886607` |
| 1 | 출처 파비콘 — 구글 직접 요청 제거, 이니셜 아이콘 | 소 | — | 완료 `92af69b`(DEV_261218 §7) |
| 1-1 | 입력창 컨트롤 GPT 배치 — 간격·채운 전송 원·옅은 모델 글자(사용자 요청) | 소 | — | 완료 `ce69c41`(DEV_261218 §8) |
| 1-2 | 응답 중지(■) 버튼 — [PLAN_STOP_RESPONSE_261218](../models/PLAN_STOP_RESPONSE_261218.md)(사용자 요청) | 소~중 | — | 완료 `5061333`(DEV_261218 §9) |
| 2 | 하니스 타입 검사 빈틈(`tests/` 가 tsc 밖, 오류 70건) | 소~중 | — | 완료 `347cd1f`(DEV_261218 §10, 77건→0 — strict tsc 에 합침) |
| 3 | 논문 카드 "요청한 논문 / 관련 논문" 구분 | 소 | — | 완료 `d841028`·`e7d2acb`(DEV_261219 §3·§5) |
| 3-1 | arXiv 제목 검색(같은 구조) — [PLAN_ARXIV_TITLES_261219](../search/PLAN_ARXIV_TITLES_261219.md) | 소~중 | — | 완료 `1b2c699`(DEV_261219 §7) |
| 4 | 멀티턴 근거 복원 0단계 — 측정만 | 조사 | — | 완료(DEV_261219 §8) — 문제는 11-21 라우터 수정 전 대화뿐, 1단계·A/B 보류 |
| 5 | main → dev 전환 사전 점검 | 조사 | — | 완료 — 안 B(주소를 dev 프로젝트로, DEV_261219 §11). main 이력 합치기만 남음 |
| 6 | 게스트 모드 제거(안 A) | 큼 | 🙋 안 A 확정 | 대기 |
| 7 | biosim 프롬프트 조각 압축 | 중 | — | 완료 `037a34e`(4,131 → 3,403자, DEV_261219 §9) |
| 8 | GPT 답 길이(verbosity) 실측(사용자 요청) | 조사 | — | 완료 `fc5ed7a`(DEV_261219 §10) — 네 방법 모두 ≤10%, 프롬프트 그대로 |

### 1-0. 12-21 재정리 — 지금 할 일
근거: GPT 최신 커밋 종합 검토(12-21)를 코드와 대조 — [DEV_261221 §2](../../logs/2026/12/DEV_261221.md). 시뮬레이터 개발은 TC 에 막혀 있으니 **TC 없이 할 수 있는 것을 앞에**.

**Claude — 지금**

| 순서 | 항목 | 규모 | 근거·계획 | 상태 |
| --- | --- | --- | --- | --- |
| 1 | 대화 주소 경쟁 상태 — 늦게 온 단건 조회·새 대화 생성이 옮겨 간 화면·주소를 되돌림 | 소 | [PLAN_CHAT_URL §8](../platform/PLAN_CHAT_URL_261221.md) — CHU TC 전에 | 수정 12-21(DEV_261221 §5) |
| 2 | 별자리 휠 안내가 안 닫힘(그냥 휠 → 1.2 s 안 Ctrl+휠) | 소 | [PLAN_SIM §8](../viz/PLAN_SIM_IMPROVEMENT_261220.md) — A2 결함 | 수정 12-21(DEV_261221 §5) |
| 3 | 배경 오브 켜기 + 브라우저 가장자리 색 잇기(커밋 둘) | 소 | [PLAN_EDGE_COLOR_ORB_261221](../ui/PLAN_EDGE_COLOR_ORB_261221.md) | 구현 12-21(DEV_261221 §3), TC EDGE |
| 4 | 게스트 제거 + 등급·모델별 하루 한도 계획서 — Gemini 단가 2배(2027-01-01) 전에 한도 | 계획 | [PLAN_MEMBERS_ONLY_261222](../auth/PLAN_MEMBERS_ONLY_261222.md) — 한 배포로, 한도 값은 DB | 계획서 12-22 · 정할 것 대기 |

| 5 | 답을 흘려 보내기(첫 글자 지연) — 0 `firstTextMs` → 1 GPT 스트리밍 | 중 | [PLAN_STREAMING_ANSWER_261221](../models/PLAN_STREAMING_ANSWER_261221.md) — LangSmith 183턴 측정 | 0·1 구현 12-21(DEV_261221 §6), 2 대기 |

1~3 은 화면 동작이라 한 번 배포해 TC ⓪ 과 같이 본다.

**사용자 TC** — 아래 §1-1 ①~⑤ 앞에 **⓪ CHU-1~11(대화 주소, CHU-4 먼저) · EDGE-1~6 · axvi.app Google 로그인·폰**. 자유물체도 30°(N=9.62 N)는 ② 에.

**자료가 와야**: SVG 로고(→ `icon.svg`·512 아이콘·OG 이미지).

**받지 않은 것(12-21 검토)**: 게스트 제거 "보류"(12-21 결정됨 — 4번) · 입력창 상단 간격(근거 없음, 화면 보고 판단) · FastAPI 분리·AWS 이전·Agent Platform(지금 할 일과 무관) · Playwright UI 회귀(머신 3.7GB — 흐름 확인이 필요한 화면이 쌓이면 다시).

### 1-1. 남은 순서(12-20 재정리)
병목은 사용자 TC — TC 없이 Claude 가 할 수 있는 건 로그 신호 기록(완료 12-20)과 별자리 선 판단 정도다. 지난 정리(12-19)의 A 전환은 완료, B 는 아래 ①~⑤, C 는 [PLAN_SIM_IMPROVEMENT_261220](../viz/PLAN_SIM_IMPROVEMENT_261220.md).

**사용자 TC(다음 개발을 정한다)**

| 순서 | TC | 풀리는 것 |
| --- | --- | --- |
| ① | 포물선 끊김 + PHY-02·04·05·06·09·10b, SIM-A4 | B1 경사면 재생 → B2 충돌 재생 |
| ② | SIM-A6(오리온·사자), SIM-A1(창 세로 줄여서)·A2·A3·A5 | A 마감, 별자리 선 보정 여부 |
| ③ | HW-1~3·SEL-1~3·BIO-01~05 | 심장 주기, B3 HH 비교 |
| ④ | MT-1·수학 폰 폭 | B4 MathPlot 2단계 |
| ⑤ | STOP·INP·FAV·DRUG-C·PAP-L·ARX·WRAP·VV-M | 12-18~19 기능 마감 |

TC 표: [PLAN_IMPROVEMENT_TC](PLAN_IMPROVEMENT_TC_261218.md) §8·§0~3·3-1·§9, [PLAN_SIM §5](../viz/PLAN_SIM_IMPROVEMENT_261220.md).

**Claude — TC 뒤 개발**

| 순서 | 항목 | 막는 TC | 메모 |
| --- | --- | --- | --- |
| 1 | B1 경사면 미끄러짐 재생 | ① | 사용 1위 물리 카드, 공통 재생 훅(A4) 준비됨 |
| 2 | B2 충돌 재생 | ① | 같은 훅 |
| 3 | 심장 주기 `cardiac-cycle` | ③ | 새 type 하나 — 조각 ~3,900/4,200자 |
| 4 | C1 biosim 프롬프트 분할 | — | 두 번째 새 type 직전(PLAN_SIM §7) |
| 5 | B3 HH 비교 · B4 MathPlot 2 | ③ · ④ | |

**TC 없이 지금**
- ~~로그 신호 기록~~ — 완료 12-20(DEV_261220 §10): `[turn]`·LangSmith 루트에 `downgradeBy`·`placeSource`·`smilesDropped`.
- 별자리 선(`lines`) 보정 — SIM-A6 결과 뒤 판단. Dependabot `sharp` 업데이트 실패 원인 확인(가벼움).

**🙋 사용자 결정**: D 게스트 제거(12-21 결정 — §1-0 4번, 익명 계정 676·대화 200 처리는 계획서에서) · TODO 5-1 보안(문서 속 이메일·실명, DB UUID 3곳, 안 쓰는 Vercel env 5개, wiki) · guide 문서 `REF_ExternalAgents`·`REF_Gemini_Prompt_Guide` 남길지.

**날짜가 되면**: 2027-01-01 Gemini 단가 2배(§1-0 4번) · ~01-03 운영 점검(E) 다시(새 신호 포함) · 01-02~01-16 `chat-agent-legacy` 삭제 판단 · ~01-19 `audit-evidence-recall` 다시.

### 외부 검토에서 받아들이지 않은 것
- **파비콘 서버 경유(`/api/favicon`)** — 서버가 구글에 묻으면 사용자 IP 는 끊기지만 출처 도메인은 계속 간다. 이니셜은 외부 전송 0·서버 비용·SSRF 면 없음, 칩에 도메인 글자가 이미 있어 알아보기 손해가 작다 → 이니셜로(GPT 안).
- **"main 에만 127커밋, 크게 갈라짐"** — `git cherry` 로 106개는 dev 에 같은 패치가 있고, 남은 21개는 전부 Dependabot 의 `package.json`·lock 만 바꾼 것(dev 쪽 버전이 더 높다). 코드 누락 점검은 필요 없고, 5번은 환경·DB·인증·롤백 점검이다.
- **iOS 크롬 셸 안 모달을 body 포털로**(듀엣 2) — 셸이 보이는 영역 자체라 지금이 맞다. 실기기 확인만(DEV_261218 §5).
- **verify 체크리스트의 `npm run verify`** — 로컬 금지(OOM). CI 통과로 갈음.

## 2. 항목별 범위·완료 조건

### 1. 출처 파비콘 → 이니셜 아이콘
- 지금: 사용자 브라우저가 `google.com/s2/favicons?domain=<출처>` 를 직접 불러 IP·출처 도메인(·구글 쿠키)이 구글로 간다. 처리방침 3절에 없음.
- 고칠 곳 3군데: [SourceBar.tsx](../../../components/SourceBar.tsx) `SourceFavicon`(칩·목록·미리보기 시트·팝오버가 공유), 같은 파일 접힌 바의 `<img>` 직접 호출, [ChatMessage.tsx](../../../components/ChatMessage.tsx) 약 칩(`connectdi.com` 고정 URL).
- 방법: [lib/source-meta.ts](../../../lib/source-meta.ts) 에 순수 함수 — 도메인 → 대표 이름 첫 글자(`news.naver.com`→N, `bbc.co.uk`→B, `www.` 등 무시) + 도메인 해시로 고른 고정 색(라이트·다크 대비 확인). 도메인 없으면 지구본 그대로. `faviconUrl` 삭제.
- 완료: 코드에 `s2/favicons` 0건(하니스 소스 검사), 크기·레이아웃 그대로, 처리방침 3절은 손댈 것 없음을 확인.

### 2. 하니스 타입 검사
- 지금: `tsconfig.json` include 에 `tests/` 가 없다. 스크래치 설정으로 돌려 보니 오류 70건(`test-biosim` 12, `test-weather-mid` 5, `test-openai-url-fetch` 5, `manual/` 포함).
- 방법: `tsconfig.tests.json`(strict 상속, `tests/**/*.mts`) + `typecheck:tests` 스크립트 → 오류 정리(넓은 `any`·`@ts-ignore` 금지) → CI 단계에 추가, 로컬 verify-commit C 단계에도.
- 완료: `typecheck:tests` 0건, CI 통과. `lib/`·`server/` 는 import 로 이미 검사되고 안 쓰는 파일은 knip 이 잡으므로 손대지 않는다.

### 3. 논문 카드 라벨
- 지금: `requested: true` 는 제목 목록(`titles`)으로 찾은 논문 전부에 붙는다(`paper-tool.ts:505`) — 사진·PDF·직접 입력·이전 턴 모두. [PaperRenderer.tsx](../../../components/PaperRenderer.tsx) 는 이 값을 안 쓴다.
- 방법: 요청한 논문엔 "요청한 논문" 표시, 같은 카드의 나머지는 "관련 논문" 구분. 요청 논문이 없는 일반 검색은 지금 그대로. 출처 유형(사진·PDF)별 문구는 그 정보가 확실히 올 때만(지금은 안 함).
- 완료: 하니스(라벨 조건 3가지), 4개 언어 문구, 미리보기 촬영.

### 4. 멀티턴 근거 복원 0단계
- [PLAN_EVIDENCE_RECALL_261217](../search/PLAN_EVIDENCE_RECALL_261217.md) 0단계 그대로 — 운영 로그(LangSmith·`[turn]`)에서 검색 턴 뒤 후속 턴의 검색 생략·번복·지어냄 빈도. 코드·유료 호출 없음.
- 먼저 로그로 측정할 수 있는 범위(세션 연결·출처 보존 여부)를 확인하고, 표본 50~100건. 결과로 1단계 착수 여부 판단.

### 5. main → dev 전환 사전 점검
- Vercel 운영 프로젝트 환경변수 ↔ dev 비교(이름만, 값은 안 봄) · Supabase 스키마·RLS·`docs/guide/db/` 실행 순서 대비 운영 상태 · Google·카카오 OAuth 리다이렉트 URL · LangSmith 프로젝트 · 이전 대화 기록 호환 · 롤백 경로(이전 운영 배포로 되돌리기).
- ~~Vercel `chat-agent`(운영) Node 24.x → 26.x~~ — 12-19 안 B 로 `chat-agent` 은 주소·Git 을 떼어 쓰지 않으므로 필요 없음([DEV_261219 §11](../../logs/2026/12/DEV_261219.md)).
- **결과(12-19)**: main 덮어쓰기(안 A)는 옛 운영 DB 인증 이관을 코드 배포와 같은 창에 해야 하는 큰 작업이고, 옛 운영 사용자는 본인뿐이라 **안 B** — `chat-gem.vercel.app` 을 `chat-agent-dev` 로 옮김. 설정·확인 표는 DEV_261219 §11.
- 결과는 체크리스트로. 전환 자체와 게스트 제거는 **다른 배포**로.

### 6. 게스트 모드 제거
- [PLAN_REMOVE_GUEST_MODE_261216](../auth/PLAN_REMOVE_GUEST_MODE_261216.md) 안 A. `chat/route.ts` 의 게스트 한도·키 정책·`is_guest` 분기가 얽혀 있어 버튼만 빼는 일이 아니다. 기존 익명 사용자·대화 처리 정책부터.

### 7. biosim 조각 압축
- 지금 4,133자 / 상한 4,200(남은 67자) — type 하나 ~600자라 생물 3단계 전에 필요. 목표 3,000~3,200자, 4모델 A/B 회귀(~$0.1, 승인 뒤).
