# PLAN_BIOSIM_ORGAN_261213 — 생물 시뮬레이터: 기관계 재생 카드(심장 주기부터)

> 작성: 2026-12-13 · 상태: **기획 — 보류(생물 2단계 뒤)**(§7 결정 12-13) · 계기: 외부 정리안(GPT, 12-13) "11개 기관계 시뮬레이터 + 공통 재생 엔진", 심장 주기 재생 POC 화면
> 관련: [PLAN_BIO_DIAGRAM_261129](PLAN_BIO_DIAGRAM_261129.md)(json:biosim 구조·12-04 결정, 2차 시안의 `cardiac-cycle` 메모) · [PLAN_PHYSICS_SIM_261205](PLAN_PHYSICS_SIM_261205.md)(포물선 재생) · [PLAN_MATHPLOT_261213](PLAN_MATHPLOT_261213.md)(접는 "설정" 패턴)

## 1. 결론
- **방향은 받아들인다**: 시간축 재생(재생·일시정지·시간 이동·배속·반복) + `stateAt(t, params)` 순수 함수 + LLM 은 type·초기 매개변수만. 12-04 결정(`json:biosim` + `type`)과 같은 길이라 **새 블록을 만들지 않는다.**
- **11개를 한꺼번에 계획하지 않는다.** 계산으로 검증할 수 있는 모형이 있는 기관계부터 하나씩: **심장 주기(`cardiac-cycle`) 1개로 시작**, 결과를 보고 다음을 정한다.
- 공통 재생 엔진은 **두 번째 사용처가 생길 때 뽑는다** — 지금 재생 루프는 포물선 카드 안(`PhysicsDiagram.tsx` `ProjectileView`, `lib/physics/play.ts`)에만 있다. 심장 주기를 만들면서 훅·컨트롤로 떼어 내고 포물선이 그것을 쓰게 바꾼다(동작 불변, 하니스로 확인).
- 3D 장기 모델(GLB)·외부 사진은 **하지 않는다**(§6).

## 2. 현재 상태 (dev `da61603` 기준 코드 확인)

| 항목 | 지금 | 정리안이 전제한 것 |
|---|---|---|
| `json:biosim` type | `hodgkin-huxley` 하나(`lib/biosim/params.ts` `BIOSIM_TYPES`) | 11개 기관계 |
| 생물 카드 조작 | HH: 슬라이더(I·자극 길이)·TTX, 계산 결과를 한 번에 그림 — **재생 없음** | 재생 UX 공유 |
| 재생 루프 | 포물선만: rAF·`playFrac`(실시간, 상한 4 s)·동작 줄이기면 끝으로 — **배속·반복·시간 이동 슬라이더 없음**(시간 슬라이더는 있음) | `SimulationClock`(time·playing·speed·duration·loop) |
| 프롬프트 | biosim 조각: "the ONLY type is hodgkin-huxley… never invent another type" | type 추가마다 SUPPORTED·하니스 대조 |
| 할 일 순서 | TODO 「생물 2단계」 = `selection`·`hardy-weinberg` → 3단계 `fisher-sex-ratio`·`lotka-volterra` | 기관계 Phase 1 = 심장·호흡·시냅스 |

→ 정리안을 따르면 **TODO 의 생물 2단계(개체군 유전)와 순서가 겹친다** — 결정 §7-①.

## 3. 정리안 검토

