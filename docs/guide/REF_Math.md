# REF_Math — 수학 의도·함수 그래프(json:mathplot)·수식 표시

> 현재 동작 참조. 계획·실측 경위: [PLAN_MATHPLOT_261213](../plans/viz/PLAN_MATHPLOT_261213.md) · [DEV_261213 §9](../logs/2026/12/DEV_261213.md)

## 의도 `math`

| 항목 | 내용 |
|---|---|
| 라우터 정의 | 수학 **그 자체**를 배우거나 푸는 것 — 개념·정리 설명, 문제 단계 풀이·검산, 함수 모양(일차~삼각, 계수에 따른 이동) |
| 아닌 것 | 실세계 수치·통계 차트 → `data_viz` · 생활 속 계산(더치페이·세금·단위·레시피) → `general` · 힘·운동 도해 → `physics` · **다른 과학 안에서 쓰는 공식**(유전자형·보인자 빈도, 반응량, 물리량)은 숫자만 물어도 그 과학 — 보여 달라면 그 시각 의도, 아니면 `general` |
| 렌더러 조각 | `INTENT_RENDERERS.math = ['mathplot']` (차트 조각 없음 — 함수는 늘 mathplot) |
| 검색 | 렌더러 의도라 꺼짐(`search-gate` `rendererIntents`) |
| 정책(`INTENT FOCUS: MATH`) | 한 줄에 한 단계(주어진 것 → 쓰는 규칙 → 단계와 이유 → 결과), 풀이·계산 답은 **`검산:` 줄**로 끝냄 · 그래프는 도움이 될 때 1장, 본문 숫자는 카드 식과 일치 · 매개변수 카드면 **슬라이더 이름 + 볼 것 한 문장** · 멀티턴은 앞 설명·카드에 이어서(같은 문자·표기, 바꾸라는 것만), 막히면 다른 방식으로, 학생 풀이는 첫 오류부터 |

## json:mathplot

LLM 은 **식·매개변수·보기 범위만** 낸다. 점 좌표는 앱이 계산한다(브라우저, 응답 지연 없음).

```json:mathplot
{ "title": "절대값 함수의 평행이동",
  "expressions": [{ "expr": "|x|", "label": "y = |x|" }, { "expr": "a|x - h| + k", "label": "y = a|x − h| + k" }],
  "params": [{ "name": "a", "value": 1, "min": -3, "max": 3, "step": 0.5 }, { "name": "h", "value": 2, "min": -5, "max": 5, "step": 1 }],
  "view": { "xMin": -6, "xMax": 6, "yMin": -6, "yMax": 6 } }
```

