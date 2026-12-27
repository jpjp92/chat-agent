/**
 * 특징점 — 보이는 x 범위에서 꼭짓점·극값·절편·교점·점근선을 찾는다(PLAN_MATHPLOT_261213 §10-3).
 * 본문 숫자를 카드로 확인하는 자리라, 확실하지 않은 점은 찍지 않는다 — 빠뜨리는 쪽이 틀리는 쪽보다 낫다.
 */
import { evaluate, type Node } from './expr';
import { isNormalPdf } from './area';

type Fn = (x: number) => number;
type Scope = Record<string, number>;
export interface KeyPoint { x: number; y: number; of: number }
export interface Extremum extends KeyPoint { kind: 'vertex' | 'max' | 'min' }
export interface KeyPoints {
    extrema: Extremum[]; xInt: KeyPoint[]; yInt: KeyPoint[]; cross: KeyPoint[];
    vAsym: { x: number; of: number }[]; hAsym: { y: number; of: number }[];
}

/** 훑는 칸 수 — 화면 폭의 1/600 보다 가까운 두 점은 하나로 본다(화면에서도 약 1px) */
const CELLS = 600;
const ITER = 70;
/** 한 종류에 보이는 수 */
const MAX_EACH = 12;

const mag = (h: Fn): Fn => (x) => { const v = Math.abs(h(x)); return Number.isFinite(v) ? v : Infinity; };

/** 칸 경계를 조금 어긋나게 둔다 — 0·정수에서 정의되지 않는 식(1/x)이 많아 칸 끝이 그 자리에 걸리지 않게 */
const grid = (a: number, b: number) => Array.from({ length: CELLS + 1 }, (_, i) => i === 0 ? a : i === CELLS ? b : a + ((b - a) * (i + 0.137)) / CELLS);

const golden = (g: Fn, a: number, b: number) => {
    const r = (Math.sqrt(5) - 1) / 2;
    let c = b - r * (b - a), d = a + r * (b - a), gc = g(c), gd = g(d);
    for (let i = 0; i < ITER; i++) {
        if (gc <= gd) { b = d; d = c; gd = gc; c = b - r * (b - a); gc = g(c); } else { a = c; c = d; gc = gd; d = a + r * (b - a); gd = g(d); }
    }
    return (a + b) / 2;
};

/** 가까운 간단한 값(정수·분수·소수 셋째 자리·π/12 의 배수)들 */
const nice = (x: number, tol: number, pi: boolean) =>
    [1, 2, 3, 4, 10, 100, 1000, ...(pi ? [12 / Math.PI] : [])].map((u) => Math.round(x * u) / u + 0).filter((s) => Math.abs(s - x) <= tol);

/** 간단한 값에서 더 나빠지지 않으면 그 값으로 — 0.9999999 대신 1 */
const snap = (x: number, tol: number, slack: number, badness: Fn, pi: boolean) => nice(x, tol, pi).find((s) => badness(s) <= badness(x) + slack) ?? x;

/** 이웃한 칸마다 찍힌 점은 점이 아니라 구간이다(floor(x) = 0 인 [0, 1), 겹쳐 가는 두 곡선) */
const dropRuns = (xs: number[], cell: number) => {
    const out: number[] = [];
    for (let i = 0; i < xs.length;) {
        let j = i;
        while (j + 1 < xs.length && xs[j + 1] - xs[j] < cell * 1.6) j++;
        if (j - i < 3) out.push(...xs.slice(i, j + 1));
        i = j + 1;
    }
    return out;
};