| 항목 | 판단 |
|---|---|
| 기관계마다 대표 시뮬레이터 1개, 공통 카드 틀 | 채택(틀만). 12-04 의 "설명 + 그림 + 조작 1~3개" 공통 틀과 같다 |
| 공통 Clock + `getStateAtTime(time, params)` 결정론 계산 | 채택. 재생·슬라이더·초기화가 같은 함수를 부른다 — 물리·mathplot 원칙 그대로 |
| 심장 4단계 상태표(방실판막·반월판막·용적·혈류) | 채택 — 이 표가 애니메이션의 기준이자 하니스 대조표 |
| 72 bpm 에서 375/83/292/83 ms | 합 833 ms 맞음. 그러나 **심박수에 비례해 모든 단계를 줄이면 틀린다** — 빨라지면 주로 이완기가 짧아진다. 박출 시간은 Weissler 회귀식(LVET ≈ 413 − 1.7·HR ms, 72 bpm → 291 ms) 같은 근거식으로, 등용적기는 거의 고정, 남은 시간이 충만기. **식·출처는 구현 전 원문 대조** |
| 심박출량 = HR × SV (72 × 70 mL = 5.04 L/min) | 채택 — 카드 지표는 이 계산값만 |
| Wiggers 그래프(좌심실압·대동맥압·용적) + 시간 커서 | 채택하되 **"모식도"** — 12-04 메모대로 교과서 기준 곡선 하나(출처 표기)를 시간 비율로 늘리고 줄인다. 시변 탄성 모형 계산은 P2. 모바일은 기본 접힘 |
| 혈류 입자: SVG path + `getPointAtLength`, 공통 clock 으로 동기 | 채택. 개별 타이머·CSS 애니메이션은 일시정지·배속 때 어긋나므로 쓰지 않는다 |
| 3D 심장(fab.com 모델)·Morph Target | **제외** — 상용 에셋 라이선스, 판막·방 분리·검수 비용. 교육 효과는 시간에 따른 과정이 정확한 쪽이 크다(정리안도 같은 말) |
| 기관계별 참고 사진(images.openai.com 링크) | **제외** — 외부 핫링크·라이선스(11-29 규칙: 사진 대신 우리 SVG) |
| 11개 기관계 Phase 1~3 | 계산 모형 유무로 다시 나눔(§4) |

## 4. 기관계 후보 — 계산할 것이 있는가

카드 수치가 **검산 가능한 식**에서 나오는지가 기준이다(입자가 움직이기만 하는 모식도는 본문 설명 + 정적 그림으로 충분할 때가 많다).

| 기관계 | 정리안 | 계산 근거(카드 숫자의 출처) | 판단 |
|---|---|---|---|
| 순환 | Cardiac Cycle | CO = HR·SV, 단계 시간(LVET 회귀식), 판막 상태표 | **1순위** |
| 호흡 | Respiratory Mechanics | 분당 환기량 = RR·TV, 폐포 환기량 = RR·(TV − 사강) | 2순위 후보 — 식이 단순·정확, 그림 쉬움 |
| 근육 | Sliding Filament | 근절 길이–장력 곡선(겹침 길이에서 기하학적으로) | 2순위 후보 |
| 비뇨 | Nephron | 여과량 = GFR·혈장 농도, 분획 재흡수 → 배설량 | 2순위 후보 |
| 내분비 | Glucose Regulation | Bergman 최소 모형(검증된 ODE) | 3순위 — 당뇨 조언처럼 읽힐 위험, "교육용·진단 아님" 표기 필수 |
| 신경 | 도파민 시냅스 | 정성적(정리안도 "농도 계산은 별도 모델") | 보류 — 11-29 계획의 `reward-raster`(PSTH 를 스파이크에서 셈)와 묶어 판단. HH 와 연결 |
| 소화·면역·골격·외피·생식 | 각 1개 | 대부분 정성적 단계 흐름 | 보류 — 모식도 수요가 확인되면 공통 "단계 흐름" 템플릿 1개로(기관계마다 카드 만들지 않음) |

## 5. 구현 (승인 시)

### 5-0. 공통 재생 떼어 내기 (동작 불변)
- `lib/simclock.ts`(순수): `clockAt(elapsedMs, {durationMs, speed, loop, from})` → 0~1 진행률. `playFrac` 를 이것으로 다시 쓴다(기존 하니스 6건 그대로 통과해야 함).
- `components/sim/useSimClock.ts`(rAF·일시정지·시간 이동·언마운트 정리·화면 밖이면 멈춤 `IntersectionObserver`·탭 숨김 멈춤·`prefers-reduced-motion`) + `PlaybackControls.tsx`(▶/❚❚·↺·배속 0.25/0.5/1×·반복, 4개 언어).
- 포물선 카드가 이 훅을 쓰게 바꾸고 PHY 회귀 TC(재생·이어 재생·발사각 중 정지·초기화·동작 줄이기)를 다시 본다.

