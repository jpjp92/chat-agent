/**
 * json:mathplot 블록 정리 — 모델이 준 JSON 을 그릴 수 있는 꼴로(PLAN_MATHPLOT_261213 §4).
 * 식은 여기서 한 번 파싱해 두고, 못 읽는 식은 카드 전체를 버리지 않고 그 식만 이유와 함께 표시한다.
 */
import { MathExprError, evaluate, isFunctionName, parseExpr, usedVars, type Node } from './expr';
import { isNormalPdf, normalParams, type MathArea } from './area';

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
    /** 칠할 구간(§9) — 없거나 이상하면 그래프만 */
    area?: MathArea;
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

/** 끝 값 — 숫자, "inf", 또는 "pi/2"·"mu + sigma" 같은 식(매개변수는 처음 값) */
function normBound(raw: unknown, init: Record<string, number>): number | null {
    if (typeof raw === 'string') {
        const m = /^\s*([-+−]?)\s*(?:inf(?:inity)?|∞)\s*$/i.exec(raw);
        if (m) return m[1] && m[1] !== '+' ? -Infinity : Infinity;
        try { const v = evaluate(parseExpr(raw, Object.keys(init)), init); return Math.abs(v) <= COORD_MAX ? v : null; } catch { return null; }
    }
    return typeof raw === 'number' && Math.abs(raw) <= COORD_MAX ? raw : null;
}

function normArea(raw: unknown, curves: MathCurve[], init: Record<string, number>): MathArea | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const o = raw as Record<string, unknown>;
    const of = num(o.of) ?? 0, node = curves[of]?.node;
    if (!node) return undefined;
    const prob = isNormalPdf(node);
    // 확률은 한쪽 끝을 안 적으면 그쪽으로 끝없이 — "130 이상" 을 from 만으로 쓰기도 한다
    const from = o.from === undefined && prob && o.to !== undefined ? -Infinity : normBound(o.from, init);
    const to = o.to === undefined && prob && o.from !== undefined ? Infinity : normBound(o.to, init);
    if (from === null || to === null || from === to) return undefined;
    // 일반 함수의 무한 구간은 수렴 판정이 따로 필요하다 — 칠하지 않는다
    if (!prob && !(Number.isFinite(from) && Number.isFinite(to))) return undefined;
    return { of, from, to, prob };
}

/** 칠할 구간이 화면에 들어오게 — 모델이 범위를 안 줬으면 구간(분포는 평균 ±4σ)에 맞춘다 */
function viewForArea(view: MathView, given: boolean, area: MathArea, node: Node, init: Record<string, number>): MathView {
    const ends = [area.from, area.to].filter(Number.isFinite);
    let { xMin, xMax } = view;
    if (!given) {
        const { mu, sigma } = normalParams(node, init);
        if (area.prob && sigma > 0) { xMin = mu - 4 * sigma; xMax = mu + 4 * sigma; }
        else { const w = Math.abs(area.to - area.from) / 2; xMin = Math.min(...ends) - w; xMax = Math.max(...ends) + w; }
    }
    const pad = (Math.max(xMax, ...ends) - Math.min(xMin, ...ends)) * 0.05;
    for (const e of ends) { if (e < xMin) xMin = e - pad; if (e > xMax) xMax = e + pad; }
    const out: MathView = { xMin: Math.max(-COORD_MAX, xMin), xMax: Math.min(COORD_MAX, xMax) };
    if (view.yMin !== undefined && view.yMax !== undefined) { out.yMin = Math.min(0, view.yMin); out.yMax = Math.max(0, view.yMax); }
    return out;
}

/** 그릴 게 하나도 없으면 null(카드 대신 안내) */
export function normalizeMathPlot(raw: unknown): MathPlotData | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const declared = normParams(o.params);
    const vars = ['x', ...declared.map((p) => p.name)];
    const list = Array.isArray(o.expressions) ? o.expressions : Array.isArray(o.functions) ? o.functions : [];
    const curves: MathCurve[] = [];
    for (const item of list.slice(0, MAX_CURVES)) {
        const it = (typeof item === 'string' ? { expr: item } : item) as Record<string, unknown> | null;
        const src = typeof it?.expr === 'string' ? it.expr : typeof it?.expression === 'string' ? it.expression : '';
        const expr = stripLhs(src);
        const label = typeof it?.label === 'string' && it.label.trim() ? it.label.trim().slice(0, 40) : `y = ${expr}`;
        try {
            const node = parseExpr(expr, vars);
            if (!usedVars(node).has('x') && !declared.length && !/\d/.test(expr)) throw new MathExprError('x 가 없는 식');
            curves.push({ label, expr, node });
        } catch (e) {
            curves.push({ label, expr, error: e instanceof MathExprError ? e.message : '읽을 수 없는 식' });
        }
    }
    if (!curves.some((c) => c.node)) return null;
    // 식에 숫자를 직접 쓰고 매개변수를 따로 달면 움직여도 아무 일이 없는 슬라이더가 된다 — 쓰인 것만 남긴다
    const used = new Set(curves.flatMap((c) => c.node ? [...usedVars(c.node)] : []));
    const params = declared.filter((p) => used.has(p.name));
    const trig = curves.some((c) => c.node && /\b(sin|cos|tan|sec|csc|cot)\b/.test(c.expr));
    const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 60) : undefined;
    const rawView = o.view ?? o.viewport, view = normView(rawView, trig);
    // 구간 끝은 안 쓰인 매개변수로도 적을 수 있다("mu + sigma")
    const init = Object.fromEntries(declared.map((p) => [p.name, p.value]));
    const area = normArea(o.area, curves, init);
    if (!area) return { title, curves, params, view, piTicks: trig };
    const v = rawView as Record<string, unknown> | undefined, given = num(v?.xMin) !== undefined && num(v?.xMax) !== undefined;
    return { title, curves, params, view: viewForArea(view, given, area, curves[area.of].node!, init), piTicks: trig, area };
}