/** h(x) = 0 인 자리. 전부 0 이면(같은 곡선) 빈 목록 */
export function findRoots(h: Fn, a: number, b: number, scale: number, pi = false): number[] {
    const w = b - a, xs = grid(a, b), ys = xs.map(h), size = mag(h), tol = 1e-9 * Math.max(scale, 1e-9), found: number[] = [];
    if (ys.every((y) => !Number.isFinite(y) || Math.abs(y) < tol)) return [];
    const add = (x0: number, wide = false, limit = tol) => {
        const x = snap(x0, wide ? 1e-3 * w : 1e-6 * w, 1e-3 * tol, size, pi);
        if (size(x) <= limit && !found.some((o) => Math.abs(o - x) < 1e-6 * w)) found.push(x);
    };
    // 화면 끝에 걸린 근(−2π~2π 의 sin x)은 부호가 바뀌는 칸이 없다
    for (const e of [a, b]) if (size(e) <= tol) add(e);
    for (let i = 0; i < CELLS; i++) {
        const p = ys[i], q = ys[i + 1], fp = Number.isFinite(p), fq = Number.isFinite(q);
        if (!fp && !fq) continue;
        if (p === 0) add(xs[i]);
        if (q === 0) add(xs[i + 1]);
        let l = xs[i], r = xs[i + 1];
        if (fp !== fq) {
            // 정의역 끝(√x). 그 끝에서 값이 없으면(x ln x 의 0) 다가가기만 하는 것이라 근이 아니다
            for (let k = 0; k < ITER; k++) { const m = (l + r) / 2; if (Number.isFinite(h(m)) === fp) l = m; else r = m; }
            const end = fp ? l : r;
            if (nice(end, 1e-9 * w, pi).every((s) => Number.isFinite(h(s)))) add(end, false, 100 * tol);
        } else if (p * q < 0) {
            for (let k = 0; k < ITER; k++) { const m = (l + r) / 2; if (Math.sign(h(m)) === Math.sign(p)) l = m; else r = m; }
            add(size(l) < size(r) ? l : r);
        } else if (i > 0 && Number.isFinite(ys[i - 1])) {
            const o = Math.abs(ys[i - 1]), P = Math.abs(p), Q = Math.abs(q);
            // 축에 닿기만 하는 근(x²)
            if (P <= o && P <= Q && (P < o || P < Q)) add(golden(size, xs[i - 1], xs[i + 1]), true);
        }
    }
    return dropRuns(found.sort((p, q) => p - q), w / CELLS);
}

/** 이차함수·절댓값 꼴이면 "꼭짓점" — 자리에서 d·2d·3d 떨어진 값의 비가 1:4:9 또는 1:2:3 이고 좌우가 같다 */
const isVertex = (f: Fn, x: number, w: number) => {
    const y = f(x), rise = (k: number) => f(x + k * 0.11 * w) - y, one = rise(1);
    const same = (u: number, v: number) => Math.abs(u - v) <= 1e-6 * Math.abs(one) * 9;
    return one !== 0 && [1, 2, 3].every((k) => same(rise(k), rise(-k)))
        && ((same(rise(2), 4 * one) && same(rise(3), 9 * one)) || (same(rise(2), 2 * one) && same(rise(3), 3 * one)));
};

export function findExtrema(f: Fn, a: number, b: number, scale: number, pi = false): Omit<Extremum, 'of'>[] {
    const w = b - a, xs = grid(a, b), ys = xs.map(f), eps = 1e-12 * Math.max(scale, 1e-9), out: Omit<Extremum, 'of'>[] = [];
    let dir = 0, at = 0;
    for (let i = 1; i <= CELLS; i++) {
        if (!Number.isFinite(ys[i]) || !Number.isFinite(ys[i - 1])) { dir = 0; continue; }
        const step = ys[i] - ys[i - 1];
        if (Math.abs(step) <= eps) continue;
        const s = Math.sign(step);
        // 평평한 구간이 길면 극값 하나로 말할 수 없다
        if (dir && s !== dir && i - at <= CELLS * 0.08) {
            const g: Fn = (x) => { const v = f(x); return Number.isFinite(v) ? s * v : Infinity; };
            const flat = i - at > 2, x0 = flat ? (xs[at] + xs[i - 1]) / 2 : golden(g, xs[at - 1], xs[i]);
            // 바닥이 평평하면(x¹⁰, x⁴ + 1) 가장 낮은 자리를 숫자로 못 가른다 — 그 폭 안의 간단한 값으로
            const x = snap(x0, flat ? (xs[i] - xs[at - 1]) / 2 : 1e-3 * w, eps, g, pi), y = f(x), e = 1e-7 * w;
            // 양옆이 이어질 때만 — 1/x² 의 치솟는 자리나 계단은 극값이 아니다
            const joined = [f(x - e), f(x + e)].every((v) => Number.isFinite(v) && Math.abs(v - y) <= 1e-3 * Math.max(scale, 1e-9));
            // 점근선 옆에서는 찾은 자리가 비탈일 수 있다(tan) — 양옆보다 정말 낮은지 다시 본다
            const lowest = [-1, 1].every((k) => g(x) <= g(x + k * 1e-4 * w) + eps);
            if (Number.isFinite(y) && joined && lowest) out.push({ x, y: Math.abs(y) < 1e-9 * scale ? 0 : y, kind: isVertex(f, x, w) ? 'vertex' : s > 0 ? 'min' : 'max' });
        }
        dir = s; at = i;
    }
    return out;
}

