# Physics: 물리 도해 (`json:diagram`)

인터랙티브 SVG 카드 4종 — 경사면·포물선·충돌·자유물체도. **LLM 은 물리량만 넘기고, 화살표 방향·길이·라벨 자리·결과값은 코드가 계산한다.**
AI 시안 5개 중 4개가 경사면 벡터 방향을 틀렸고(DEV_261103), canvas 시절에는 LLM 이 쓴 라벨 문자열을 키워드로 찾다가 "중력 (19.6 N)" 의 `N)` 을 수직항력으로 오인했다.

| 구성 | 위치 |
|------|------|
| 물리 계산 | `lib/physics/model.ts` — `incline` · `projectile` · `collision` · `freeBody` |
| 포물선 재생 시각 | `lib/physics/play.ts` — `playFrac`(경과 → 비행 비율, 착지에서 1)·`playDurationMs`(1초 = 1초, 상한 `PLAY_MAX_MS` 4 s 배속) |
| 화면 배치(라벨 후보 탐색·viewBox) | `lib/physics/*-scene.ts`, 공용 `layout.ts` |
| 형식 판정·범위 | `lib/physics/params.ts` — `normalizePhysics` |
| 렌더러 | `components/PhysicsDiagram.tsx` (Tailwind, `dark:`, ko·en·es·fr — 키 누락은 타입 검사가 잡는다. 소수점은 언어와 무관하게 `.`) |
| PNG 저장 | `components/physics-export.ts` — 카드 SVG 복제 + 계산된 색을 속성으로 옮김 + 제목·조건 줄, 2배 래스터. 파일명 `physics-inclined-plane-30deg-2kg.png` 식 |
| 분기 | 블록 목록 `lib/chat-blocks.ts`·추출 `lib/message-parts.ts`, 렌더 표 `components/chat-message/CardPart.tsx` — 판정 통과는 SVG, 실패(옛 형식)는 `LegacyDiagramNotice` 안내 |
| 프롬프트 | `server/agent/prompt.ts` `diagram` 조각 — physics 의도일 때만 실린다 |
| 하니스 | `tests/test-physics-diagram.mts` — 방향 내적·수치 검산·라벨 겹침(경사면 672·포물선 600·충돌 324·자유물체도 288 장면)·재생 시각 6건 |
| 계획·경위 | [PLAN_PHYSICS_SVG_261103](../plans/PLAN_PHYSICS_SVG_261103.md) · [DEV_261103](../logs/2026/11/DEV_261103.md) · 시간 진행 [PLAN_PHYSICS_SIM_261205](../plans/PLAN_PHYSICS_SIM_261205.md) · [DEV_261206](../logs/2026/12/DEV_261206.md) §3·§4 |

canvas 렌더러(`DiagramRenderer.tsx`)는 11-04 제거. 옛 형식(`forces` 최상위 · `before/after` · `launchAngle`) 블록은 "같은 질문을 다시 하면 새 도해로" 안내 카드로 보인다(운영 잔량 11건).

---

## 의도 분류

`physics` 의도일 때만 도해 프롬프트가 실린다. 라우터 정의: "show a physics diagram or simulation — forces on an object (free-body, inclined plane), projectile, collision, …". 설명만 원하면 `general`, **설명을 그림과 함께** 원하면 `physics`([REF_ROUTER_LABELS](REF_ROUTER_LABELS.md) 규칙 3).

---

## 스키마

공통: `{ "type": …, "title": 15자 안팎, "parameters": { … } }`. 카드 부제에 조건(각도·질량 등)이 표시되므로 제목은 짧게.

### inclined_plane — 경사면

```json
{ "type": "inclined_plane", "title": "경사면 운동", "parameters": { "angleDeg": 30, "massKg": 2, "mu": 0.2 } }
```

- `angleDeg` 5~60 (밖은 잘린다 — 라벨 배치를 검증한 범위), `massKg` 문제 값 그대로(0.1~10000), `mu` 0~1. **마찰 없는 경사면은 `mu` 생략**(0 을 넣으면 마찰 슬라이더가 생긴다).
- 오른쪽이 높은 경사면. 탭 "작용하는 힘"(mg·N·f) / "중력 성분 분해"(mg sinθ·mg cosθ). 정지·미끄러짐 판정(μs=μk 단순화).

### projectile — 포물선

