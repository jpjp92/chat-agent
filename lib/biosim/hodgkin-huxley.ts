/**
 * Hodgkin–Huxley(1952) 막전위 — 오징어 거대축삭 표준 매개변수, 휴지전위 −65 mV 기준.
 * 곡선을 손으로 맞추지 않고 미분방정식을 푼다(PLAN_BIO_DIAGRAM_261129 §6) — TTX·자극 길이를 바꾸면 결과가 따라 바뀌어야 한다.
 */
export interface HHParams {
    /** 자극 전류 µA/cm² */
    I: number;
    /** 자극 시작 ms */
    start: number;
    /** 자극 길이 ms */
    dur: number;
    /** 전체 시간 ms */
    T: number;
    /** TTX — 나트륨 통로 차단(gNa = 0) */
    ttx: boolean;
}

interface HHSample { t: number; v: number; gNa: number; gK: number }
interface HHResult { samples: HHSample[]; peak: number; min: number; spikes: number }

const G_NA = 120, G_K = 36, G_L = 0.3, E_NA = 50, E_K = -77, E_L = -54.387;
const DT = 0.01;
/** 그림용으로 남기는 간격(단계 수) — 0.05 ms */
const KEEP = 5;

// (v+40)/(1−e^…) 는 v = −40 에서 0/0 — 극한값으로 바꾼다
const ratio = (x: number, k: number, lim: number) => (Math.abs(x) < 1e-7 ? lim : x / (1 - Math.exp(-x / k)));
const am = (v: number) => 0.1 * ratio(v + 40, 10, 10);
const bm = (v: number) => 4 * Math.exp(-(v + 65) / 18);
const ah = (v: number) => 0.07 * Math.exp(-(v + 65) / 20);
const bh = (v: number) => 1 / (1 + Math.exp(-(v + 35) / 10));
const an = (v: number) => 0.01 * ratio(v + 55, 10, 10);
const bn = (v: number) => 0.125 * Math.exp(-(v + 65) / 80);

export function hodgkinHuxley(p: HHParams): HHResult {
    const gNaMax = p.ttx ? 0 : G_NA;
    let v = -65;
    let m = am(v) / (am(v) + bm(v)), h = ah(v) / (ah(v) + bh(v)), n = an(v) / (an(v) + bn(v));
    const samples: HHSample[] = [];
    const steps = Math.round(p.T / DT);
    let peak = v, min = v, spikes = 0, above = false;
    for (let i = 0; i <= steps; i++) {
        const t = i * DT;
        const gNa = gNaMax * m ** 3 * h, gK = G_K * n ** 4;
        if (i % KEEP === 0) samples.push({ t, v, gNa, gK });
        peak = Math.max(peak, v); min = Math.min(min, v);
        // 0 mV 를 위로 넘을 때 한 번 센다
        if (!above && v > 0) { spikes++; above = true; } else if (above && v < -20) above = false;
        const iExt = t >= p.start && t < p.start + p.dur ? p.I : 0;
        const dv = iExt - gNa * (v - E_NA) - gK * (v - E_K) - G_L * (v - E_L);
        m += DT * (am(v) * (1 - m) - bm(v) * m);
        h += DT * (ah(v) * (1 - h) - bh(v) * h);
        n += DT * (an(v) * (1 - n) - bn(v) * n);
        v += DT * dv;
    }
    return { samples, peak, min, spikes };
}
