# PLAN_BIO_DIAGRAM_261129 — 개체군·진화생물학 시각화

> 상태: 기획 (구현은 약 식별 작업 다음) · 계기: 외부 시안(GPT, 피셔의 성비 원리 5카드) 검토 11-29 · 아이콘 후보: [PLAN_BIO_DIAGRAM_261129.icons.json](PLAN_BIO_DIAGRAM_261129.icons.json)

## 1. 결론
- 생물학 개념 그림을 **미리 그려 DB 에 쌓지 않는다** — 개념이 무한하고 질문마다 수치가 달라 맞지 않으며, 그림마다 라이선스를 관리해야 한다.
- **물리 도해(`json:diagram`, [REF_Physics](../../guide/REF_Physics.md))와 같은 구조**: LLM 은 모델·파라미터·구조만 넘기고, 수치는 순수 함수가 계산하고, 배치·그리기는 SVG 템플릿이 한다. (물리에선 AI 시안 5개 중 4개가 벡터 방향을 틀려 이 구조로 갔다 — DEV_261103.)
- 그림 자원은 **작은 생물 아이콘(실루엣)만** 라이선스가 깨끗한 출처에서 골라 우리 버킷에 둔다.

## 2. 외부 시안 검토

| 카드 | 판단 |
|---|---|
| 1. 개체군 그리드 + 성비 슬라이더 | 채택(P0). 수치 `W_m = 1/(2p)`, `W_f = 1/(2(1−p))` — 40% 에서 1.25× / 0.83× 맞음 |
| 2. 적응도 곡선 | 채택 — 기존 차트 렌더러로도 가능하나 점은 서버 계산 |
| 3. 세대별 수렴 | 시안은 "세대마다 차이 40% 감소"라는 **임의 가정** → 실제 재귀식으로 계산해야 함 |
| 4. 기생말벌 국소 교미 경쟁 그림 | 전용 일러스트는 범용성 낮음 → 흐름도 템플릿 + 아이콘으로(P1) |
| 5. 사슴·말벌 사진 비교 | 제외 — 외부 사진 핫링크(라이선스·링크 깨짐) |

정확성 주의(시안도 지적): 사슴은 일부다처라 "무작위 교배"는 단순화, 국소 교미 경쟁은 피셔 원리와 전제가 다른 현상 → 카드에 **"교육용 단순화 모델"** 표기를 규칙으로.

## 3. 구조

| 층 | 내용 |
|---|---|
| 블록 | `json:biodiagram` — `{ template, model?, params, structure? }` |
| 모델(계산) | `lib/biodiagram/model.ts` 순수 함수 — 범위 밖 파라미터는 거부, 하니스로 검산 |
| 템플릿(SVG) | `components/BioDiagram.tsx` — 라벨·화살표 배치는 코드가 |
| 아이콘 | 버킷 `bio-icons` 의 SVG + 매니페스트(라이선스·출처) |

### 템플릿

| 템플릿 | 쓰임 | 순위 |
|---|---|---|
| population-grid | 성비·유전자형·표현형 분포(아이콘 N×M, 슬라이더) | P0 |
| fitness-curve | 적응도·선택 이점, 평형점 | P0 |
| generation-dynamics | 세대별 빈도(성비, 대립유전자, 선택) | P0 |
| punnett-square | 멘델 유전, 교배 결과 | P1 |
| flow-cycle | 생활사·번식 구조·순환(국소 교미 경쟁 등) | P1 |
| pedigree | 가계도·유전 양식 | P1 |
| phylo-tree | 계통수 | P2 |
| food-web | 먹이망·에너지 흐름 | P2 |
| **neuro-raster** | 래스터 플롯 + 발화율 곡선(PSTH) — 보상 예측 오차·자극 반응·순응 | **P0~P1 앞** (바탕 그림 불필요) |
| **anatomy-map** | 해부 바탕 그림(뇌 정중 단면 등) 위 부위 강조·경로 화살표·이름표 | P1 (바탕 그림·좌표 검수 필요) |