| 단계 | 파일 | 내용 |
|---|---|---|
| 파서 | `lib/mathplot/expr.ts` | 재귀 하강, **eval·new Function 없음**. 허용 함수·상수(`pi`·`e`)·변수만, 200자·깊이 32·노드 200 상한. 표기: `^`·`**`·`²³`, 암묵적 곱(`2x`·`2(x+1)`·`x(x+1)`), `|…|`, `π`·`√`, `sin x`·`sin^2 x`, `log(b, x)`. 음수의 홀수 분모 거듭제곱(`x^(1/3)`·`x^(2/3)`)은 실수값 |
| 정리 | `lib/mathplot/params.ts` `normalizeMathPlot` | 식 6·매개변수 4, `y =`·`f(x) =` 떼기, 못 읽는 식은 그 식만 이유와 함께, 매개변수 범위 보정, 삼각함수면 −2π~2π·π 눈금. view 폭 1e-3~1e6, **끝 좌표 ±1e6**(넘는 y 범위는 버리고 자동) |
| 표본 | `lib/mathplot/sample.ts` | 화면 폭 기준 점 ≤600, 값이 튀는 구간은 이분 탐색 12회로 끊김 판정(tan 점근선·1/x·floor 계단은 끊고 가파른 연속은 잇기). 자동 y 범위 2~98% 백분위 + 원점, ±1e6 안. 눈금 1·2·5×10ⁿ / π/2, **개수로 도는 루프·100개 상한**(아주 큰 좌표에서 멈추지 않게) |
| 구간 넓이(12-27) | `lib/mathplot/area.ts` | 선택 필드 `area: { of?, from, to }` — 곡선과 x축 사이를 칠하고 **정적분(부호 있음)·넓이** 를 보인다. 곡선이 `normpdf(x[, mu, sigma])` 하나면 **구간 확률**(이때만 끝에 `"inf"`·`"-inf"`). 적응형 가우스-크론로드 15점, 오차 1e-7·계산 6,000번 상한 — 발산·정의 안 됨은 숫자 없이 안내. 끝은 숫자나 식(`"pi/2"`·`"mu + sigma"`), 이상하면 칠만 빼고 그래프 유지. 축 아래는 주황, 양 끝 슬라이더는 접지 않음 |
| 카드 | `components/MathPlotRenderer.tsx` | SVG 축·격자·원점 O, 6색, 범례 눌러 숨김, 매개변수 슬라이더는 "그래프 설정" 접기(기본 닫힘)·초기화, y 범위는 처음 값 고정(슬라이더로 평행이동이 보이게), 못 읽는 식 안내, 4개 언어. 폭 640(폰 <640px 은 420) |
| 연결 | `lib/chat-blocks.ts` · `components/chat-message/CardPart.tsx` | 블록 목록 `BLOCK_TYPES.mathplot`(고정 폭), 렌더 표 `CARD_VIEWS.mathplot`(정규화 실패 시 안내) |
| 하니스 | `tests/test-mathplot.mts` | 값·표기·거부·한도·정리·끊김·y 범위·눈금·큰 좌표 종료·배선·구간 넓이(145건) |
| 실측 | `tests/manual/probe-mathplot.mts` | 4모델 — 의도·카드 통과·풀이 단계·검산·슬라이더 언급·회귀, `MATH_CASES`·`MATH_SHOW` |

## 수식 표시 보정 (`utils/mathNormalize.ts`)

렌더 체인: remark-gfm → remark-math(`singleDollarTextMath: false`) → rehype-katex. 표 분할이 수식 인식보다 먼저다.

- `escapeTableMathPipes` — **표 줄 안** `$$…$$` 의 이스케이프 안 된 `|` → `\vert `(절대값·`P(A|B)`·`\left|…\right|` 가 칸 구분자로 쪼개지던 것). 표 밖·코드 펜스·인라인 코드·닫히지 않은 `$$` 는 그대로.
- `splitInlineDisplayMath` — 줄 첫머리 `$$` 가 **다음 줄 이후에서** 닫힐 때만 쪼갠다. 같은 줄에서 닫히는 `$$식$$ 문장` 은 remark-math 가 이미 인라인으로 읽으므로 그대로.
- 하니스 `tests/test-math-normalize.mts`(실제 gfm 체인으로 칸 수 확인).

## 실측 요약(12-13)

- 4모델 10턴: 의도 32/32·카드 16/16·형식 거부 0. 풀이·검산은 gemini 가 지킴, luna 가 짧음 → 형식 지시 뒤 검산 gpt-6-luna 1/3→3/3 · gpt-5.6-luna 0/3→3/3, 슬라이더 언급 gpt-5.6-luna 1/6→4/6(gpt-6-luna 는 그대로 2/6).
- 알려진 한계: `\(…\)` 구분자 미지원, gpt-6-luna 답이 짧음(단계가 문단으로 묶임), 확대·이동·교점 표시는 Phase 2.

## 테스트 프롬프트

"y=|x-2|+1 그래프 그려줘" · "sin x 와 cos x 그래프를 비교해서 보여줘" · "y=a(x-h)^2+k 에서 a, h, k 가 바뀌면?" · "y=1/(x-1)+2 의 점근선과 그래프" · "x^2 - 4x + 3 = 0 풀어줘" · 표: "절대값 함수 y=|x| 를 표로 정리해줘"