```json
{ "type": "projectile", "title": "포물선 운동", "parameters": { "launchDeg": 45, "speed": 20 } }
```

- `launchDeg` 10~80, `speed` 문제 값 그대로(1~200 m/s).
- 가로·세로 같은 축척, 시간 슬라이더, θ 호·v₀ 화살표, H 치수선(발사점 왼쪽), 비행 시간·최고 높이·사거리.
- **재생 ▶/❚❚**(포물선만, 12-06): 시간 슬라이더 오른쪽 원형 버튼. 실시간(1초 = 1초), 비행이 길면 4초 안에 끝나게 배속, 착지에서 멈추고 ▶ 로 돌아온다.

| 조작 | 동작 |
|---|---|
| 처음·초기화 뒤·착지 뒤 ▶ | 발사부터(카드가 처음 보여 주는 궤적 한가운데 0.5 에서 시작하지 않는다) |
| 재생 중 시간 슬라이더 | 일시정지하고 그 시각으로 → 다시 ▶ 는 **그 자리부터** |
| 재생 중 발사각·속력 변경 | 멈추고 처음으로 |
| 멈춘 상태에서 발사각·속력 변경 | 시각 유지(공이 출발점으로 튀지 않게 — 계획과 다른 점) |
| 초기화 ↺ | 재생도 멈춘다 |
| (12-20) 재생 규칙은 공통 훅 | `components/sim/useSimClock.ts`(`lib/simclock.ts` `clockAt`)·`PlaybackButton` — 경사면·충돌 재생이 같은 걸 쓴다 |
| 동작 줄이기(`prefers-reduced-motion`) | ▶ 가 착지 순간으로 바로 |

  버튼 이름이 재생/일시정지로 바뀌므로 `aria-pressed` 는 두지 않는다(겹쳐 읽힘). 넓은 화면은 발사각·속력 2칸 + 시간·재생 한 줄, 폰은 1칸. 다른 카드에는 재생이 없다 — 프롬프트도 "only projectile has play" 로 없는 기능 안내를 막는다.

### collision — 1차원 충돌

```json
{ "type": "collision", "title": "완전비탄성 충돌", "parameters": { "m1": 2, "v1": 3, "m2": 1, "v2": 0, "kind": "perfectly_inelastic" } }
```

- 1 이 왼쪽, + 가 오른쪽(왼쪽으로 가면 음수). `kind`: `elastic` | `inelastic` | `perfectly_inelastic`. `e`(반발계수 0~1)는 `inelastic` 이고 문제에 있을 때만.
- 충돌 후 속도는 운동량 보존 + 반발계수로 렌더러가 계산. 서로 다가가지 않으면 "충돌하지 않음".

### free_body — 자유물체도

```json
{
  "type": "free_body", "title": "물에 뜬 공",
  "parameters": {
    "object": { "shape": "circle", "label": "공" },
    "forces": [
      { "kind": "gravity", "angleDeg": 270, "magnitudeN": 4.91 },
      { "kind": "buoyancy", "angleDeg": 90, "magnitudeN": 4.91 }
    ]
  }
}
```

- `kind`: `gravity`·`normal`·`friction`·`tension`·`buoyancy`·`drag`·`applied`·`spring`·`other` → 기호 mg·N·f·T·F_b·D·F·F_s. `label` 은 `other` 만(6자).
- `angleDeg`: 0 = 오른쪽, 90 = 위(물리 표준). `magnitudeN` 은 **전부 주거나 전부 생략** — 전부 있을 때만 알짜힘 계산(합의 0.5% 미만은 평형). 없으면 같은 길이 + 각주.
- 힘 1~8개. 같은 방향(±8°) 화살표는 옆으로 비켜 그린다.
- 화살표는 물체 가운데서 나가되 물체 밖 길이만 크기에 비례(경사면 밖 최소 14px — 화살촉 길이, 자유물체도 24px). 작은 힘이 상자에 묻히지 않게.
- 초기화 ↺ 없음(12-20) — 조절할 값이 없고, 화살표 강조는 다시 누르면·알짜힘은 체크를 풀면 꺼진다. 화살표를 눌러도 포커스 사각형·iOS 탭 상자 없음(Tab 이동 때만 주황 테두리, 다른 카드 화살표도 같음).
- 수직항력이 있으면 마찰 방향은 코드가 바로잡는다(면 방향, 다른 힘이 면을 따라 미는 쪽의 반대 — `fixFrictionDirection`). 경사면 위 물체는 `inclined_plane` 으로.