### neuro-raster (11-29 외부 시안 검토: 보상 학습에 따른 도파민 반응)
- 블록: `{ template: 'neuro-raster', model: 'rpe', conditions: ['before','after','omission'], params? }` — 조건만, 점·곡선은 넘기지 않는다.
- 계산: 조건별 시간-발화율 함수(기저 + 자극·보상 시점 증가, 누락 시점 **기저 아래로 감소**) → **시드 고정 비균질 포아송**으로 시행별 스파이크 → **PSTH 는 그 스파이크를 세어** 만든다(점과 곡선이 항상 일치).
- 시안 문제(고칠 것): 시행마다 스파이크가 세로로 줄 맞춰 있어 실제 기록처럼 안 보임 · 곡선이 점과 무관하게 그려짐 · 누락 패널의 감소가 핵심.
- 표기: "개념 시뮬레이션(실측 아님)". 같은 템플릿으로 자극 반응·순응·발화 패턴 비교.
- 하니스: PSTH = 스파이크 계수 재계산 일치, 누락 조건 보상 시점 PSTH < 기저, 학습 전/후 피크 위치(보상 ↔ 자극), 시드 고정 재현.

### anatomy-map (11-29 외부 시안 검토: 도파민 보상회로)
- LLM 이 해부도를 그리면 위치가 틀린다(시안도 해마를 앞·위로 올렸다 — 정중 단면에선 측두엽 안쪽, 편도체 뒤·아래). → **검수한 바탕 그림 + 부위 id 좌표**를 우리가 두고, LLM 은 id 만.
- 블록: `{ template: 'anatomy-map', base: 'brain-sagittal', highlight: ['vta','nac','pfc'], pathways: [{ from: 'vta', to: 'nac', style: 'solid', label: '중변연계' }], notes }`.
- 바탕 그림: 자주 묻는 것부터 몇 장(뇌 정중 단면 → 심장 → 세포). 출처는 NIH BioArt Source(대부분 퍼블릭 도메인)·Servier(CC BY, 출처 표기). `bio-icons` 버킷·`bio_icons` 테이블 재사용(`kind` 에 `anatomy` 추가), 부위 좌표는 SVG 안 id(`<g id="vta">` 중심·윤곽).
- 뇌 정중 단면 부위 id 초안(20~30): pfc · ofc · acc · nac · striatum(caudate·putamen) · vta · snc · amygdala · hippocampus · thalamus · hypothalamus · pituitary · corpus-callosum · cerebellum · pons · medulla · midbrain · occipital/parietal/temporal/frontal lobe.
- 비용이 가장 큰 일은 **부위 좌표 사람 검수**(한 번).
- 인터랙션: 부위 누르면 설명, 경로 켜고 끄기. 부위(VTA 등)에서 `neuro-raster` 카드로 연결.
- 하니스: 이름표 겹침, 존재하지 않는 id 거부, 경로 양끝이 부위 윤곽 안.

### P0 모델
- `fisher-sex-ratio` — 적응도 + 성비 재귀(유전자 빈도) 수렴
- `hardy-weinberg` — p, q → 유전자형 빈도
- `selection` — 상대 적응도 → 대립유전자 빈도 변화(세대별)
- (P1) `drift` — 개체군 크기·시드 고정 Wright–Fisher

