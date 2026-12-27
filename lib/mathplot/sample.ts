/**
 * 곡선 샘플링·좌표 범위·눈금 — 화면 폭 기준으로 점을 찍고, 점근선(tan·1/x)·계단(floor)에서 곡선을 끊는다
 * (PLAN_MATHPLOT_261213 §4). 범용 꺾은선이 불연속을 세로선으로 이어 그리던 문제를 여기서 막는다.
 */
import { evaluate, type Node } from './expr';

export type Pt = { x: number; y: number };

/** 점 상한 — 모바일에서 식 6개 × 이 수까지만 계산 */
const MAX_SAMPLES = 600;
const BISECT = 12;

const f = (node: Node, scope: Record<string, number>, x: number) => evaluate(node, { ...scope, x });

/**
 * 두 점 사이가 끊겼는가 — 값이 크게 벌어진 구간을 반으로 줄여 가며 본다. 연속이면 벌어짐이 구간과 함께 줄고,
 * 점근선·계단이면 아주 좁은 구간에서도 그대로 남는다. 가파르지만 연속인 곡선(x³ 끝자락)은 끊지 않는다.
 * 끊겼으면 끊긴 자리 바로 양옆의 두 점을 준다 — 축소해서 칸이 넓을 때 가지가 화면 끝까지 닿지 못하고 잘리지 않게.
 */
function broken(node: Node, scope: Record<string, number>, a: Pt, b: Pt, limit: number): [Pt, Pt] | null {
    let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
    for (let i = 0; i < BISECT; i++) {
        const xm = (x0 + x1) / 2, ym = f(node, scope, xm);
        if (!Number.isFinite(ym)) return [{ x: x0, y: y0 }, { x: x1, y: y1 }];
        if (Math.abs(ym - y0) >= Math.abs(y1 - ym)) { x1 = xm; y1 = ym; } else { x0 = xm; y0 = ym; }
    }
    return Math.abs(y1 - y0) > limit / 4 ? [{ x: x0, y: y0 }, { x: x1, y: y1 }] : null;
}

/**
 * [xMin, xMax] 를 n 칸으로 찍어 이어진 조각들로. NaN·±∞ 와 끊김에서 조각을 나눈다.
 * `yRange` 는 화면 세로 폭 — 이보다 크게 튀는 구간만 끊김 후보로 본다.
 */
export function sampleCurve(node: Node, scope: Record<string, number>, xMin: number, xMax: number, n: number, yRange: number): Pt[][] {
    const steps = Math.max(8, Math.min(MAX_SAMPLES, Math.round(n)));
    const segs: Pt[][] = [];
    let cur: Pt[] = [];
    let prev: Pt | null = null;
    // 후보 문턱은 낮게(계단 floor 의 1칸 뜀도 잡게), 진짜 끊김인지는 broken 의 이분 탐색이 가른다
    const limit = Math.max(yRange, 1e-9) * 0.02;
    for (let i = 0; i <= steps; i++) {
        const x = xMin + (xMax - xMin) * (i / steps);
        const y = f(node, scope, x);
        if (!Number.isFinite(y)) { if (cur.length) segs.push(cur); cur = []; prev = null; continue; }
        const pt = { x, y };
        const gap = prev && Math.abs(y - prev.y) > limit ? broken(node, scope, prev, pt, limit) : null;
        if (gap && prev) {
            if (gap[0].x > prev.x) cur.push(gap[0]);
            segs.push(cur);
            cur = gap[1].x < x ? [gap[1]] : [];
        }
        cur.push(pt);
        prev = pt;
    }
    if (cur.length) segs.push(cur);
    return segs.filter((s) => s.length > 1 || segs.length === 1);
}

/** y 범위 자동 — 위아래 2% 를 버려 점근선 근처의 큰 값이 화면을 납작하게 만들지 않게, 10% 여백 */
const Y_MAX = 1e6;