---

## 예시 쿼리

복사해 넣기 쉽게 그룹별로. "기대" 의 수치는 손계산과 맞춘 값(g = 9.81). 의도 실측 세트는 `tests/manual/router-cases.mts` 의 `ROUTER_VISUAL_EXPLAIN`·`ROUTER_PHYSICS_CONCEPTS`(`probe-router-gpt.mts --set=visual|concepts`).

### A. 카드 — 값이 주어진 문제

| 질문 | 기대 |
|------|------|
| 경사각 30도 빗면에서 마찰계수 0.2인 2kg 물체에 작용하는 힘 그려줘 | 경사면 카드 · a 3.21 m/s², f 는 빗면 위쪽 |
| 경사각 10도, 마찰계수 0.5, 5kg 물체는 미끄러질까? | 예/아니오여도 도해 · 정지(a 0) |
| 마찰 없는 37도 경사면 위 물체의 힘 분석해줘 | a 5.90 · μ 슬라이더·f 없음 |
| 100kg 물체가 30도 경사면에 있을 때 힘 그려줘 | mg 981.00 N(질량은 자르지 않음) |
| 초속 20m/s, 발사각 60도 포물선 운동 그려줘 | T 3.53 · H 15.29 · R 35.31 |
| 초속 60m/s, 발사각 45도 포물선 운동 그려줘 | R 366.97 · H 91.74 · 속도 화살표 길이 상한 |
| 10도로 낮게 던진 공의 궤적 보여줘 | 속력은 LLM 이 고르고 밝힘 · v₀ 라벨이 화살표 끝 |
| 2kg 공이 3m/s로 정지한 1kg 공과 완전비탄성 충돌하는 상황 그려줘 | 함께 +2.00 m/s · 손실 3.00 J |
| 질량이 같은 두 공의 탄성 충돌, 하나는 4m/s 다른 하나는 정지 | 0 · +4.00 m/s · 손실 0 |
| 5kg 물체가 2m/s, 1kg 물체가 반대 방향 6m/s, 반발계수 0.5로 충돌 | 0 · +4.00 m/s · 손실 20.00 J |
| 물에 뜬 공에 작용하는 힘 그려줘 | 자유물체도 · 평형(알짜힘 0) |
| 10kg 상자를 40N으로 수평으로 밀고 마찰계수 0.3일 때 자유물체도 그려줘 | ΣF 10.57 N 오른쪽 · 지표 힘 4개 전부 |
| 천장에 줄로 매달린 추에 작용하는 힘 | 크기 없으면 같은 길이 + 주황 경고, 가정했으면 평형 |

### B. 카드 — 값 없는 일반 요청

LLM 이 교과서 첫 예제 값을 고르고 본문 한 문장으로 밝힌다. 본문은 카드에 실제 있는 조작만 말해야 한다(자유물체도는 슬라이더 없음, 충돌은 종류 변경 없음).

| 질문 | 기대 |
|------|------|
| 경사면 위 물체 힘 그려줘 | 경사면 카드 · 예: 30°·2kg·μ0.2 가정 |
| 포물선 운동 보여줘 | 포물선 카드 · 예: 45°·20 m/s |
| 충돌 시각화해줘 | 충돌 카드 · 예: 2kg·3m/s → 정지 1kg |
| 자유물체도 보여줘 | 자유물체도 · 예: 수평면 위 1kg(mg·N) |
| (경사면 답 뒤에) 자유물체도 보여줘 | 경사면 카드, 또는 자유물체도라면 f 가 빗면 위쪽·ΣF 6.41 N(코드가 마찰 방향 보정) |

### C. 설명 + 그림 → physics 카드

| 질문 | 기대 |
|------|------|
| 경사면에서 물체가 미끄러지는 원리를 그림과 수식으로 쉽게 설명해줘 | 경사면 카드(11-04 전엔 general → ASCII) |
| 뉴턴 제2법칙을 그림으로 설명해줘 | 자유물체도 · 질량 가정 명시 |
| 작용 반작용을 그림으로 보여줘 | 자유물체도 |
| 운동량 보존을 시각화해서 보여줘 | 충돌 카드 |

