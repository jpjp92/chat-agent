# PLAN_UI_PALETTE_261206 — 그라디언트 팔레트 적용 후보 (정리만)

> 작성: 2026-12-06 · 상태: **후보 정리(구현 안 함)** · 계기: 사용자가 그라디언트 10종을 외부 검토(GPT)에 맡긴 결과 · 경위: [DEV_261206](../logs/2026/12/DEV_261206.md) §2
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

## 4. 하지 않는 것 (지금)
- 구현·토큰 추가·테마 변경. 착수하면 Thinking Orb(Aurora 2색) 한 곳부터 시안 → 라이트/다크·동작 줄이기 확인 → 나머지 판단.