### 5-1. `cardiac-cycle`
- 블록: `{"type":"cardiac-cycle","title":"…","parameters":{"hr":72,"sv":70}}` — 범위 HR 40~180 bpm, SV 30~120 mL(밖이면 자름).
- 계산 `lib/biosim/cardiac-cycle.ts`: `cardiacTimeline(hr)` → 단계별 시작·길이(합 = 60/HR), `cardiacStateAt(t, p)` → `{phase, valves{av, semilunar}, volumeFrac, contraction, flow}`, `cardiacMetrics(p)` → CO·주기·단계 시간. 용적은 EDV·ESV(= EDV − SV) 사이 보간.
- 카드 `BioSimRenderer` 에 `CardiacView`: 4방 단면 SVG(직접 그림, 좌우 색 구분·이름표 RA/LA/RV/LV), 판막 열림/닫힘, 혈류 입자(경로 4개), 단계 띠(4색, 현재 위치 커서) + 단계 설명 한 줄, 지표 3개(심박수·심박출량·주기), "설정"(HR·SV 슬라이더)·"주기 그래프"(Wiggers 모식도 + 커서) 둘 다 기본 접힘, "교육용 모식도" 표기.
- 프롬프트 biosim 조각: SUPPORTED 에 `cardiac-cycle` 한 줄(심장 주기·판막·심박출량), 예시 블록은 HH 하나 유지(토큰). 본문은 실제 있는 조작만 안내.
- 하니스 `test-biosim` 확장: 단계 합 = 60/HR, 단계 순서, 상태표 대조(충만=방실 열림·반월 닫힘, 등용적 2단계=둘 다 닫힘, 박출=반월 열림), 등용적기 용적 일정, CO = HR·SV, 범위 자르기, 모르는 type 거부, `BIOSIM_TYPES` ↔ 프롬프트 SUPPORTED 대조, `clockAt` 경계(배속·반복·from).
- 미리보기: `CardPreview` 표본(72·120 bpm), 데스크톱 다크·모바일 라이트 촬영.
- 실측(유료, 4모델): "심장 주기 설명해줘"·"심박수가 오르면 심장 주기가 어떻게 바뀌어?"(카드·매개변수) + 회귀 "활동전위 시뮬레이션"(HH 그대로)·"헤모글로빈 구조"(json:bio, biosim 없음) — 약 5턴 × 4모델, 약 $0.15.

## 6. 하지 않는 것
- 3D 장기(GLB·Three.js Morph Target), 외부 사진·상용 에셋, 기관계마다 다른 카드 UI, 매 프레임 LLM·API 호출, 새 블록 프로토콜(`json:sim` 등), 정량 혈류역학(시변 탄성) — P2 이후 별도 계획.

## 7. 결정할 것
1. **순서**: (A, 추천) 심장 주기 먼저 → 결과 보고 TODO 생물 2단계(`selection`·`hardy-weinberg`)와 다시 견줌 · (B) 생물 2단계 먼저, 기관계는 그 뒤. A 를 추천하는 이유: 재생 공통화가 물리 2단계(충돌 재생)에도 바로 쓰인다.
2. **심장 그림**: (A, 추천) 직접 그린 4방 단면 SVG(좌표 우리가 검수) · (B) NIH BioArt 등 공개 그림 바탕 + 좌표 — 판막·혈류 경로를 맞추기 어렵다.

### 결정 (사용자 12-13)
1. **B — 생물 2단계(`hardy-weinberg`·`selection`) 먼저**, 심장 주기는 그 뒤 → [PLAN_BIOSIM_POPGEN_261213](PLAN_BIOSIM_POPGEN_261213.md).
2. **A — 직접 그린 SVG** 로 먼저 시험.

## 8. 결과
(구현 뒤)
