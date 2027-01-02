/**
 * 로트카–볼테라 포식자–먹이 — dN/dt = rN − aNP, dP/dt = e·aNP − mP.
 * 개체수가 0 가까이 내려갔다가 치솟으므로 ln N·ln P 로 푼다(음수가 되지 않고, 바닥에서도 정밀도를 잃지 않는다).
 */
export interface LVParams {
    prey0: number; pred0: number;
    /** 먹이 증가율 r */
    growth: number;
    /** 포식률 a */
    predation: number;
    /** 잡아먹은 먹이가 포식자로 바뀌는 비율 e */
    conversion: number;
    /** 포식자 사망률 m */
    death: number;
    /** 그리는 시간 */
    T: number;
    preyName?: string; predName?: string;
}
interface LVSample { t: number; prey: number; pred: number }
interface LVResult {
    samples: LVSample[];
    /** 둘 다 변하지 않는 개체수 — 한 주기의 평균과 같다 */
    equilibrium: { prey: number; pred: number };
    /** 먹이가 가장 많은 때의 간격. 평형에서 시작하면 null */
    period: number | null;
    /** T 안에서 먹이가 가장 많은 때들 */
    preyPeaks: number[];
}

const SAMPLES = 800;
/** 한 걸음에 ln N·ln P 가 바뀌는 크기 상한 — 치솟는 구간만 잘게 나눈다 */
const MAX_CHANGE = 0.02;
const MAX_STEPS = 200_000;

/** 평형 가까이에서의 주기 2π/√(rm) — 그릴 시간을 정할 때 쓴다 */
export const smallCycle = (growth: number, death: number) => 2 * Math.PI / Math.sqrt(growth * death);

/** 시간이 흘러도 변하지 않는 값(보존량). 계산이 맞는지 검사할 때 쓴다 */
export const invariant = (p: LVParams, prey: number, pred: number) =>
    p.conversion * p.predation * prey - p.death * Math.log(prey) + p.predation * pred - p.growth * Math.log(pred);

export function lotkaVolterra(p: LVParams): LVResult {
    const { growth: r, predation: a, death: m } = p, ea = p.conversion * a;
    const equilibrium = { prey: m / ea, pred: r / a };
    const dx = (y: number) => r - a * Math.exp(y), dy = (x: number) => ea * Math.exp(x) - m;
    let x = Math.log(p.prey0), y = Math.log(p.pred0), t = 0, steps = 0;
    const samples: LVSample[] = [{ t: 0, prey: p.prey0, pred: p.pred0 }];
    const peaks: number[] = [];
    const still = Math.abs(p.prey0 / equilibrium.prey - 1) < 1e-6 && Math.abs(p.pred0 / equilibrium.pred - 1) < 1e-6;
    const gap = p.T / SAMPLES;
    // 주기가 그리는 시간보다 길면 두 번째 꼭대기까지 더 푼다
    for (let i = 1; (i <= SAMPLES || (!still && peaks.length < 2)) && steps < MAX_STEPS; i++) {
        const end = i * gap;
        while (t < end && steps < MAX_STEPS) {
            const rate = Math.max(r + a * Math.exp(y), m + ea * Math.exp(x));
            const last = end - t <= MAX_CHANGE / rate, h = last ? end - t : MAX_CHANGE / rate;
            const k1 = dx(y), l1 = dy(x), k2 = dx(y + h * l1 / 2), l2 = dy(x + h * k1 / 2);
            const k3 = dx(y + h * l2 / 2), l3 = dy(x + h * k2 / 2), k4 = dx(y + h * l3), l4 = dy(x + h * k3);
            x += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
            y += h * (l1 + 2 * l2 + 2 * l3 + l4) / 6;
            // 먹이의 증가율이 양수에서 음수로 바뀌는 때 = 가장 많은 때. 한 걸음 안은 직선으로 나눈다
            const after = dx(y);
            if (!still && k1 > 0 && after <= 0) peaks.push(t + h * k1 / (k1 - after));
            t = last ? end : t + h;
            steps++;
        }
        if (i <= SAMPLES && t >= end) samples.push({ t, prey: Math.exp(x), pred: Math.exp(y) });
    }
    return { samples, equilibrium, period: peaks.length > 1 ? peaks[1] - peaks[0] : null, preyPeaks: peaks.filter(v => v <= p.T) };
}