### D. 개념·계산 → general 텍스트

| 질문 | 기대 |
|------|------|
| 뉴턴 제2법칙이 뭐야? · 관성이 뭔지 쉽게 설명해줘 · 운동량 보존 법칙 설명해줘 | 텍스트(그림 없음) |
| 경사면에서 물체가 왜 미끄러져? · 마찰력은 왜 생겨? | 텍스트 |
| 왜 무거운 물체와 가벼운 물체가 동시에 떨어져? · 하늘은 왜 파래? | 텍스트 |
| 10m 높이에서 떨어뜨린 공이 땅에 닿는 시간은? | 텍스트 계산 1.43 s(physics 로 가면 카드도 허용) |
| 시속 72km로 달리던 차가 5초 만에 멈추면 가속도는? | 텍스트 계산 −4 m/s² |
| 전기회로 옴의 법칙 설명해줘 · 양자역학 불확정성 원리 쉽게 알려줘 | 텍스트 |

### E. 카드 없는 주제 (현재 한계)

physics 의도지만 맞는 카드가 없다 — 차트·근사 도해·텍스트로 답하고 본문이 한계를 밝히면 정상.

| 질문 | 현재 응답 | 남은 일 |
|------|-----------|---------|
| 단진자 운동 시뮬레이션 보여줘 | 자유물체도(T·mg) 근사 + "실제 시뮬레이션은…" | 단순조화운동 카드(1순위) |
| 용수철 진동 그래프 그려줘 | 힘–변위 차트 | 직선이 곡선 보간으로 물결 |
| 등속 원운동 구심력 그림으로 설명해줘 | 자유물체도 `other` "구심력" | 원운동 카드 |
| 수평으로 던진 공의 궤적 그려줘 | 포물선 카드 근사(발사각 하한 10°) | 발사 높이 `heightM` |
| 자유낙하 속도-시간 그래프 보여줘 | 차트 | — |

### F. 화면·내보내기

- 영어: `Draw projectile motion at 45 degrees, 20 m/s` → 영어 카드, 저장 버튼 "Save image", "Assumptions" 줄
- 스페인어: `Dibuja las fuerzas sobre un bloque de 2 kg en un plano inclinado de 30° con μ = 0.2` → "Fuerzas"·"Ángulo θ"·"Restablecer"
- 프랑스어: `Montre une collision parfaitement inélastique entre 2 kg à 3 m/s et 1 kg au repos` → "Avant/Après"·"Réinitialiser"
- 풀이 요청: `경사각 30도 마찰계수 0.2 2kg 물체 가속도 풀이 과정까지 보여줘` → 카드 + 본문 단계별 풀이(예외 규칙)
- 경사면 카드에서 경사각 45° 로 바꾸고 저장 → `physics-inclined-plane-45deg-2kg.png`, 그림·제목 줄이 45°
- 화살표 하나 선택 후 저장 → 나머지 흐린 채로 저장 · 라이트/다크 각각 테마 색
- 모바일(iPhone 폭): 축약 라벨(`mg∥`·`H`·`R`), 슬라이더 한 줄씩·칸 정렬, 지표 2×2, 헤더 제목과 저장 아이콘 겹침 없음
- 포물선 재생: 위 조작 표 그대로 · 폰에서 끊김(프레임마다 장면 전체 재계산 — 끊기면 공·화살표만 따로 그리게 나눈다, 계획 §3) · 수동 확인 남은 항목은 DEV_261206 §5

카드 헤더: 제목 · 조건 줄(슬라이더 값과 동기) · 우측 다운로드(PNG). 계산 가정(g·공기저항·마찰 모델·축척)은 하단 각주가 아니라 "계산 및 해석" 안. 자유물체도 크기 없음 경고만 카드에 남긴다(화살표 길이가 크기가 아님을 알려야 해서).

---

## 답변 본문 규칙 (프롬프트)

값이 빠진 요청("경사면 그려줘")은 LLM 이 교과서 첫 예제 수준의 값을 직접 골라 구성하고, 가정한 값을 본문 한 문장으로 밝힌다(코드에 기본값을 고정하지 않는다). 카드가 값·계산을 보여 주므로 본문은 결론과 핵심 식 하나만. 숫자를 쓰면 g = 9.81(카드와 일치). 수치 조건이 있는 예/아니오 질문에도 도해를 붙인다.
