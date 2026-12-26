/**
 * 구간 넓이 — 정적분·넓이와 정규분포 구간 확률(PLAN_MATHPLOT_261213 §9). 둘 다 곡선 아래 넓이라 같은 적분기를 쓴다.
 * 값을 정할 수 없으면(발산·정의 안 됨) 숫자 대신 null — 틀린 숫자를 보여 주는 것보다 낫다.
 */
import { evaluate, usedVars, type Node } from './expr';
import { sampleCurve, type Pt } from './sample';

type Scope = Record<string, number>;
/** `of` = 몇 번째 곡선. from·to 의 ±∞ 는 확률(prob)에서만 */
export interface MathArea { of: number; from: number; to: number; prob: boolean }

// 가우스-크론로드 15점 — 절점(대칭의 한쪽)·가중치, 홀수 번째는 7점 가우스와 겹친다
const X = [0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993944, 0.5860872354676911, 0.4058451513773972, 0.2077849550078985, 0];
const K = [0.02293532201052922, 0.06309209262997855, 0.1047900103222502, 0.1406532597155259, 0.1690047266392679, 0.1903505780647854, 0.2044329400752989, 0.2094821410847278];
const G = [0.1294849661688697, 0.2797053914892767, 0.3818300505051189, 0.4179591836734694];
const TOL = 1e-7;
/** 계산 상한 — 발산하는 구간은 여기까지 와도 오차가 줄지 않는다 */
const MAX_EVALS = 6000;

/** ∫ₐᵇ f — 오차가 큰 칸부터 반으로 나눈다. a > b 면 부호가 바뀐다 */
export function integrate(f: (x: number) => number, a: number, b: number, splits: number[] = []): number | null {
    if (a === b) return 0;
    if (a > b) { const v = integrate(f, b, a, splits); return v === null ? null : -v; }
    let evals = 0;
    const cell = (l: number, r: number) => {
        const c = (l + r) / 2, h = (r - l) / 2;
        // sin(x)/x 의 0 처럼 한 점만 빠진 곳에 절점이 걸리면 바로 옆을 본다 — 진짜 발산이면 칸을 나눠도 줄지 않아 걸러진다
        const at = (x: number) => { const y = f(x); return Number.isFinite(y) ? y : f(x + h * 1e-7); };
        let k = 0, g = 0;
        for (let i = 0; i < 8; i++) {
            const y = i === 7 ? at(c) : at(c - h * X[i]) + at(c + h * X[i]);
            k += K[i] * y;
            if (i % 2) g += G[(i - 1) / 2] * y;
        }
        evals += 15;
        return { l, r, v: k * h, e: Math.abs(k - g) * h };
    };
    const pts = [a, ...splits.filter((s) => s > a && s < b).sort((p, q) => p - q), b];
    const cells: ReturnType<typeof cell>[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const w = (pts[i + 1] - pts[i]) / 4;
        for (let j = 0; j < 4; j++) cells.push(cell(pts[i] + w * j, pts[i] + w * (j + 1)));
    }
    for (;;) {
        let v = 0, e = 0, worst = 0;
        cells.forEach((c, i) => { v += c.v; e += c.e; if (c.e > cells[worst].e) worst = i; });
        if (!Number.isFinite(v) || !Number.isFinite(e)) return null;
        if (e <= TOL * Math.max(1, Math.abs(v))) return v;
        if (evals >= MAX_EVALS) return null;
        const [w] = cells.splice(worst, 1), c = (w.l + w.r) / 2;
        cells.push(cell(w.l, c), cell(c, w.r));
    }
}

/** 확률로 읽어도 되는 곡선인가 — `normpdf` 하나로만 된 식(`2*normpdf(x)` 는 확률밀도가 아니다) */
export const isNormalPdf = (n: Node) =>
    n.k === 'call' && n.fn === 'normpdf' && n.args[0].k === 'var' && n.args[0].name === 'x' && n.args.slice(1).every((a) => !usedVars(a).has('x'));

export const normalParams = (n: Node, scope: Scope) => {
    const [mu, sigma] = n.k === 'call' && n.args.length === 3 ? [evaluate(n.args[1], scope), evaluate(n.args[2], scope)] : [0, 1];
    return { mu, sigma };
};

