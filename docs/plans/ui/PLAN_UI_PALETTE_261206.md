# PLAN_UI_PALETTE_261206 — 그라디언트 팔레트 적용 후보 (정리만)

> 작성: 2026-12-06 · 갱신: 2026-12-07(외부 리디자인 가이드 대조·Thinking Orb 비교 시안) · 상태: **후보 정리(구현 안 함)** · 계기: 사용자가 그라디언트 10종을 외부 검토(GPT)에 맡긴 결과 · 경위: [DEV_261206](../../logs/2026/12/DEV_261206.md) §2
> 관련: [PLAN_UI_TRENDS_261009](PLAN_UI_TRENDS_261009.md)(UI 후보), [PLAN_MOTION_UX_261005](PLAN_MOTION_UX_261005.md)(Thinking Orb)

## 1. 검토 요지
- 10종: Horizon · Sorbet · Aurora · Blossom · Opal · Synthwave · Afterglow · Ember · Supernova · Riviera. 점수는 이미지에 대한 주관 평가(WCAG 대비 실측 아님).
- 색 조화 순위: **Opal > Aurora > Afterglow > Blossom**.
- 지금 다크 네이비 배경 + 보라 포인트에 맞추면 **주 = Aurora**(라일락·바이올렛·그린·민트 — AI·과학 시각화), **보조 = Opal**(살구·골드·라벤더·페리윙클 — 콘텐츠·교육 비주얼).
- Synthwave·Supernova·Ember 는 자극이 강해 상시 UI 엔 맞지 않음(특별 효과용). Blossom·Riviera 는 밝은 구간에서 흰 글씨 대비 부족 우려.

## 2. 적용 후보 (영역별)

| 영역 | 후보 | 방식 | 지금 코드 |
|---|---|---|---|
| Thinking Orb | Aurora | 보라 → 민트로 부드럽게 | `WaitingIndicator.tsx` — `thinking-orbs` 단색 `#a5b4fc` |
| AI 완료 상태 | Aurora | 작은 아이콘·강조선만 | — |
| 데이터 분석 결과 | Afterglow | KPI 강조·결과 헤더 | — |
| 교육용 일러스트 카드 | Opal | 카드 상단 이미지 배경 | — |
| 시뮬레이터·도해 카드 | **바꾸지 않음** | 기존 다크 UI 유지 | `BioSimRenderer`·`PhysicsDiagram` |

## 3. 지킬 것 (적용하게 되면)
- **데이터 색과 장식 색을 나눈다.** HH 의 Vm·gNa·gK, 물리 도해의 힘·속도 화살표처럼 변수마다 정해진 색은 그대로 — 그래프를 팔레트로 칠하면 변수 구분이 깨진다.
- 그라디언트는 오브·헤더·일러스트 같은 **작은 면적**에만. 본문·입력창·계산 카드 배경은 단색 유지.
- 밝은 노랑·민트·핑크 위에 흰 글씨 금지 — 적용 전 배경별 대비비율 측정.
- 4색 원본을 그대로 쓰지 말고 **2~3색 UI 토큰**으로 줄여 쓴다(원본은 에셋용으로 보관). 라이트·다크 둘 다 확인.

## 4. 외부 리디자인 가이드(GPT, 12-06) 대조 — 코드와 맞지 않는 전제
가이드는 "Aurora × Opal 토큰 → 사이드바·입력창·카드·BioSim 순 리디자인"(목업 이미지 다크·라이트 2장 첨부). 코드 대조 결과:

| 가이드 항목 | 실제 코드 | 판단 |
|---|---|---|
| 사이드바 하단 웨이브 제거 | 코드에 웨이브 없음(`wave` 0건) — 목업에만 있던 장식 | 할 일 없음 |
| P0 디자인 토큰부터 | CSS 색 변수 없음. 컴포넌트마다 Tailwind 클래스(`slate`·`indigo`·`primary`=Tailwind violet) 직접 | 토큰화 = 30여 파일 리팩터링, 화면 회귀 위험 큼 → 하지 않음 |
| AI 아바타 Aurora | 이미 그라디언트(`ChatMessage.tsx` 인디고→보라→바이올렛) | 끝색만 바꾸면 됨 |
| Thinking Orb Aurora | `WaitingIndicator.tsx` `color="#a5b4fc"` 단색 | 아래 §5 |
| 슬라이더 thumb 보라 | 이미 `accent-indigo-500` | 할 일 없음 |
| 물리 색(공 코랄·속도 파랑·중력 별색·궤적 보라) | 이미 공 `#e8963c`·속도 `#5aa9f0`·중력 `#2fb58a`·궤적 `#9b87f5`, 물리량별 고정 | 바꿀 이유 없음 |
| "평가 버튼 유지" | 앱에 평가(👍👎) 없음(음성·복사뿐) | 목업 보고 새로 만들지 않기 |

- 목업에만 있는 것(만들지 않음): HH KPI "≈2 ms"(스파이크 폭)·세 번째 슬라이더 "20 mS/cm²"·토글·그래프/막대/설정 탭, 휴지 −70 mV·4 ms 정점 곡선(우리 계산은 −65 mV·자극 5 ms).
- 대비: Aurora 그린 `#59D07F`·민트 `#A5FAD6` 는 흰 배경 글자색으로 대비 부족 → 채움·장식만, 글자는 어두운 색(라이트 라벨 끝색 `#17845A`).

## 5. Thinking Orb 색 — 라이브러리 범위와 비교 시안
- `thinking-orbs` 0.3.2: `color` 는 **단색 하나**(그 색으로 깊이 음영 유지), 그라디언트·다색 옵션 없음. `theme="auto"` 로 다크/라이트 음영 자동, 동작 줄이기면 정지 화면.
- 방법: **A 색만 교체**(한 줄) · B 감싼 요소에 CSS `hue-rotate` 애니메이션(바이올렛 ↔ 민트, 앱 재렌더 없음, 중간에 파랑을 지남, 동작 줄이기면 멈춤) · C 상태별 색(검색·작성 등 — 상태 연결이 함께 필요, PLAN_UI_TRENDS 단계형 상태와 겹침). 매 프레임 `color` 바꾸기는 재렌더 부담이라 제외.
- 비교 시안(Design 캔버스, 비공개): https://claude.ai/artifact/QxoUANZya5obcdtYNqJTSx — 앱과 같은 엔진(esbuild 로 엔진만 묶어 올림)·working·32px, 다크/라이트 전환. AS-IS(`#a5b4fc`, 아바타·라벨 인디고→보라) / **TO-BE A**(오브 Violet `#8558D7`·Lavender `#B88DEB`·Orchid `#EB84F8` 중 선택, 아바타 `#8558D7`→`#B88DEB`→`#59D07F`, 라벨 다크 `#B88DEB`→`#7EE0A8`·라이트 `#7A4FD0`→`#17845A`) / TO-BE B(A + 3.5 s 색 흐름).
- 추천: A — 바꾸는 곳 세 군데(`WaitingIndicator.tsx` 오브 색, `ChatMessage.tsx` 아바타, `ChatInput.tsx` 모델 라벨). 다크에서 Violet 이 어두우면 Lavender. 사용자 확인 뒤 결정.

## 6. 하지 않는 것 (지금)
- 구현·토큰 추가·테마 변경. 착수하면 Thinking Orb(Aurora 2색) 한 곳부터 시안 → 라이트/다크·동작 줄이기 확인 → 나머지 판단.
