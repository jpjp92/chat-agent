/**
 * 자연선택 — 한 유전자 두 대립유전자, 무한 집단(부동·돌연변이 없음), 생존 선택의 세대 재귀.
 * p' = (p²·w_AA + pq·w_Aa) / w̄ — 곡선을 손으로 정하지 않고 이 식을 세대마다 푼다.
 */
export interface Fitness { AA: number; Aa: number; aa: number }
export interface SelParams { p0: number; fitness: Fitness; generations: number }
type SelKind = 'neutral' | 'directional' | 'overdominance' | 'underdominance';
interface SelResult {
    p: number[];
    wbar: number[];
    kind: SelKind;
    /** 이형접합이 가장 높거나(안정) 가장 낮을 때(불안정)의 내부 평형 */
    equilibrium: { p: number; stable: boolean } | null;
    /** 방향성일 때 늘어나는 대립유전자 */
    favored: 'A' | 'a' | null;
}

const EPS = 1e-12;

/** 상대 적합도 — 최댓값을 1로(값의 비만 동역학을 정한다) */
export const relFitness = (w: Fitness): Fitness => {
    const m = Math.max(w.AA, w.Aa, w.aa);
    return m > 0 ? { AA: w.AA / m, Aa: w.Aa / m, aa: w.aa / m } : { AA: 1, Aa: 1, aa: 1 };
};

export const classify = (w: Fitness): Pick<SelResult, 'kind' | 'equilibrium' | 'favored'> => {
    const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    if (same(w.AA, w.Aa) && same(w.Aa, w.aa)) return { kind: 'neutral', equilibrium: null, favored: null };
    const over = w.Aa > w.AA + 1e-9 && w.Aa > w.aa + 1e-9;
    const under = w.Aa < w.AA - 1e-9 && w.Aa < w.aa - 1e-9;
    if (over || under) {
        const p = (w.Aa - w.aa) / (2 * w.Aa - w.AA - w.aa);
        return { kind: over ? 'overdominance' : 'underdominance', equilibrium: { p, stable: over }, favored: null };
    }
    // 이형접합이 두 동형접합 사이(같은 값 포함) — 더 높은 동형접합 쪽 대립유전자가 고정된다
    return { kind: 'directional', equilibrium: null, favored: w.AA > w.aa ? 'A' : 'a' };
};

export function selection(params: SelParams): SelResult {
    const w = relFitness(params.fitness);
    const p: number[] = [params.p0], wbar: number[] = [];
    for (let g = 0; g < params.generations; g++) {
        const x = p[g], y = 1 - x;
        const wb = x * x * w.AA + 2 * x * y * w.Aa + y * y * w.aa;
        wbar.push(wb);
        // 모든 개체 적합도 0 이면 다음 세대가 없다 — 빈도를 그대로 둔다
        p.push(wb > EPS ? (x * x * w.AA + x * y * w.Aa) / wb : x);
    }
    const last = p[p.length - 1];
    wbar.push(last * last * w.AA + 2 * last * (1 - last) * w.Aa + (1 - last) ** 2 * w.aa);
    return { p, wbar, ...classify(w) };
}

/** 빈도가 처음 target 이상(또는 1 − target 이하)이 되는 세대 — 범위 안에서 못 가면 null */
export const generationsTo = (p: number[], target: number, allele: 'A' | 'a') => {
    const i = p.findIndex(v => (allele === 'A' ? v >= target : 1 - v >= target));
    return i < 0 ? null : i;
};