/** 다가갈수록 |f| 가 줄지 않는 폭으로 커지는가 — ln x 는 느리게, 1/x 는 빠르게 커진다. √x·계단은 멈춘다 */
const blowsUp = (f: Fn, x: number, side: 1 | -1, w: number) => {
    const v = [1e-3, 1e-5, 1e-7, 1e-9].map((d) => f(x + side * d * w));
    if (!v.every(Number.isFinite)) return false;
    const d = [1, 2, 3].map((i) => (v[i] - v[i - 1]) * Math.sign(v[3]));
    return d[0] > 0 && d[1] > 0.5 * d[0] && d[2] > 0.5 * d[1];
};

export function verticalAsymptotes(f: Fn, a: number, b: number, pi = false): number[] {
    const w = b - a, xs = grid(a, b), ys = xs.map(f), size = mag(f), out: number[] = [];
    const add = (x0: number) => {
        const x = nice(x0, 1e-6 * w, pi).find((s) => size(s) >= size(x0)) ?? x0;
        if (x >= a && x <= b && !out.some((o) => Math.abs(o - x) < 1e-6 * w) && (blowsUp(f, x, 1, w) || blowsUp(f, x, -1, w))) out.push(x);
    };
    for (let i = 0; i < CELLS; i++) {
        const p = ys[i], q = ys[i + 1], fp = Number.isFinite(p), fq = Number.isFinite(q);
        let l = xs[i], r = xs[i + 1];
        if (fp !== fq || (fp && fq && p * q < 0)) {
            const left: (m: number) => boolean = fp !== fq ? (m) => Number.isFinite(f(m)) === fp : (m) => Math.sign(f(m)) === Math.sign(p);
            for (let k = 0; k < ITER; k++) { const m = (l + r) / 2; if (left(m)) l = m; else r = m; }
            add((l + r) / 2);
        } else if (i > 0 && fp && fq && Number.isFinite(ys[i - 1]) && Math.abs(p) >= Math.abs(ys[i - 1]) && Math.abs(p) >= Math.abs(q)) {
            // 양쪽이 같은 부호로 치솟는 자리(1/x²)
            const x = golden((z) => -size(z), xs[i - 1], xs[i + 1]);
            if (size(x) > 1e6 * Math.max(Math.abs(p), 1e-9)) add(x);
        }
    }
    return out.sort((p, q) => p - q);
}

/** 멀리 갈수록 한 값으로 모이는가. 이미 그 값에 붙어 있는 곡선(max(x, 0))은 다가가는 것이 아니다 */
export function horizontalAsymptotes(f: Fn, a: number, b: number): number[] {
    const ys = grid(a, b).map(f), out: number[] = [];
    for (const d of [-1, 1]) {
        const [p, q, r] = [1e4, 1e6, 1e8].map((k) => f(d * k));
        if (![p, q, r].every(Number.isFinite) || Math.abs(r - q) > 1e-5 || Math.abs(q - p) > 1e-2) continue;
        const y = Math.abs(r - Math.round(r * 12) / 12) < 1e-6 ? Math.round(r * 12) / 12 + 0 : r;
        if (ys.filter((v) => v === y).length < 4 && !out.some((o) => Math.abs(o - y) < 1e-6)) out.push(y);
    }
    return out;
}

