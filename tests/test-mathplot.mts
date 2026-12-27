/**
 * 수학 그래프 계산 하니스 — `npx tsx tests/test-mathplot.mts`
 *
 * json:mathplot 의 수식 파서(허용 목록·eval 없음·상한)·평가값·블록 정리·곡선 끊기(tan·1/x·floor)·자동 범위·눈금(PLAN_MATHPLOT_261213 §4).
 * 네트워크·렌더 없음.
 */
import { readFileSync } from 'node:fs';
import { BLOCK_TYPES, FIXED_CARD_RE } from '../lib/chat-blocks';
import { EXPR_LIMITS, MathExprError, evaluate, parseExpr } from '../lib/mathplot/expr';
import { normalizeMathPlot, stripLhs } from '../lib/mathplot/params';
import { areaSegments, areaValue, boundSlider, fmtBound, fmtPercent, fmtProb, fmtValue, integrate, normalYRange, probLabel, withAxis } from '../lib/mathplot/area';
import { findExtrema, findRoots, fmtCoord, fmtPoint, horizontalAsymptotes, keyPoints, pointCount, verticalAsymptotes } from '../lib/mathplot/points';
import { autoYRange, niceTicks, piLabel, piTicks, sampleCurve, tickLabels } from '../lib/mathplot/sample';
import { ZOOM_STEP, canZoom, homeFocus, panWin, zoomFocus, zoomWin, type Win } from '../lib/mathplot/zoom';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const val = (src: string, x: number, scope: Record<string, number> = {}, vars = ['x', ...Object.keys(scope)]) => evaluate(parseExpr(src, vars), { ...scope, x });

// 1. 값 — 모델이 쓰는 여러 표기가 같은 값
for (const [src, x, want] of [
    ['abs(x)', -3, 3], ['|x|', -3, 3], ['|x-2|+1', 0, 3], ['-|x|', 2, -2],
    ['x^2/4', 2, 1], ['x**2/4', 2, 1], ['x²/4', 2, 1], ['-x^2', 3, -9], ['2^-1', 0, 0.5], ['2^3^2', 0, 512],
    ['2x+1', 3, 7], ['2(x+1)', 3, 8], ['x(x+1)', 2, 6], ['3sin(x)', Math.PI / 2, 3], ['2|x|', -1.5, 3],
    ['sin(x)', Math.PI / 6, 0.5], ['cos x', 0, 1], ['sin^2 x + cos^2 x', 1.234, 1], ['tan(x)', Math.PI / 4, 1],
    ['sqrt(x)', 9, 3], ['√x', 16, 4], ['exp(1)', 0, Math.E], ['ln(e)', 0, 1], ['log(100)', 0, 2], ['log(2, 8)', 0, 3], ['log2(8)', 0, 3],
    ['π', 0, Math.PI], ['2π', 0, 2 * Math.PI], ['1/x', 4, 0.25], ['x^(1/3)', -8, -2], ['x^(2/3)', -8, 4], ['floor(x)', 2.7, 2],
    ['max(x, 0)', -2, 0], ['x − 1', 3, 2], ['3×x', 2, 6], ['1.5e2', 0, 150],
] as [string, number, number][]) check(`값 ${src} @x=${x} = ${want}`, close(val(src, x), want), val(src, x));
check('매개변수 a·h·k', close(val('a*|x-h|+k', 0, { a: 2, h: 3, k: -1 }), 5));
check('x^(1/2) 음수는 NaN(실수 아님)', Number.isNaN(val('x^(1/2)', -4)));
check('y= 좌변 떼기', stripLhs('y = x^2') === 'x^2' && stripLhs('f(x)=sin(x)') === 'sin(x)');

