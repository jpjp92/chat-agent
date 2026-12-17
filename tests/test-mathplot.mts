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
import { autoYRange, niceTicks, piLabel, piTicks, sampleCurve } from '../lib/mathplot/sample';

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

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