export function keyPoints(curves: { node?: Node; hidden?: boolean }[], scope: Scope, view: { xMin: number; xMax: number; yMin: number; yMax: number }, pi: boolean): KeyPoints {
    const { xMin: a, xMax: b } = view, scale = view.yMax - view.yMin;
    const out: KeyPoints = { extrema: [], xInt: [], yInt: [], cross: [], vAsym: [], hAsym: [] };
    const fns = curves.map((c) => { const n = c.node; return n && !c.hidden ? (x: number) => evaluate(n, { ...scope, x }) : null; });
    fns.forEach((f, of) => {
        if (!f) return;
        out.extrema.push(...findExtrema(f, a, b, scale, pi).map((e) => ({ ...e, of })));
        out.xInt.push(...findRoots(f, a, b, scale, pi).map((x) => ({ x, y: 0, of })));
        const y0 = a <= 0 && b >= 0 ? f(0) : NaN;
        if (Number.isFinite(y0)) out.yInt.push({ x: 0, y: y0, of });
        out.vAsym.push(...verticalAsymptotes(f, a, b, pi).map((x) => ({ x, of })));
        // 분포 곡선의 y = 0 은 가르칠 것이 아니라 바닥이다
        if (!isNormalPdf(curves[of].node!)) out.hAsym.push(...horizontalAsymptotes(f, a, b).map((y) => ({ y, of })));
        for (let j = of + 1; j < fns.length; j++) {
            const g = fns[j];
            if (g) out.cross.push(...findRoots((x) => f(x) - g(x), a, b, scale, pi).map((x) => ({ x, y: f(x), of })));
        }
    });
    // 세 곡선이 한 점에서 만나면 한 번만
    out.cross = out.cross.sort((p, q) => p.x - q.x).filter((p, i, all) => !i || Math.abs(p.x - all[i - 1].x) > 1e-6 * (b - a) || Math.abs(p.y - all[i - 1].y) > 1e-6 * scale);
    for (const k of ['extrema', 'xInt', 'yInt', 'cross', 'vAsym', 'hAsym'] as const) out[k].splice(MAX_EACH);
    return out;
}

/** 처음부터 켤 만큼 적은가 — 많으면 점이 곡선을 가린다 */
export const pointCount = (k: KeyPoints) => k.extrema.length + k.xInt.length + k.yInt.length + k.cross.length;

/** 좌표 표기 — 유효숫자 4자리로 다 적히지 않으면 앞에 ≈. 삼각함수의 x 는 π 의 배수로 */
export function fmtCoord(v: number, pi = false): string {
    if (Math.abs(v) < 1e-12) return '0';
    const k = Math.round((v * 12) / Math.PI);
    if (pi && k !== 0 && Math.abs(v - (k * Math.PI) / 12) < 1e-9 * Math.max(1, Math.abs(v))) {
        const gcd = (p: number, q: number): number => (q ? gcd(q, p % q) : p), g = gcd(Math.abs(k), 12), n = Math.abs(k) / g, d = 12 / g;
        return `${k < 0 ? '−' : ''}${n === 1 ? '' : n}π${d === 1 ? '' : `/${d}`}`;
    }
    const r = Number(v.toPrecision(4)), s = (Math.abs(r) < 1e-3 || Math.abs(r) >= 1e6 ? r.toExponential() : String(r)).replace('-', '−');
    return Math.abs(r - v) > 1e-9 * Math.max(1, Math.abs(v)) ? `≈${s}` : s;
}
/** "(1, −2)" · "≈(0.5774, −0.3849)" */
export const fmtPoint = (p: { x: number; y: number }, pi = false) => {
    const x = fmtCoord(p.x, pi), y = fmtCoord(p.y);
    return `${x.startsWith('≈') || y.startsWith('≈') ? '≈' : ''}(${x.replace('≈', '')}, ${y.replace('≈', '')})`;
};