// 2. 거부 — 실행·접근 시도·모르는 이름·상한
const rejects = (src: string, vars = ['x']) => { try { parseExpr(src, vars); return false; } catch (e) { return e instanceof MathExprError; } };
for (const src of ['constructor', 'process.exit()', 'alert(1)', 'x; 1', 'globalThis', 'x[0]', '`x`', 'Function("1")', 'y+1', 'sin(x', '|x', '2+', '()', '']) check(`거부: ${JSON.stringify(src)}`, rejects(src));
check(`거부: ${EXPR_LIMITS.chars}자 초과`, rejects('x+'.repeat(120) + 'x'));
check('거부: 괄호 깊이 상한', rejects('('.repeat(40) + 'x' + ')'.repeat(40)));
check('거부: 노드 수 상한', rejects(Array.from({ length: 120 }, () => '1').join('+')));
const src = readFileSync(new URL('../lib/mathplot/expr.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
check('파서 소스에 eval·new Function 없음', !/\beval\s*\(|new\s+Function/.test(src));

// 3. 블록 정리
const ok = normalizeMathPlot({ title: '절대값', expressions: [{ expr: 'abs(x)', label: 'y = |x|' }, { expr: 'a*abs(x-h)+k' }, { expr: 'foo(x)' }],
    params: [{ name: 'a', value: 1, min: -3, max: 3, step: 0.5 }, { name: 'h', value: 9, min: -5, max: 5 }, { name: 'x', value: 1 }, { name: 'sin', value: 1 }, { name: 'k', value: 0 }] });
check('정리: 식 3개 중 못 읽는 1개는 이유와 함께 남김', !!ok && ok.curves.length === 3 && !!ok.curves[2].error && !ok.curves[0].error && !ok.curves[1].error, ok?.curves.map(c => c.error));
check('정리: 매개변수 — x·함수 이름 거부, 범위 밖 값은 자름', !!ok && ok.params.map(p => p.name).join() === 'a,h,k' && ok.params[1].value === 5, ok?.params);
const dead = normalizeMathPlot({ expressions: ['normpdf(x, 100, 15)'], params: [{ name: 'mu', value: 100, min: 80, max: 120 }, { name: 'sigma', value: 15, min: 5, max: 25 }], area: { from: 'mu + 2sigma' } });
check('정리: 식에 안 쓰인 매개변수는 슬라이더를 만들지 않고, 구간 끝 식에는 쓴다', dead?.params.length === 0 && dead.area?.from === 130, dead);
check('정리: 범위 없으면 −10~10', !!ok && ok.view.xMin === -10 && ok.view.xMax === 10 && ok.view.yMin === undefined);
const trig = normalizeMathPlot({ expressions: ['sin(x)', 'cos(x)'] });
check('정리: 삼각함수면 −2π~2π·π 눈금', !!trig && close(trig.view.xMin, -2 * Math.PI) && trig.piTicks);
check('정리: 그릴 식이 하나도 없으면 null', normalizeMathPlot({ expressions: ['foo(x)', ''] }) === null && normalizeMathPlot(null) === null);
check('정리: 식 6개까지', normalizeMathPlot({ expressions: Array.from({ length: 9 }, (_, i) => `x+${i}`) })!.curves.length === 6);
check('정리: 뒤집힌 범위·0 폭 보정', (() => { const v = normalizeMathPlot({ expressions: ['x'], view: { xMin: 5, xMax: -5, yMin: 1, yMax: 1 } })!.view; return v.xMin === -5 && v.xMax === 5 && v.yMin === undefined; })());

// 4. 곡선 끊기
const seg = (s: string, a: number, b: number, yr: number) => sampleCurve(parseExpr(s, ['x']), {}, a, b, 400, yr);
check('tan: −2π~2π 에서 4조각 이상(점근선마다 끊김)', seg('tan(x)', -2 * Math.PI, 2 * Math.PI, 10).length >= 4, seg('tan(x)', -2 * Math.PI, 2 * Math.PI, 10).length);
check('1/x: 0 에서 2조각', seg('1/x', -5, 5, 10).length === 2, seg('1/x', -5, 5, 10).length);
check('floor: 계단마다 끊김(−3~3 → 6조각)', seg('floor(x)', -3, 2.999, 8).length === 6, seg('floor(x)', -3, 2.999, 8).length);
check('|x|·x³·sin 은 한 조각(가파른 연속은 안 끊음)', seg('abs(x)', -5, 5, 10).length === 1 && seg('x^3', -5, 5, 20).length === 1 && seg('sin(x)', -7, 7, 3).length === 1);
check('sqrt: 정의역 밖(x<0)은 빼고 한 조각', (() => { const s = seg('sqrt(x)', -5, 5, 4); return s.length === 1 && s[0][0].x >= 0; })());
check('점 상한', seg('x', -1, 1, 2)[0].length <= 601 && sampleCurve(parseExpr('x', ['x']), {}, -1, 1, 1e6, 2)[0].length <= 601);

// 5. 범위·눈금
const [lo, hi] = autoYRange(seg('tan(x)', -1.5, 1.5, 10).flat().map(p => p.y));
check('자동 y 범위: 점근선 근처 큰 값에 끌려가지 않음', hi < 50 && lo > -50, [lo, hi]);
const [l2, h2] = autoYRange([1, 2, 3, 4]);
check('자동 y 범위: 원점 가까우면 0 포함', l2 <= 0 && h2 > 4, [l2, h2]);
check('눈금 1·2·5', JSON.stringify(niceTicks(-10, 10)) === JSON.stringify([-10, -5, 0, 5, 10]) || JSON.stringify(niceTicks(-10, 10)) === JSON.stringify([-8, -6, -4, -2, 0, 2, 4, 6, 8, 10]), niceTicks(-10, 10));
check('floor: 넓은 y 범위(1/x 와 같은 카드)에서도 계단마다 끊김', seg('floor(x)', -10, 9.999, 24).length === 20, seg('floor(x)', -10, 9.999, 24).length);
check('π 눈금: 좁은 화면은 π 단위', piTicks(-2 * Math.PI, 2 * Math.PI, 7).length === 5);
// 보안 검토(12-13): 모델이 view 에 1e300 을 넣으면 t += step 이 늘지 않아 눈금 루프가 끝나지 않았다(브라우저 멈춤)
{
    const huge = normalizeMathPlot({ expressions: [{ expr: 'x' }], view: { xMin: 1e300, xMax: 1e300 + 1, yMin: -1e300, yMax: 1e300 } });
    check('큰 view: x 끝은 ±1e6 안·y 범위는 버리고 자동', !!huge && Math.abs(huge.view.xMin) <= 1e6 + 1 && Math.abs(huge.view.xMax) <= 1e6 + 1 && huge.view.yMin === undefined, huge?.view);
    const t0 = Date.now();
    const a = niceTicks(1e300, 1e300 * (1 + 1e-15)), b = piTicks(1e300, 1e300 * (1 + 1e-15)), c = niceTicks(-1e300, 1e300);
    // 인덱스가 2^53 을 넘는 경우(min/step ≈ 1e17) — k++ 가 멈추던 두 번째 지적
    const d = niceTicks(1e17, 1e17 + 50), e = piTicks(1e17, 1e17 + 10);
    check('인덱스 2^53 초과도 끝난다', d.length <= 101 && e.length <= 101, `${d.length}·${e.length}`);
    const [ylo, yhi] = autoYRange([1e300, 1e300, 2e300]);
    check('자동 y 범위 ±1e6 안', ylo >= -1e6 && yhi <= 1e6 && yhi > ylo, `${ylo}~${yhi}`);
    check('아주 큰 값 눈금도 끝난다(100개 상한)', a.length <= 101 && b.length <= 101 && c.length <= 101 && Date.now() - t0 < 1000, `${a.length}·${b.length}·${c.length}`);
}
check('π 눈금 라벨', piTicks(-Math.PI, Math.PI).map(t => t.label).join(' ') === '−π −π/2 0 π/2 π' && piLabel(-3) === '−3π/2' && piLabel(4) === '2π');

// 6. 배선 — 라우터 의도·프롬프트 조각·채팅 블록
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const router = read('server/agent/nodes/router.ts'), prompt = read('server/agent/prompt.ts'), cm = read('components/chat-message/CardPart.tsx'); // 카드 렌더 표(PLAN_CHATMESSAGE_REFACTOR_261217 3단계)
check('라우터: math 의도 정의 + 허용 목록', /- "math"\s+: learning or doing MATHEMATICS/.test(router) && /"data_viz", "math", "general"\]/.test(router));
check('라우터: 수학은 검색 끔(needs_search false 예시에 함수 그래프)', /math \(including plotting a function/.test(router));
check('프롬프트: math → mathplot 조각만, 수학 INTENT FOCUS 에 멀티턴 이어 설명', /math: \['mathplot'\]/.test(prompt) && /\[INTENT FOCUS: MATH\]/.test(prompt) && /In follow-up turns, continue from the earlier explanation and card/.test(prompt));
check('프롬프트: 조각은 좌표를 쓰지 말라고(식만)', /Never list \(x, y\) values and never use json:chart for a function/.test(prompt));
// 블록 배선은 lib/chat-blocks.ts 목록 하나(PLAN_CHATMESSAGE_REFACTOR_261217 1단계)
check('배선: mathplot 이 블록 목록(고정 폭)에 있고 렌더에서 정규화', BLOCK_TYPES.mathplot.fixedWidth && FIXED_CARD_RE.test('```json:mathplot\n') && /normalizeMathPlot\(data\)/.test(cm));
check('검색 게이트: math 는 렌더러 의도(검색 끔)', /'data_viz', 'math'\]/.test(read('server/agent/nodes/search-gate.ts')));

// 7. 구간 넓이(§9) — 값은 참값·표준정규분포표와, 발산은 숫자를 내지 않는지
{
    const PI = Math.PI, I = (e: string, a: number, b: number) => integrate(x => evaluate(parseExpr(e, ['x']), { x }), a, b);
    for (const [e, a, b, want] of [
        ['x^2', 0, 2, 8 / 3], ['x^3', -1, 1, 0], ['sin(x)', 0, 2 * PI, 0], ['|sin(x)|', 0, 2 * PI, 4], ['|x-0.3|', 0, 1, 0.29], ['floor(x)', 0, 3.5, 4.5], ['sqrt(x)', 0, 1, 2 / 3],
        ['exp(x)', 0, 5, Math.exp(5) - 1], ['1/x', 1, Math.E, 1], ['sin(50x)', 0, PI, 0], ['ln(x)', 0, 1, -1], ['1/sqrt(x)', 0, 1, 2], ['x*1000000', 0, 1000, 5e11],
        ['x^2', 2, 0, -8 / 3], ['sin(x)/x', -1, 7, 2.4006797], ['x', 1, 1, 0],
        ['1/x', -1, 1, null], ['1/x', -1, 2, null], ['1/x', 0, 1, null], ['1/(x-0.3)^2', 0, 1, null], ['tan(x)', 0, 2, null], ['tan(x)', 0, 3, null], ['1/(x-1.37)', 0, 3, null], ['sqrt(x)', -1, 1, null],
    ] as [string, number, number, number | null][]) { const v = I(e, a, b); check(`적분 ${e} [${fmtBound(a, false)}, ${fmtBound(b, false)}] = ${want ?? '정할 수 없음'}`, want === null ? v === null : v !== null && close(v, want, 1e-5), v); }
    const P = (e: string, from: number, to: number) => areaValue(parseExpr(e, ['x']), {}, { from, to, prob: true })?.area ?? NaN, inf = Infinity;
    for (const [e, a, b, want] of [
        ['normpdf(x)', -1, 1, 0.6826894921], ['normpdf(x)', -2, 2, 0.9544997361], ['normpdf(x)', -1.96, 1.96, 0.9500042097], ['normpdf(x)', 1, inf, 0.1586552539], ['normpdf(x)', -inf, -3, 0.001349898], ['normpdf(x)', -inf, inf, 1],
        ['normpdf(x, 100, 15)', 130, inf, 0.0227501319], ['normpdf(x, 0, 0.01)', -1000, 1000, 1], ['normpdf(x)', 1, -1, 0.6826894921], ['normpdf(x)', 50, 60, 0],
    ] as [string, number, number, number][]) check(`확률 ${e} ${probLabel(a, b)}`, Math.abs(P(e, a, b) - want) < 1e-7, P(e, a, b));
    check('확률: σ 0 이면 값 없음', areaValue(parseExpr('normpdf(x, 0, 0)', ['x']), {}, { from: 0, to: 1, prob: true }) === null);
    const sq = areaValue(parseExpr('x^2-1', ['x']), {}, { from: 0, to: 2, prob: false })!, back = areaValue(parseExpr('x^2-1', ['x']), {}, { from: 2, to: 0, prob: false })!;
    check('정적분과 넓이 — 축 아래가 있으면 다르고, 끝을 바꾸면 정적분만 부호가 바뀐다', close(sq.signed, 2 / 3, 1e-6) && close(sq.area, 2, 1e-6) && close(back.signed, -2 / 3, 1e-6) && close(back.area, 2, 1e-6), [sq, back]);
    check('sin 한 주기 — 정적분은 정확히 0', areaValue(parseExpr('sin(x)', ['x']), {}, { from: 0, to: 2 * PI, prob: false })!.signed === 0);
    check('normpdf 인자는 1개 또는 3개', rejects('normpdf(x, 1)') && rejects('normpdf(x, 1, 2, 3)') && rejects('normpdf x') && close(val('normpdf(x)', 0), 0.3989422804));

    const N = (o: object) => normalizeMathPlot({ expressions: ['x^2'], ...o })!;
    const iq = normalizeMathPlot({ expressions: ['normpdf(x, mu, sigma)'], params: [{ name: 'mu', value: 100, min: 80, max: 120 }, { name: 'sigma', value: 15, min: 10, max: 20 }], area: { from: 'mu + 2sigma' } })!;
    check('정리: 확률은 식으로 쓴 끝·안 적은 끝(∞)·범위 없으면 ±4σ', iq.area!.prob && iq.area!.from === 130 && iq.area!.to === inf && iq.view.xMin === 40 && iq.view.xMax === 160, iq);
    check('정리: "-inf"·"pi/2"', normalizeMathPlot({ expressions: ['normpdf(x)'], area: { from: '-inf', to: 1 } })!.area!.from === -inf && close(normalizeMathPlot({ expressions: ['sin(x)'], area: { from: 0, to: 'pi/2' } })!.area!.to, PI / 2));
    check('정리: 2*normpdf 는 확률이 아니다', normalizeMathPlot({ expressions: ['2*normpdf(x)'], area: { from: 0, to: 1 } })!.area!.prob === false);
    for (const [name, area] of [['일반 함수의 무한 구간', { from: 0, to: 'inf' }], ['못 읽는 끝', { from: 'foo', to: 1 }], ['없는 곡선', { of: 3, from: 0, to: 1 }], ['소수 번호', { of: 0.5, from: 0, to: 1 }], ['같은 끝', { from: 1, to: 1 }], ['빈 끝', { from: 0 }], ['너무 큰 끝', { from: 0, to: 1e9 }], ['글자', 'x']] as [string, unknown][])
        check(`정리: ${name} — 칠만 빼고 그래프 유지`, N({ area }).area === undefined && N({ area }).curves.length === 1, N({ area }).area);
    check('정리: area 가 없거나 버려지면 결과가 예전과 같다', JSON.stringify(N({})) === JSON.stringify(N({ area: { from: 0 } })) && !('area' in N({})));
    const far = N({ area: { from: 0, to: 9 }, view: { xMin: -2, xMax: 2, yMin: 1, yMax: 5 } }).view;
    check('정리: 구간이 화면 밖이면 넓히고 y 범위에 0 을 넣는다', far.xMin === -2 && far.xMax > 9 && far.yMin === 0 && far.yMax === 5, far);
    const near = N({ area: { from: 0, to: 2 } }).view;
    check('정리: 범위가 없으면 구간에 맞춘다', near.xMin === -1 && near.xMax === 3, near);

    check('세로 범위: 축이 안 보이면 넓히고, 보이면 그대로', withAxis([2, 5])[0] < 0 && withAxis([2, 5])[1] === 5 && withAxis([-5, -2])[1] > 0 && withAxis([-1, 3]).join() === '-1,3');
    const node = iq.curves[0].node!, [, peak] = normalYRange(node, { mu: 100, sigma: 15 });
    check('세로 범위: σ 를 최소로 줄여도 봉우리가 화면 안', evaluate(node, { mu: 100, sigma: 10, x: 100 }) < peak && normalYRange(parseExpr('normpdf(x)', ['x']), {})[1] < 0.5, peak);
    const S = (e: string, a: number, b: number) => areaSegments(parseExpr(e, ['x']), {}, { from: a, to: b }, -3, 3, 400, 10);
    check('칠: 화면·구간 밖으로 안 나감', S('x^2', 0, 9)[0][0].x === 0 && S('x^2', 0, 9)[0].at(-1)!.x === 3 && S('x', 5, 9).length === 0);
    check('칠: 계단은 조각마다', S('floor(x)', 0, 2.999).length === 3, S('floor(x)', 0, 2.999).length);
    const sl = boundSlider(40, 160, false), sp = boundSlider(-2 * PI, 2 * PI, true), so = boundSlider(-1.37, 3.1, false);
    check('끝 슬라이더: 1·2·5 간격, π/12 간격, 어중간한 화면 끝은 안쪽 눈금으로', sl.min === 40 && sl.max === 160 && sl.step === 2 && close(sp.step, PI / 12) && close(sp.min, -2 * PI) && so.min === -1.35 && so.max === 3.1, [sl, sp, so]);
    check('표기: π 분수·∞·값·확률', [fmtBound(2 * PI / 3, true), fmtBound(-PI, true), fmtBound(0, true), fmtBound(-inf, false), fmtValue(-2 / 3), fmtProb(0.0227501), fmtPercent(0.0227501), fmtProb(1e-9), fmtProb(1)].join(' ') === '2π/3 −π 0 −∞ −0.6667 0.0228 2.28% < 0.0001 1.0000');
    check('표기: 확률 이름', [probLabel(130, inf), probLabel(-inf, 70), probLabel(1, -1)].join(' | ') === 'P(X ≥ 130) | P(X ≤ 70) | P(−1 ≤ X ≤ 1)');
}

// 특징점(§10) — 꼭짓점·극값·절편·교점·점근선. 없는 점을 찍지 않는 것이 빠뜨리지 않는 것보다 먼저다
{
    const PI = Math.PI, F = (e: string, p: Record<string, number> = {}) => { const n = parseExpr(e, ['x', ...Object.keys(p)]); return (x: number) => evaluate(n, { ...p, x }); };
    const range = (f: (x: number) => number, a: number, b: number) => { const [lo, hi] = autoYRange(Array.from({ length: 241 }, (_, i) => f(a + ((b - a) * i) / 240))); return hi - lo; };
    const near = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-6);
    const every = (a: number, b: number, s: number, o = 0) => { const r: number[] = []; for (let i = Math.ceil((a - o) / s); i * s + o <= b; i++) r.push(i * s + o); return r; };
    const R2 = Math.SQRT2, R3 = Math.sqrt(3);
    for (const [e, a, b, roots, ext, p] of [
        ['x^2', -10, 10, [0], [0]], ['x^2-2', -5, 5, [-R2, R2], [0]], ['a*(x-h)^2+k', -6, 6, [1, 3], [2], { a: 1, h: 2, k: -1 }], ['a*x^2+b*x+c', -10, 10, [], [-0.5], { a: 1, b: 1, c: 1 }],
        ['(x-1)^2', -3, 5, [1], [1]], ['(x-1/3)^2', -1, 1, [1 / 3], [1 / 3]], ['abs(x)', -5, 5, [0], [0]], ['abs(x-2)-3', -6, 8, [-1, 5], [2]], ['-abs(x)', -5, 5, [0], [0]], ['(x-pi)^2', -1, 7, [PI], [PI]],
        ['x^3-3x', -3, 3, [-R3, 0, R3], [-1, 1]], ['x^3', -3, 3, [0], []], ['x^4-2x^2', -2, 2, [-R2, 0, R2], [-1, 0, 1]], ['x^10', -2, 2, [0], [0]], ['x^4+1', -3, 3, [], [0]], ['(x-1)(x-1.01)', -10, 10, [1, 1.01], [1.005]],
        ['sin(x)', -6.5, 6.5, every(-6.5, 6.5, PI), every(-6.5, 6.5, PI, PI / 2)], ['cos(x)', -6.3, 6.3, every(-6.3, 6.3, PI, PI / 2), every(-6.3, 6.3, PI)], ['tan(x)', -6.3, 6.3, every(-6.3, 6.3, PI), []],
        ['sin(x)', -2 * PI, 2 * PI, every(-2 * PI, 2 * PI + 1e-9, PI), every(-6.5, 6.5, PI, PI / 2)], ['x^2-4', -2, 2, [-2, 2], [0]],
        ['sin(x)+1', -6.5, 6.5, [-PI / 2, 3 * PI / 2], every(-6.5, 6.5, PI, PI / 2)], ['1/sin(x)', -6, 6, [], every(-6, 6, PI, PI / 2)],
        ['1/x', -5, 5, [], []], ['1/x^2', -5, 5, [], []], ['1/(x-1)+2', -5, 7, [0.5], []], ['(x^2-1)/(x-1)', -3, 3, [-1], []], ['x+1/x', -5, 5, [], [-1, 1]],
        ['floor(x)', -3, 3, [], []], ['max(x,0)', -5, 5, [], []], ['sqrt(x)', -2, 6, [0], []], ['sqrt(4-x^2)', -3, 3, [-2, 2], [0]], ['sqrt(x^2-2)', -4, 4, [-R2, R2], []],
        ['ln(x)', -1, 6, [1], []], ['x*ln(x)', -1, 4, [1], [1 / Math.E]], ['exp(x)', -5, 3, [], []], ['exp(-x^2)', -4, 4, [], [0]], ['normpdf(x,100,15)', 40, 160, [], [100]],
        ['3', -5, 5, [], []], ['0*x', -5, 5, [], []], ['1000x^2-1', -1, 1, [-Math.sqrt(0.001), Math.sqrt(0.001)], [0]], ['0.001x^2', -5, 5, [0], [0]],
        ['sin(1/x)', 0.05, 1, every(1, 20, PI).filter((v) => v > 0).map((v) => 1 / v).reverse(), every(1, 20, PI, PI / 2).map((v) => 1 / v).reverse()],
    ] as [string, number, number, number[], number[], Record<string, number>?][]) {
        const f = F(e, p), s = range(f, a, b), pi = /sin|cos|tan/.test(e), r = findRoots(f, a, b, s, pi), x = findExtrema(f, a, b, s, pi).map((q) => q.x);
        check(`특징점 ${e} [${a}, ${b}]`, near(r, roots) && near(x, ext), { r: r.slice(0, 8), roots, x: x.slice(0, 8), ext });
    }
    for (const [e, g, a, b, want] of [
        ['x^2', 'abs(x)', -2, 2, [-1, 0, 1]], ['sin(x)', 'cos(x)', -6.5, 6.5, every(-6.5, 6.5, PI, PI / 4)], ['x^2', '2x-1', -3, 4, [1]], ['exp(x)', 'x+1', -3, 3, [0]], ['x^2', 'x*x', -3, 3, []],
        ['1/x', 'x', -4, 4, [-1, 1]], ['tan(x)', 'x', -4, 4, [0]], ['ln(x)', 'x-1', -1, 5, [1]], ['abs(x)', 'x', -3, 3, []], ['x^2', 'x^2+1', -3, 3, []],
    ] as [string, string, number, number, number[]][]) { const f = F(e), h = F(g), r = findRoots((x) => f(x) - h(x), a, b, Math.max(range(f, a, b), range(h, a, b)), /sin|tan/.test(e)); check(`교점 ${e} · ${g}`, near(r, want), r); }
    for (const [e, a, b, vert, hor] of [
        ['1/(x-1)+2', -5, 7, [1], [2]], ['1/x', -5, 5, [0], [0]], ['1/x^2', -5, 5, [0], [0]], ['tan(x)', -6.3, 6.3, every(-6.3, 6.3, PI, PI / 2), []], ['ln(x)', -1, 6, [0], []], ['1/(x^2-2)', -4, 4, [-R2, R2], [0]],
        ['exp(x)', -5, 3, [], [0]], ['atan(x)', -9, 9, [], [-PI / 2, PI / 2]], ['(2x^2+1)/(x^2-3)', -6, 6, [-R3, R3], [2]], ['sin(x)', -6, 6, [], []], ['x^2', -5, 5, [], []], ['sqrt(x)', -2, 6, [], []],
        ['floor(x)', -3, 3, [], []], ['x*ln(x)', -1, 4, [], []], ['(x^2-1)/(x-1)', -3, 3, [], []], ['max(x,0)', -5, 5, [], []], ['3', -5, 5, [], []], ['x^3', -3, 3, [], []], ['sqrt(x^2+1)-x', -4, 4, [], [0]],
    ] as [string, number, number, number[], number[]][]) { const f = F(e), v = verticalAsymptotes(f, a, b, /tan/.test(e)), h = horizontalAsymptotes(f, a, b); check(`점근선 ${e}`, near(v, vert) && near(h, hor), { v, h }); }

    const KP = (list: string[], scope: Record<string, number>, view = { xMin: -6, xMax: 6, yMin: -6, yMax: 6 }, hidden: number[] = []) =>
        keyPoints(list.map((e, i) => ({ node: parseExpr(e, ['x', ...Object.keys(scope)]), hidden: hidden.includes(i) })), scope, view, false);
    // 슬라이더 조합 — 이차함수·절댓값은 답을 아니까 전부 대조
    let bad = 0, n = 0;
    for (const abs of [false, true]) for (const a of [-3, -0.5, 0, 0.5, 1, 2.5]) for (const h of [-5, -1, 0, 2, 5]) for (const k of [-5, -1, 0, 3]) {
        n++;
        const r = KP([abs ? 'a*abs(x-h)+k' : 'a*(x-h)^2+k'], { a, h, k }), q = a ? -k / a : -1, d = abs ? q : Math.sqrt(q);
        const want = !a ? [] : q === 0 ? [h] : q > 0 ? [h - d, h + d].filter((x) => x >= -6 && x <= 6) : [];
        const okV = a ? r.extrema.length === 1 && r.extrema[0].kind === 'vertex' && near([r.extrema[0].x, r.extrema[0].y], [h, k]) : r.extrema.length === 0;
        if (!okV || !near(r.xInt.map((x) => x.x), want) || r.vAsym.length || r.hAsym.length) bad++;
    }
    check(`매개변수 조합 ${n}개 — 꼭짓점·x절편이 공식과 같다`, bad === 0, bad);
    check('이름: 이차·절댓값만 꼭짓점', KP(['x^2'], {}).extrema[0].kind === 'vertex' && KP(['cos(x)'], {}).extrema.every((e) => e.kind !== 'vertex') && KP(['x^3-3x'], {}).extrema.map((e) => e.kind).join() === 'max,min' && KP(['exp(-x^2)'], {}).extrema[0].kind === 'max');
    const two = KP(['x^2', 'abs(x)', 'x^2'], {});
    check('교점: 세 곡선이 겹쳐도 한 번씩, 숨긴 곡선은 뺀다', two.cross.map((p) => p.x).join() === '-1,0,1' && KP(['x^2', 'abs(x)'], {}, undefined, [1]).cross.length === 0 && pointCount(KP(['x^2'], {}, undefined, [0])) === 0, two.cross);
    check('정규분포는 y = 0 점근선을 적지 않는다', KP(['normpdf(x)'], {}).hAsym.length === 0);
    check('한 종류 12개까지', KP(['sin(20x)'], {}).xInt.length === 12);
    check('표기: ≈·π·음수', [fmtCoord(R2), fmtCoord(-3), fmtCoord(-PI / 2, true), fmtCoord(0.5), fmtCoord(1e-15), fmtPoint({ x: 2, y: -1 }), fmtPoint({ x: PI / 4, y: R2 / 2 }, true)].join(' ') === '≈1.414 −3 −π/2 0.5 0 (2, −1) ≈(π/4, 0.7071)');
    const t0 = performance.now(); for (let i = 0; i < 20; i++) KP(['x^2-2', 'abs(x)-1', 'x^3/4'], {}); const ms = (performance.now() - t0) / 20;
    check('곡선 3개 한 번에 60ms 안', ms < 60, ms); console.log(`   (곡선 3개 ${ms.toFixed(1)} ms)`);
}

// 확대·이동(§10-5)
{
    const home: Win = { xMin: -4, xMax: 6, yMin: -2, yMax: 18 }, sx = (w: Win) => w.xMax - w.xMin, sy = (w: Win) => w.yMax - w.yMin;
    const same = (a: Win, b: Win, eps = 1e-9) => (Object.keys(a) as (keyof Win)[]).every((k) => Math.abs(a[k] - b[k]) <= eps * Math.max(1, Math.abs(b[k])));
    const z = zoomWin(home, home, ZOOM_STEP);
    check('확대 1.5배: 가운데 그대로, 가로세로 같은 배율', close(z.xMin + z.xMax, 2) && close(z.yMin + z.yMax, 16) && close(sx(z), 10 / 1.5) && close(sy(z), 20 / 1.5), z);
    check('확대한 만큼 축소하면 처음 범위', same(zoomWin(z, home, 1 / ZOOM_STEP), home));
    const at = { x: 0.2, y: 0.75 }, p = zoomWin(home, home, 1.3, at);
    check('커서 자리의 좌표는 제자리', close(p.xMin + sx(p) * at.x, -2) && close(p.yMax - sy(p) * at.y, 3), p);
    let w = home, n = 0; while (canZoom(w, home).in && n < 50) { w = zoomWin(w, home, ZOOM_STEP); n++; }
    check('확대 한도 1/20 에서 멈추고 버튼이 꺼진다', close(sx(w), 0.5) && close(sy(w), 1) && n < 12 && zoomWin(w, home, 2) === w, { w, n });
    w = home; n = 0; while (canZoom(w, home).out && n < 50) { w = zoomWin(w, home, 1 / ZOOM_STEP); n++; }
    check('축소 한도 20배에서 멈춘다', close(sx(w), 200) && close(sy(w), 400) && n < 12 && zoomWin(w, home, 0.5) === w, { w, n });
    const big: Win = { xMin: -5e5, xMax: 5e5, yMin: 0, yMax: 1e6 }; w = big; for (let i = 0; i < 9; i++) w = zoomWin(w, big, 1 / ZOOM_STEP);
    check('큰 좌표: 상한 안에서만 축소하고 모양 유지', w.xMin >= -1e6 && w.xMax <= 1e6 && w.yMin >= -1e6 && w.yMax <= 1e6 && close(sx(w) / sy(w), 1) && !canZoom(w, big).out, w);
    check('끌기: 오른쪽·아래로 끌면 왼쪽·위가 보인다', same(panWin(home, 0.1, 0.25), { xMin: -5, xMax: 5, yMin: 3, yMax: 23 }));
    const far = panWin(home, -1e9, 1e9);
    check('끌기: 좌표 상한에서 폭을 지키고 멈춘다', far.xMax === 1e6 && far.yMax === 1e6 && close(sx(far), 10) && close(sy(far), 20), far);
    check('잘못된 배율은 무시', [0, -1, NaN, Infinity].every((k) => zoomWin(home, home, k) === home));

    check('눈금 글자: 15000 을 2e+4 로 적지 않는다', tickLabels([0, 5000, 10000, 15000]).join() === '0,5000,10000,15000', tickLabels([0, 5000, 10000, 15000]));
    check('눈금 글자: 짧게 써도 같으면 그대로', tickLabels([-1, -0.5, 0, 0.5]).join() === '−1,−0.5,0,0.5' && tickLabels([0, 10000, 20000]).join() === '0,1e+4,2e+4', tickLabels([0, 10000, 20000]));
    let bad = 0, count = 0;
    for (const c of [0, 1.234, 100, -98765, 999990]) for (const span of [1e-3, 0.02, 0.7, 13, 400, 9e4, 1e6]) {
        const ticks = niceTicks(c - span / 2, c + span / 2, 6), labels = tickLabels(ticks); count++;
        if (new Set(labels).size !== labels.length || ticks.some((v, i) => Math.abs(Number(labels[i].replace('−', '-')) - v) > (ticks[1] - ticks[0]) * 1e-3)) bad++;
    }
    check(`눈금 글자 ${count}가지 — 서로 다르고 값과 같다`, bad === 0, bad);
    check('π 눈금: 축소해도 13개를 넘지 않고 일정한 간격', [4, 13, 40, 125, 250, 2000].every((s) => { const t = piTicks(-s / 2, s / 2); return t.length >= 2 && t.length <= 13 && t.every((k, i) => i < 2 || close(k.v - t[i - 1].v, t[1].v - t[0].v)); }) && piTicks(-20, 20).map((k) => k.label).join() === '−6π,−4π,−2π,0,2π,4π,6π', piTicks(-20, 20).map((k) => k.label));

    // 옮긴 창에서도 곡선·특징점이 같은 식의 값이다
    const node = parseExpr('x^2-4x+1', ['x']), v = panWin(zoomWin({ xMin: -1, xMax: 5, yMin: -4, yMax: 6 }, { xMin: -1, xMax: 5, yMin: -4, yMax: 6 }, 3), -0.5, 0);
    const k = keyPoints([{ node }], {}, v, false), r3 = Math.sqrt(3);
    check('확대·이동한 창의 특징점: 보이는 근만, 값은 그대로', k.xInt.length === 1 && close(k.xInt[0].x, 2 + r3, 1e-8) === (2 + r3 <= v.xMax), { v, k: k.xInt });
    // ＋ 버튼의 기준점 — 끝까지 눌러도 곡선·칠한 넓이가 화면에 남는다
    const press = (expr: string, h: Win, ends?: { from: number; to: number }) => {
        const n = parseExpr(expr, ['x']); let v = h; const steps = [h]; let seen = true, lit = true;
        for (let i = 0; i < 20 && canZoom(v, h).in; i++) {
            const c = sampleCurve(n, {}, v.xMin, v.xMax, 800, sy(v)), f = ends ? areaSegments(n, {}, ends, v.xMin, v.xMax, 800, sy(v)) : [];
            v = zoomWin(v, h, ZOOM_STEP, zoomFocus(v, c, f)); steps.push(v);
            const at = zoomFocus(v, sampleCurve(n, {}, v.xMin, v.xMax, 800, sy(v))), y = evaluate(n, { x: v.xMin + at.x * sx(v) });
            seen &&= Math.abs(y - (v.yMax - at.y * sy(v))) < sy(v) * 0.02;
            if (ends) { let on = 0; for (let k = 0; k <= 200; k++) { const x = v.xMin + (sx(v) * k) / 200, q = evaluate(n, { x }); if (x >= ends.from && x <= ends.to && Math.min(Math.max(0, q), v.yMax) - Math.max(Math.min(0, q), v.yMin) > 0) on++; } lit &&= on > 40; }
        }
        return { steps, end: v, seen, lit };
    };
    const curves: [string, Win][] = [['x^2-4x+1', { xMin: -3, xMax: 7, yMin: -5, yMax: 20 }], ['x+3', { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }], ['100x', { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }], ['1/x', { xMin: -5, xMax: 5, yMin: -8, yMax: 8 }], ['e^x', { xMin: -5, xMax: 5, yMin: -2, yMax: 100 }]];
    const lost = curves.filter(([e, h]) => !press(e, h).seen).map(([e]) => e);
    check('＋ 끝까지: 곡선이 화면에 남는다', lost.length === 0, lost);
    const areas: [string, Win, number, number][] = [['x^2-1', { xMin: -3, xMax: 4, yMin: -2, yMax: 16 }, 0, 2], ['sin(x)', { xMin: -1, xMax: 7, yMin: -1.5, yMax: 1.5 }, 0, 2 * Math.PI], ['x^2', { xMin: -1, xMax: 9, yMin: -5, yMax: 80 }, 0, 3], ['-x^2', { xMin: -4, xMax: 4, yMin: -16, yMax: 2 }, 1, 3]];
    const dark = areas.filter(([e, h, from, to]) => !press(e, h, { from, to }).lit).map(([e]) => e);
    check('＋ 끝까지: 칠한 넓이가 화면에 남는다', dark.length === 0, dark);
    const back = press('x^2-1', areas[0][1], { from: 0, to: 2 }); let b = back.end; const h0 = areas[0][1];
    for (let i = 0; i < 20; i++) { const f = homeFocus(b, h0); if (!f) break; b = zoomWin(b, h0, Math.max(1 / ZOOM_STEP, sx(b) / sx(h0)), f); }
    check('− 로 되돌리면 정확히 처음 범위(끝 눈금이 빠지지 않게)', b === h0, b);
    check('특징점이 보이면 가장 가까운 특징점이 기준, 화면 밖 특징점은 무시', close(zoomFocus(home, [[{ x: 1, y: 8 }]], [], [{ x: 3, y: 8 }, { x: -3, y: 0 }]).x, 0.7) && close(zoomFocus(home, [[{ x: 1, y: 8 }]], [], [{ x: 99, y: 8 }]).x, 0.5));
    check('기준점이 없으면 가운데, 처음 범위 밖이면 되돌릴 자리 없음', zoomFocus(home, []).x === 0.5 && zoomFocus(home, [[{ x: 0, y: 99 }]]).y === 0.5 && homeFocus(home, home) === null && homeFocus({ xMin: 50, xMax: 55, yMin: 0, yMax: 10 }, home) === null);

    const src = readFileSync('components/MathPlotRenderer.tsx', 'utf8');
    check('화면: 0 이 안 보이면 축 이름을 빼고 테두리만', src.includes('{y0 !== null && <text') && src.includes('{x0 !== null && <text') && src.includes('axisLine(y0)') && src.includes('axisLine(x0)'));
    check('화면: 세로 스크롤 양보·Ctrl/⌘ 휠만·끝 슬라이더는 처음 범위', src.includes("touchAction: 'pan-y pinch-zoom'") && src.includes('!e.ctrlKey && !e.metaKey') && src.includes('boundSlider(home.xMin, home.xMax') && src.includes("passive: false"));
}

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