export function autoYRange(ys: number[]): [number, number] {
    const v = ys.filter(Number.isFinite).sort((a, b) => a - b);
    if (!v.length) return [-5, 5];
    const q = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
    let lo = q(0.02), hi = q(0.98);
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.1;
    lo -= pad; hi += pad;
    // 축이 가까우면 원점이 보이게 넓힌다 — 수학 그래프는 x축 위치가 읽는 기준이다
    if (lo > 0 && lo < (hi - lo) * 0.5) lo = -pad;
    if (hi < 0 && -hi < (hi - lo) * 0.5) hi = pad;
    // view 끝 좌표 상한(params COORD_MAX)과 같게 — 큰 값 함수도 눈금 간격이 정밀도 안에 든다
    lo = Math.max(-Y_MAX, Math.min(Y_MAX - 1, lo)); hi = Math.min(Y_MAX, Math.max(lo + 1, hi));
    return [lo, hi];
}

/** 눈금 개수 상한 — 정상 범위는 13개 안, 넘으면 계산이 이상한 것 */
const MAX_TICKS = 100;
// 개수로 돈다 — 인덱스가 2^53 을 넘으면 k++ 가 값을 바꾸지 못해 루프가 끝나지 않는다
const tickCountOk = (k0: number, k1: number) =>
    Number.isSafeInteger(k0) && Number.isSafeInteger(k1) && k1 - k0 >= 0 && k1 - k0 <= MAX_TICKS;

/** 1·2·5 × 10ⁿ 눈금 */
export function niceTicks(min: number, max: number, target = 6): number[] {
    const span = max - min;
    if (!(span > 0)) return [min];
    const raw = span / target, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => span / s <= target + 1) ?? 10 * mag;
    // 인덱스로 센다 — 값이 아주 크면(1e300 근처) t += step 이 부동소수 정밀도 아래라 멈추지 않는다
    const k0 = Math.ceil(min / step), k1 = Math.floor(max / step + 1e-9);
    if (!tickCountOk(k0, k1)) return [min, max];
    const out: number[] = [];
    for (let i = 0; i <= k1 - k0; i++) { const t = (k0 + i) * step; out.push(Math.abs(t) < step * 1e-9 ? 0 : Number(t.toPrecision(12))); }
    return out;
}

/** π/2 단위 눈금(삼각함수) — 범위가 넓으면 π, 2π, 5π, 10π … 단위. 축소해도 글자가 겹치지 않게 */
export function piTicks(min: number, max: number, maxTicks = 13): { v: number; label: string }[] {
    const half = Math.PI / 2;
    let step = half;
    for (let i = 1; i < 20 && (max - min) / step > maxTicks - 1; i++) step = Math.PI * [5, 1, 2][i % 3] * 10 ** (Math.ceil(i / 3) - 1);
    const k0 = Math.ceil(min / step), k1 = Math.floor((max + 1e-9) / step);
    if (!tickCountOk(k0, k1)) return [];
    const out: { v: number; label: string }[] = [];
    for (let i = 0; i <= k1 - k0; i++) {
        const k = k0 + i;
        const halves = Math.round((k * step) / half);
        out.push({ v: k * step, label: piLabel(halves) });
    }
    return out;
}

/** 반π 개수 → "−3π/2", "π", "0" */
export function piLabel(halves: number): string {
    if (halves === 0) return '0';
    const sign = halves < 0 ? '−' : '';
    const h = Math.abs(halves);
    if (h % 2 === 0) { const n = h / 2; return `${sign}${n === 1 ? '' : n}π`; }
    return `${sign}${h === 1 ? '' : h}π/2`;
}

/** 축 눈금 숫자 표기 — 부동소수 잔여 없이 */
export const fmtTick = (v: number) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(0) : String(Number(v.toPrecision(6)))).replace('-', '−');

/** 한 축의 눈금 글자 — 짧은 표기로 값이 달라지면(15000 → "2e+4") 축 전체를 눈금 간격만큼의 소수 자리로 */
export function tickLabels(ticks: number[]): string[] {
    const short = ticks.map(fmtTick), step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 0;
    if (!step || ticks.every((v, i) => Math.abs(Number(short[i].replace('−', '-')) - v) <= step * 1e-3)) return short;
    const digits = Math.min(12, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
    return ticks.map((v) => v.toFixed(digits).replace('-', '−'));
}
