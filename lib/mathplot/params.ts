/**
 * json:mathplot 블록 정리 — 모델이 준 JSON 을 그릴 수 있는 꼴로(PLAN_MATHPLOT_261213 §4).
 * 식은 여기서 한 번 파싱해 두고, 못 읽는 식은 카드 전체를 버리지 않고 그 식만 이유와 함께 표시한다.
 */
import { MathExprError, isFunctionName, parseExpr, usedVars, type Node } from './expr';

const MAX_CURVES = 6;
const MAX_PARAMS = 4;
const SPAN = { min: 1e-3, max: 1e6 } as const;
/** 화면 끝 좌표 상한 — 1e300 같은 값은 폭을 줄여도 눈금 간격이 부동소수 정밀도 아래가 된다 */
const COORD_MAX = 1e6;

export interface MathParam { name: string; value: number; min: number; max: number; step: number }
export interface MathCurve { label: string; expr: string; node?: Node; error?: string }
export interface MathView { xMin: number; xMax: number; yMin?: number; yMax?: number }
export interface MathPlotData {
    title?: string;
    curves: MathCurve[];
    params: MathParam[];
    view: MathView;
    /** 삼각함수가 있으면 x 눈금을 π 단위로 */
    piTicks: boolean;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const RESERVED = new Set(['x', 'y', 'e', 'pi']);

/** `y = …`, `f(x) = …` 처럼 좌변을 붙여 오는 경우가 많다 — 오른쪽만 */
export const stripLhs = (s: string) => s.replace(/^\s*(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=\s*/, '');

function normParams(raw: unknown): MathParam[] {
    if (!Array.isArray(raw)) return [];
    const out: MathParam[] = [];
    for (const p of raw) {
        if (out.length >= MAX_PARAMS || !p || typeof p !== 'object') continue;
        const o = p as Record<string, unknown>;
        const name = typeof o.name === 'string' ? o.name.trim() : '';
        if (!/^[A-Za-z][A-Za-z0-9_]{0,7}$/.test(name) || RESERVED.has(name) || isFunctionName(name.toLowerCase()) || out.some((q) => q.name === name)) continue;
        let min = num(o.min) ?? -5, max = num(o.max) ?? 5;
        if (min > max) [min, max] = [max, min];
        if (min === max) { min -= 1; max += 1; }
        const value = Math.min(max, Math.max(min, num(o.value) ?? (min + max) / 2));
        const span = max - min;
        let step = num(o.step) ?? 0;
        if (!(step > 0) || span / step > 1000 || span / step < 2) step = Number((span / 20).toPrecision(1));
        out.push({ name, value, min, max, step });
    }
    return out;
}

function normView(raw: unknown, trig: boolean): MathView {
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const dx = trig ? 2 * Math.PI : 10;
    let xMin = num(o.xMin) ?? -dx, xMax = num(o.xMax) ?? dx;
    if (xMin > xMax) [xMin, xMax] = [xMax, xMin];
    const span = Math.min(SPAN.max, Math.max(SPAN.min, xMax - xMin));
    const mid = Math.min(COORD_MAX, Math.max(-COORD_MAX, (xMin + xMax) / 2));
    if (xMax - xMin !== span || Math.abs(xMin) > COORD_MAX || Math.abs(xMax) > COORD_MAX) { xMin = mid - span / 2; xMax = mid + span / 2; }
    const view: MathView = { xMin, xMax };
    const yMin = num(o.yMin), yMax = num(o.yMax);
    if (yMin !== undefined && yMax !== undefined && yMax - yMin >= SPAN.min && yMax - yMin <= SPAN.max && Math.abs(yMin) <= COORD_MAX && Math.abs(yMax) <= COORD_MAX) {
        view.yMin = yMin; view.yMax = yMax;
    }
    return view;
}

/** 그릴 게 하나도 없으면 null(카드 대신 안내) */
export function normalizeMathPlot(raw: unknown): MathPlotData | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const params = normParams(o.params);
    const vars = ['x', ...params.map((p) => p.name)];
    const list = Array.isArray(o.expressions) ? o.expressions : Array.isArray(o.functions) ? o.functions : [];
    const curves: MathCurve[] = [];
    for (const item of list.slice(0, MAX_CURVES)) {
        const it = (typeof item === 'string' ? { expr: item } : item) as Record<string, unknown> | null;
        const src = typeof it?.expr === 'string' ? it.expr : typeof it?.expression === 'string' ? it.expression : '';
        const expr = stripLhs(src);
        const label = typeof it?.label === 'string' && it.label.trim() ? it.label.trim().slice(0, 40) : `y = ${expr}`;
        try {
            const node = parseExpr(expr, vars);
            if (!usedVars(node).has('x') && !params.length && !/\d/.test(expr)) throw new MathExprError('x 가 없는 식');
            curves.push({ label, expr, node });
        } catch (e) {
            curves.push({ label, expr, error: e instanceof MathExprError ? e.message : '읽을 수 없는 식' });
        }
    }
    if (!curves.some((c) => c.node)) return null;
    const trig = curves.some((c) => c.node && /\b(sin|cos|tan|sec|csc|cot)\b/.test(c.expr));
    const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 60) : undefined;
    return { title, curves, params, view: normView(o.view ?? o.viewport, trig), piTicks: trig };
}
