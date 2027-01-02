# Biology-Viz: Test Prompt Guide

Reference prompts for testing the `json:bio` renderer (NGL Viewer for 3D PDB, sequence viewer for 1D).
Biological processes (action potential …) use `json:biosim` — see [the section at the end](#jsonbiosim--생물-과정-시뮬레이션-2026-12-04).

---

## Renderer Schema

### 3D Protein Structure (PDB) — preferred

```json
{
  "type": "pdb",
  "title": "Crambin",
  "data": {
    "pdbId": "1CRN",
    "name": "Crambin"
  }
}
```

### 1D Sequence Viewer

```json
{
  "type": "sequence",
  "title": "Insulin A",
  "data": {
    "sequence": "GIVEQCCTSICSLYQLENYCN",
    "name": "Human Insulin A Chain",
    "highlights": [
      { "start": 1, "end": 5, "label": "Active Site", "color": "#f87171" }
    ]
  }
}
```

> Rule: Always prefer `pdb` over `sequence` unless user explicitly asks for sequence view.

---

## 1. Protein 3D Structure

- "헤모글로빈 3D 구조 보여줘"
- "인슐린 단백질 구조 시각화해줘"
- "DNA 폴리머라아제 구조 보여줘"
- "리소자임 3D 구조"
- "콜라겐 단백질 구조 알려줘"

## 2. Enzyme

- "트립신 효소 구조"
- "아밀라아제 3D 구조 보여줘"
- "ATP 합성효소 시각화"
- "카탈라아제 구조"

## 3. DNA / RNA

- "DNA 이중나선 구조 보여줘" — PDB ID: 1BNA (B-form DNA)
- "tRNA 구조 시각화"
- "리보솜 구조" — PDB ID: 4V9D

## 4. Sequence Viewer

- "인슐린 A 체인의 아미노산 서열 보여줘"
- "헤모글로빈 알파 체인 서열에서 활성 부위 표시해줘"

## 5. Disease-related

- "알츠하이머와 관련된 아밀로이드 베타 구조 보여줘" — PDB: 5OQV
- "코로나바이러스 스파이크 단백질 구조" — PDB: 6VXX
- "낫 모양 적혈구 관련 헤모글로빈 S 구조"

---

## Tips

- **NGL Viewer**: Cartoon 표현, 체인별 색상 자동
- **모바일 툴팁**: 잔류기 정보는 탭 시 하단 패널로 표시
- **PDB ID 조회**: RCSB PDB (https://www.rcsb.org) 에서 확인 가능
- **autoView**: 렌더링 후 600ms 딜레이로 카메라 자동 조정
- **WebGL**: 탭 전환 시 context 자동 해제/재생성

---

## json:biosim — 생물 과정 시뮬레이션 (2026-12-04, 2027-01-02 type 4개)

`json:bio` 는 분자(PDB·서열), `json:biosim` 은 모형으로 계산하는 과정. LLM 은 `type`·`parameters` 만 내고 숫자는 렌더러가 계산한다. 계획: [PLAN_BIO_DIAGRAM_261129](../plans/viz/PLAN_BIO_DIAGRAM_261129.md) §6 · 2단계 [PLAN_BIOSIM_POPGEN_261213](../plans/viz/PLAN_BIOSIM_POPGEN_261213.md).

구현된 type(`BIOSIM_TYPES`): `hodgkin-huxley` · `hardy-weinberg` · `selection` · `lotka-volterra`. 라우팅: 집단유전 모형(HW 유전자형·보인자 빈도, 관찰 수 평형 검정, 한 유전자 선택)은 보여 달라는 말이 없어도 `biology`(카드가 계산값을 보여 준다), 한 가족 안의 유전(교배·자녀 형질 확률)은 `general` — [REF_ROUTER_LABELS](REF_ROUTER_LABELS.md).

| 단계 | 파일 |
|---|---|
| 프롬프트 조각 | `server/agent/prompt.ts` `biosim` (생물 의도에만 — `biology: ['bio','biosim','smiles']`) |
| 형식 판정 | `lib/biosim/params.ts` `normalizeBioSim` — 모르는 type 은 null(그리지 않음), 숫자는 범위로 자름 |
| 계산 | `lib/biosim/hodgkin-huxley.ts` · `hardy-weinberg.ts` · `selection.ts` · `lotka-volterra.ts` |
| 렌더러 | `components/BioSimRenderer.tsx` — 공통 블록 틀(제목·요약 숫자 3칸·그림·조작·계산 근거) |
| 하니스 | `tests/test-biosim.mts` — HH 수치·관찰 시간 동기화·카드 상한 상수와 프롬프트 대조·**규칙 표 15개**(웹 테스트·실측에서 깨졌던 행동마다 핵심어)·biosim 조각 4,200자 상한(지금 type 4개 3,933자, 덧대기 누적 방지 — 넘으면 압축부터)·HW·선택 계산 검산 |
| 실측 | `tests/manual/probe-biosim-generation.mts`(실호출 A/B — 기준 커밋 vs 작업 트리 조각, 두 조각이 같으면 멈춤, `BIOSIM_CASES`·`BIOSIM_MODEL=gemini-…`) · `tests/manual/audit-biosim-blocks.mjs [시작 ISO]`(호출 0 — DB 에 저장된 블록의 type·매개변수만) · `tests/manual/probe-biosim-popgen.mts`(HW·선택 4모델, `POPGEN_ROUTER=1` 이면 라우터만) |

### hodgkin-huxley
```json:biosim
{ "type": "hodgkin-huxley", "title": "활동전위와 이온 통로", "parameters": { "I": 10, "start": 5, "dur": 1, "T": 30, "ttx": false } }
```
- `I` 0–60 µA/cm² · `start` 0–20 ms · `dur` 0.1–50 ms · `T` 10–100 ms(자극 뒤 10 ms 는 자동 확보) · `ttx` true 만.
- HH(1952) 표준 매개변수, 휴지 −65 mV, 오일러 dt 0.01 ms, 그림 표본 0.05 ms. 기본값에서 정점 +39 mV · 최저 −76 mV · 1회.
- 조작: 자극 전류·자극 길이 슬라이더, TTX 체크, 카드별 초기화. 시작 시각·총 시간은 JSON 값 고정(슬라이더 없음).
- **관찰 시간 자동 확장**(`withObserveTime`, 처음 입력·슬라이더 공용): `T ≥ start + dur + 10`(상한 100) — 자극 길이를 늘려도 재분극까지 보인다. 그래서 비교 카드끼리 시간 축 길이가 다를 수 있다(의도).
- 카드가 보여 주는 것: Vm·gNa·gK 시간 곡선 + 요약 숫자(정점·최저·발화 수). 특정 시점 값 읽기는 없다. 매개변수 JSON 보기는 12-05 제거.
- **기본은 카드 하나.** 사용자가 비교할 조건을 나열할 때만 조건마다 블록 하나, 제목에 조건 이름 — 한 카드 안 겹쳐 그리기(Compare 모드)는 아직 없음.
- **카드 상한 3 — 화면에서 건다**(`MAX_BIOSIM_CARDS`, `lib/biosim/params.ts`): 프롬프트의 "최대 3"은 GPT 에서 지켜지지 않아(전류 4조건 3/5·2/5 실패, Gemini 는 지킴) `ChatMessage` 가 4번째 자리에 한 줄 안내(4개 언어)를 두고 이후 블록은 그리지 않는다.
- 본문(프롬프트 TEXT): 카드가 HH 로 계산했다고 말하고 정점·발화 수 같은 값은 쓰지 않는다(카드 숫자를 보라), "계산할 수 없다" 금지, 모든 카드의 총 시간을 한 값으로 단정 금지, 블록 이름(`json:biosim`) 대신 "카드". 카드 사용법만 물으면 새 블록 없이 설명.
- 미구현 과정(유전적 부동·피셔 성비·보상 회로 등): type 을 지어내지 않고 "아직 지원하지 않는다" + 글 설명 — ASCII 그림·지어낸 데이터 금지, 이름 붙은 모형은 그 모형의 기전으로. 경위: DEV_261204 §7~12, DEV_261205 §3~4.

테스트 프롬프트: "활동전위가 생길 때 나트륨·칼륨 통로는 어떻게 움직여?", "TTX 를 처리하면 활동전위가 어떻게 돼?", "자극을 길게 주면 뉴런이 어떻게 발화해?"

### lotka-volterra
```json:biosim
{ "type": "lotka-volterra", "title": "토끼와 여우의 개체수", "parameters": { "prey0": 10, "pred0": 5, "preyName": "토끼", "predName": "여우" } }
```
- `prey0`·`pred0` 처음 개체수 · `preyName`·`predName` 표시 이름(12자) · `growth` r · `predation` a · `conversion` e · `death` m · `T` 그리는 시간(없으면 주기 약 3번, 상한 약 20번).
- 계수는 사용자가 줄 때만 받는다. 없으면 평균이 처음 개체수의 2배가 되게 정하고, 처음 값이 평균에서 100배 넘게 떨어지면 `predation`·`conversion` 을 다시 정한다.
- 그림: 먹이·포식자 두 칸(눈금 따로, 시간축 공유), 점선 = 평균, 세로 점선 = 먹이가 가장 많은 때. 슬라이더 r·a·m. 본문은 주기·최댓값·평균을 적지 않는다.
- 설계·범위: [PLAN_BIOSIM_PREDPREY_270102](../plans/viz/PLAN_BIOSIM_PREDPREY_270102.md).

테스트 프롬프트: "토끼와 여우 개체수가 어떻게 변하는지 시뮬레이션 보여줘"

### hardy-weinberg
```json:biosim
{ "type": "hardy-weinberg", "title": "열성 유전병 1만 명 중 1명", "parameters": { "q2": 0.0001 } }
```
- 입력은 하나만(우선순위 `observed` > `p` > `q2`): `p` = A 빈도(0.001–0.999, 소수 넷째 자리) · `q2` = 열성 표현형 aa 빈도(p = 1 − √q2) · `observed: {AA, Aa, aa}` 개체 수(→ p̂ = (2AA + Aa)/2N, 합 0 이면 관찰 모드 아님).
- 평형 모드: 지표 AA·Aa·aa 비율(1% 미만은 유효숫자 2자리 — 0.010%), 100명 격자(최대 나머지 반올림으로 합 100) + p²·2pq·q² 곡선·현재 p 커서, **p 슬라이더**.
- 관찰 모드: 지표 p̂·χ²(자유도 1)·p 값(erfc(√(χ²/2))), 유전자형별 관찰(채움)·기대(점선) 막대 + 곡선, 판정 한 줄(p < 0.05 "평형에서 벗어남"), 기대 수 5 미만 칸이 있으면 계산 근거에 경고. 슬라이더 없음.
- 본문: p·q·p²·2pq·q² 산수는 블록과 같은 값으로 써도 됨(보인자 = 2pq), χ²·p 값은 카드에 맡김. 숫자만 묻는 질문에도 풀이와 함께 카드.

### selection
```json:biosim
{ "type": "selection", "title": "해로운 열성 대립유전자", "parameters": { "p0": 0.1, "fitness": { "AA": 1, "Aa": 1, "aa": 0.8 }, "generations": 100 } }
```
- 한 유전자 생존 선택, 무한 집단(부동·돌연변이·이동 없음): p' = (p²·w_AA + pq·w_Aa) / w̄. 적합도는 최댓값 1 로 정규화(0.001 눈금 — 0.995 같은 약한 선택 보존), 셋 다 0 이면 기본값, `generations` 10–1000(기본 100).
- 판정: 중립(셋 같음) · 방향성(이형접합이 사이 — 유리한 쪽 고정, 99% 도달 세대) · 초우성(이형접합 최대 — 안정 p* = (w_Aa − w_aa)/(2w_Aa − w_AA − w_aa)) · 저우성(이형접합 최소 — 불안정 p*, 시작점이 p* 위면 A·아래면 a 고정).
- 카드: 지표 마지막 세대 A 빈도·결과·평균 적합도 w̄, 세대별 p(A)·q(a) 곡선 + p* 점선(불안정은 점점선), **처음 빈도·적합도 3개 슬라이더**.
- 본문: 방향(어느 대립유전자가 느는지, 안정 공존, 불안정 갈림)만, 세대 수·특정 세대 빈도는 쓰지 않음(카드가 보여 줌).
- 실측(12-13): 선택 카드 8/8·매개변수 질문과 일치. HW 는 라우터 정의 보강 뒤 의도 24/24·카드 21/24(시각화 요청 12/12, 계산형 9/12 — luna 가 가끔 글로만) — [DEV_261213 §11](../logs/2026/12/DEV_261213.md).

테스트 프롬프트(2단계): "하디-바인베르크에서 A 빈도가 0.3이면 유전자형 빈도는?", "열성 유전병이 1만 명 중 1명이면 보인자 비율은?", "MM 298명, MN 489명, NN 213명이 관찰됐어. 평형인지 검정해줘", "해로운 열성 대립유전자가 자연선택으로 어떻게 줄어드는지 보여줘", "겸상적혈구처럼 이형접합이 유리하면 빈도가 어떻게 유지돼?"