/** signed = 정적분(축 아래는 음수), area = 넓이(늘 양수). 확률이면 둘이 같고 0~1 */
export function areaValue(node: Node, scope: Scope, { from, to, prob }: Pick<MathArea, 'from' | 'to' | 'prob'>): { signed: number; area: number } | null {
    const f = (x: number) => evaluate(node, { ...scope, x });
    if (prob) {
        const { mu, sigma } = normalParams(node, scope);
        if (!(sigma > 0) || !Number.isFinite(mu)) return null;
        // ±∞ 는 10σ 로 — 버리는 확률이 1e-22 아래다. 평균에서 나눠 좁은 봉우리를 건너뛰지 않게
        const lo = Math.max(Math.min(from, to), mu - 10 * sigma), hi = Math.min(Math.max(from, to), mu + 10 * sigma);
        const p = lo >= hi ? 0 : integrate(f, lo, hi, [mu]);
        return p === null ? null : { signed: Math.min(1, p), area: Math.min(1, p) };
    }
    const signed = integrate(f, from, to);
    if (signed === null) return null;
    const area = integrate((x) => Math.abs(f(x)), Math.min(from, to), Math.max(from, to));
    if (area === null) return null;
    // sin 한 주기의 −4e-16 같은 계산 찌꺼기는 0 으로
    return { signed: Math.abs(signed) <= 1e-6 * area ? 0 : signed, area };
}

/** 칠할 곡선 조각 — 화면 안쪽만, 끊긴 곳에서는 조각을 나눠 점근선 너머로 번지지 않게 */
export function areaSegments(node: Node, scope: Scope, { from, to }: Pick<MathArea, 'from' | 'to'>, xMin: number, xMax: number, n: number, yRange: number): Pt[][] {
    const lo = Math.max(xMin, Math.min(from, to)), hi = Math.min(xMax, Math.max(from, to));
    return hi > lo ? sampleCurve(node, scope, lo, hi, n * (hi - lo) / (xMax - xMin), yRange).filter((s) => s.length > 1) : [];
}

/** 넓이의 바닥(y = 0)이 늘 보이게 */
export const withAxis = ([lo, hi]: [number, number]): [number, number] => {
    const a = Math.min(0, lo), b = Math.max(0, hi), pad = (b - a) * 0.06;
    return [lo > 0 ? -pad : lo, hi < 0 ? pad : hi];
};

/** 분포의 세로 범위 — 퍼짐(σ)을 바꿀 수 있으면 줄였을 때 높아질 봉우리 자리를 남긴다 */
export const normalYRange = (node: Node, scope: Scope): [number, number] => {
    const { mu, sigma } = normalParams(node, scope);
    const top = evaluate(node, { ...scope, x: mu }) * (usedVars(node).size > 1 && node.k === 'call' && usedVars(node.args[2]).size ? 1.6 : 1.15);
    return sigma > 0 && Number.isFinite(top) ? [-top * 0.04, top] : [-0.1, 1];
};

/** 끝 슬라이더 — 보이는 x 범위를 1·2·5 간격(삼각함수는 π/12)으로 */
export function boundSlider(xMin: number, xMax: number, pi: boolean) {
    const raw = (xMax - xMin) / 100, mag = 10 ** Math.floor(Math.log10(raw));
    const step = pi ? Math.PI / 12 : Number(([1, 2, 5, 10].find((m) => m * mag >= raw * 0.999)! * mag).toPrecision(3));
    const tidy = (k: number) => Number((k * step).toPrecision(12));
    return { min: tidy(Math.ceil(xMin / step - 1e-9)), max: tidy(Math.floor(xMax / step + 1e-9)), step };
}

const minus = (s: string) => s.replace('-', '−');
/** 값 표기 — 유효숫자 4자리 */
export const fmtValue = (v: number) => minus(v !== 0 && (Math.abs(v) < 1e-4 || Math.abs(v) >= 1e7) ? v.toExponential(2) : String(Number(v.toPrecision(4))));

/** 끝 값 표기 — 삼각함수면 π/12 의 배수를 분수로("2π/3") */
export function fmtBound(v: number, pi: boolean): string {
    if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
    const k = Math.round((v * 12) / Math.PI);
    if (pi && k !== 0 && Math.abs(v - (k * Math.PI) / 12) < 1e-6) {
        const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
        const g = gcd(Math.abs(k), 12), num = Math.abs(k) / g, den = 12 / g;
        return `${k < 0 ? '−' : ''}${num === 1 ? '' : num}π${den === 1 ? '' : `/${den}`}`;
    }
    return minus(String(Number(v.toPrecision(5))));
}

export const probLabel = (from: number, to: number): string => {
    const a = Math.min(from, to), b = Math.max(from, to), s = (v: number) => fmtBound(v, false);
    if (a === -Infinity) return b === Infinity ? 'P(−∞ < X < ∞)' : `P(X ≤ ${s(b)})`;
    return b === Infinity ? `P(X ≥ ${s(a)})` : `P(${s(a)} ≤ X ≤ ${s(b)})`;
};
export const fmtProb = (p: number) => (p > 0 && p < 1e-4 ? '< 0.0001' : p < 1 && p > 0.9999 ? '> 0.9999' : p.toFixed(4));
export const fmtPercent = (p: number) => (p > 0 && p < 1e-4 ? '< 0.01%' : p < 1 && p > 0.9999 ? '> 99.99%' : `${(p * 100).toFixed(2)}%`);