### 블록 스크립트 형식 (11-30 UI 시안)
시안: 개체군(`lotka-volterra`), 진화(`single-locus-selection`), `neuro-raster` 세 가지를 채팅 말풍선 안에 그려 봄(시안 페이지는 저장소 밖에 있음).
- 형식은 ```` ```bio-population ```` / `bio-evolution` / `neuro-raster` 코드 블록 + JSON. 필드는 `model`, `params`(초기값·계수), 시간 축(`t:{T,dt,unit}` 또는 `gens`), 표시용 이름, `icon`(= `bio_icons.id`). 모의 데이터는 `source:"simulated"`.
- 숫자는 LLM 이 내지 않는다. 렌더러의 순수 함수가 계산한다(LV 는 RK4, 선택은 세대 재귀, 래스터는 시드 고정 1ms 베르누이).
- 그림에 계산 근거 한 줄을 붙이고, 모의 데이터면 축 이름에 "모의 데이터"를 넣는다. "몇 세대에 절반" 같은 핵심 지점은 점과 이름표로 표시한다.
- 슬라이더는 `params` 가운데 1~2개만 둔다. 사용자 화면에는 스크립트를 접어 두고 그림만 보인다.
- P0 모델에 `lotka-volterra` 를 추가한다(포식·피식 — 교과서에 자주 나오고 계산이 단순하다).

### 출력
기본 카드 하나(핵심 인터랙티브) + 상세는 펼치기 — 모바일에서 카드 5장을 쏟지 않는다(시안의 제안과 같음).

## 4. 아이콘 — 버킷 저장

### 출처·라이선스 규칙
- **들인다**: 퍼블릭 도메인(CC0·PDM)·MIT. CC BY 는 카드에 출처 표기 줄을 둘 때만.
- **들이지 않는다**: NC(비상업)·SA(동일조건)·라이선스 불명.
- 응답에서 외부 이미지를 직접 링크하지 않는다 — 우리 버킷 사본만.
- 아이콘마다 매니페스트에 `source·license·license_url·author·page` 기록, 업로드 직전 **아이콘별 페이지에서 라이선스 재확인**.

| 출처 | 용도 | 라이선스 | 확인(11-29) |
|---|---|---|---|
| [PhyloPic](https://phylopic.org/) API v2 | 생물 종 실루엣 | 이미지별(CC0·PDM·CC BY·NC…) | 교과서 20종 중 19종 CC0/PDM 있음(핀치 조회 404) — API 로 SVG 200 |
| [Bioicons](https://github.com/duerrsimon/bioicons) | 세포·분자·식물 | 아이콘별(2,804개: CC BY 3.0 1,375 · CC BY 4.0 883 · **CC0 465** · MIT 39 …) | CC0 후보 15개 raw SVG 200 |
| [NIH BioArt Source](https://www.niaid.nih.gov/research/nih-bioart-source) | 인체·세포 일러스트 | 항목별, 대부분 퍼블릭 도메인 | 후보 미추출(다음) |
| [Servier Medical Art](https://smart.servier.com/terms-of-use) | 의학 일러스트 | 전체 CC BY 4.0(출처 표기 필수) | 출처 표기 줄 생긴 뒤 검토 |

### 1차 후보 34개 (매니페스트)
- 생물(PhyloPic, CC0/PDM 19): 붉은사슴·기생말벌(Nasonia)·초파리·완두·사람·생쥐·회색가지나방·꿀벌·개미·늑대·토끼·사자·개구리·송어·참나무·대장균·효모·예쁜꼬마선충·애기장대
- 세포·분자·식물(Bioicons, CC0 15): 일반 세포·적혈구·정자·난자·수정란·뉴런·원핵세포·세균·박테리오파지·바이러스·미토콘드리아·리보솜·DNA·잎·쌍떡잎 새싹

### 저장 — 버킷 + 테이블 (11-29 결정)
외부 링크 목록만 두는 방식은 쓰지 않는다 — PhyloPic·GitHub raw 장애·주소 변경·라이선스 변경이 곧 우리 장애가 되고, 렌더마다 외부 호출(사용자 접속이 제3자에 남음), SVG 정리도 못 한다.

| 역할 | 위치 | 내용 |
|---|---|---|
| 파일 | 버킷 `bio-icons` (공개 읽기, 1MB, SVG·PNG·JSON, 쓰기는 service_role 만) | `{source}/{id}.svg` 정리한 사본 |
| 정보 | 테이블 `bio_icons` (RLS 켜고 정책 없음) | id · 이름(ko·en·학명) · 별칭 · 종류 · 저장 경로 · 출처 페이지 · 라이선스 · 저작자 · 출처 문구 · 원본 해시 · 확인일 · active |

- DDL: [docs/guide/db/bio-icons.sql](../../guide/db/bio-icons.sql) — 버킷 생성 포함, 멱등. 라이선스는 check 제약으로 CC0·PDM·MIT·CC BY 만, CC BY 는 출처 문구 필수(NC·SA 는 들어오지 못한다).
- 계속 늘린다: 업로드 스크립트 `docs/guide/db/sync-bio-icons.mjs`(11-29 1차 34개 적재)가 매니페스트 → SVG 받기 → **정리**(스크립트·외부 참조·이벤트 속성 제거, 채움 `currentColor`) → 버킷 업로드 → 테이블 upsert. 원본 해시가 바뀌면 경고.
- 아이콘 고르기: 수십 개일 땐 서버가 테이블의 active id·이름 목록을 프롬프트에 싣는다. 수백 개가 되면 질문의 생물 이름으로 `aliases` 를 검색해 후보만 싣는다. 목록에 없는 id 는 기본 도형으로.
- 내릴 땐 행을 지우지 않고 `active=false`(이미 보낸 답의 그림이 깨지지 않게 파일은 남긴다).

## 5. 검증
- 하니스: 수치 검산(`p=0.5` 에서 `W_m=W_f`, HW 합 1, 선택 재귀 단조성), 범위 밖 파라미터 거부, 라벨 겹침, 매니페스트 라이선스 화이트리스트(NC·SA 들어오면 실패).
- 시안 프롬프트(피셔 성비·HW·자연선택·말벌·보상 예측 오차·도파민 회로)로 앱 확인.

### BioSim 시안 (11-30, Gemini 로 만든 단일 HTML — `reference/` 에만 두고 저장소에는 넣지 않음)
모듈 3개: 피셔 성비(사슴·말벌, 적응도 곡선), 도파민 보상회로(래스터 3조건, 시냅스 입자 애니메이션, DAT 차단), 활동전위(Vm·gNa·gK, TTX, 펄스 모드).
- **가져올 것:** 화면 구성(개념 설명 + 그림 + 조작 버튼 하나), 조건 전환 버튼(예상/비예상/누락 보상), 시드 고정 난수, 적응도 곡선의 현재 위치·평형점 표시.
- **그대로 쓰지 않을 것:**
  - 활동전위는 가우시안 모양을 손으로 맞춘 곡선이고 Hodgkin–Huxley 계산이 아니다. 우리 렌더러는 HH 를 순수 함수로 푼다.
  - 래스터 발화율도 손으로 정한 곡선이다. `neuro-raster` 규칙(PSTH 를 스파이크에서 세어 만든다)을 따른다.
  - Tailwind CDN(버전 고정 없음), 다크 고정 색, innerHTML 로 문자열 SVG 조립은 쓰지 않는다. 앱의 토큰과 SVG 템플릿을 쓴다.
- **템플릿 후보 추가:** `action-potential`(HH, 매개변수 I·TTX), `synapse-anim`(입자 애니메이션, P2 — 계산이 아니라 설명용이라 "모식도" 라벨을 붙인다).
- **2차 시안(같은 날, 모듈 3개 추가):** 삼투와 장성(적혈구·식물세포, 바깥 NaCl 농도 → 세포 부피, 아쿠아포린 애니메이션), 심장 주기(Wiggers 그림: 좌심실압·대동맥압·심실 용적·ECG + 심장 단면), 장기강화 LTP(저빈도·고빈도 자극 → EPSP 변화, 시냅스 그림).
  - 이것도 곡선은 손으로 정한 구간식이다(삼투 부피는 0.55·1.1로 나눈 직선, 심장 파형은 구간별 sin·가우시안).
  - 삼투 `osmosis`: Boyle–van't Hoff(V − Vb ∝ 1/삼투압 농도)로 계산하고, 용혈 문턱·세포벽 상한은 매개변수로 둔다. P1.
  - 심장 주기 `cardiac-cycle`: 생리 모형을 푸는 비용이 크다. 교과서 기준 곡선 하나(출처 표기)를 템플릿에 넣고, 조작은 심박수(이완기 길이)와 시점 커서만 둔다. "모식도" 라벨. 시변 탄성(time-varying elastance) 계산은 P2.
  - LTP `synaptic-plasticity`: NMDA 수용체 문턱(Ca²⁺ 높음 → LTP, 중간 → LTD) 규칙으로 상태를 바꾸고, 시점별 EPSP 기울기를 계산해 그린다. P1.
  - 6개 모듈 모두 "설명 + 그림 + 조작 1~3개" 구성이 같다 → 블록 껍데기(제목·설명·요약 숫자·계산 근거·접힌 스크립트)를 공통 컴포넌트로 만들고 모듈은 계산 함수 + SVG 템플릿만 바꾼다.

## 6. 미정
- ~~버킷 vs `public/`~~ → 버킷 + 테이블(11-29).
- ~~블록 이름·`json:bio` 라우팅~~ → **12-04 결정: `json:biosim` + `type`**(물리 `json:diagram` 과 같은 방식). 시안의 `bio-population`·`bio-evolution`·`neuro-raster`·`bio-physiology` 는 모두 `type` 값으로 합친다(`fisher-sex-ratio`·`selection`·`hardy-weinberg`·`lotka-volterra`·`hodgkin-huxley`·`reward-raster`…).
  - `json:bio` 는 분자·단백질(PDB·서열) 그대로. 과정·모형은 `json:biosim`. 둘 다는 사용자가 요청할 때만.
  - 구분은 생물 의도 지시문으로(`prompt.ts` `INTENT FOCUS: BIOLOGY` 수정, 의도→조각 매핑 `biology: ['bio','smiles','biosim']`). 키워드 규칙 없음.
  - 파일: `lib/biosim/`(모델별 순수 함수 + 입력 검증) · `components/BioSimRenderer.tsx`(공통 블록 틀 + 모델별 SVG) · `ChatMessage.tsx` 분기 · `tests/test-biosim.mts`.
  - (12-05) 조건 비교는 지금은 조건마다 블록. **P2: HH Compare 모드** — 한 카드에서 두 조건(예: TTX 전후)을 겹치거나 나란히, 요약 숫자도 두 열.
  - (12-05) 블록 틀에서 "매개변수 보기"(JSON) 제거. 2단계 이후 모델이 늘면 공통 "모형 상세" 표(매개변수 이름·값·단위를 읽기 쉬운 표로)를 검토.
  - **1단계 (12-04 구현):** `hodgkin-huxley` + 공통 블록 틀(제목·설명·요약 숫자·계산 근거·접힌 스크립트·조작 1~3개). 시안의 HH 함수(1952 표준 매개변수, 오일러 dt 0.01 ms, I=10 µA/cm²·1 ms → 정점 +39 mV·최저 −76 mV)를 옮긴다. **2단계:** `selection`·`hardy-weinberg`. **3단계:** `fisher-sex-ratio`·`lotka-volterra`. 그다음 `reward-raster`·아이콘 연결.
- 핀치(Geospiza) 등 빠진 종 대체.
- 1차 적재 34개 손볼 것: 잎·쌍떡잎 새싹은 viewBox 가 커서 아주 작게 보임(업로드 때 viewBox 를 그림에 맞게), 완두는 꼬투리가 아닌 덩어리 실루엣(교체).
- `anatomy` 바탕 그림을 받으려면 `bio_icons.kind` check 에 `anatomy` 추가(ALTER) 필요.
