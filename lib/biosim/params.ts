/**
 * json:biosim 의 형식 판정 — 그릴 수 있으면 정규화한 값을, 모르는 type·빠진 값이면 null.
 * 숫자는 범위로 자른다(LLM 이 I=500 을 내도 그림이 깨지지 않게). 계산은 lib/biosim 이 한다.
 */
import type { HHParams } from './hodgkin-huxley';
import { pFromRecessive, type HWParams, type Observed } from './hardy-weinberg';
import type { SelParams } from './selection';
import { smallCycle, type LVParams } from './lotka-volterra';

export type BioSimData =
    | { type: 'hodgkin-huxley'; title?: string; parameters: HHParams }
    | { type: 'hardy-weinberg'; title?: string; parameters: HWParams }
    | { type: 'selection'; title?: string; parameters: SelParams }
    | { type: 'lotka-volterra'; title?: string; parameters: LVParams };
/** 구현된 type — 프롬프트가 알려 주는 목록과 같아야 한다(test-biosim 이 대조) */
export const BIOSIM_TYPES = ['hodgkin-huxley', 'hardy-weinberg', 'selection', 'lotka-volterra'] as const;

/** 한 답에 그리는 카드 상한 — 프롬프트의 "max 3" 과 같아야 한다(test-biosim 이 대조). 모델이 넘겨도 화면에서 자른다 */
export const MAX_BIOSIM_CARDS = 3;

export const HH_RANGE = { I: [0, 60], start: [0, 20], dur: [0.1, 50], T: [10, 100] } as const;
export const HH_DEFAULT: HHParams = { I: 10, start: 5, dur: 1, T: 30, ttx: false };

/** 자극이 끝난 뒤 재분극·과분극을 볼 여유 */
const AFTER_MS = 10;
/** 자극 길이 상한 — 시작 시각과 관찰 여유를 빼고도 T 상한(100 ms) 안에 들게 */
export const maxDur = (start: number) => Math.min(HH_RANGE.dur[1], HH_RANGE.T[1] - start - AFTER_MS);
/** 처음 입력과 슬라이더가 같이 쓴다 — 자극 뒤 10 ms 를 늘 남긴다(T 는 100 ms 까지) */
export const withObserveTime = (p: HHParams): HHParams => {
    const dur = Math.min(p.dur, maxDur(p.start));
    return { ...p, dur, T: Math.min(HH_RANGE.T[1], Math.max(p.T, p.start + dur + AFTER_MS)) };
};

// 0·1 은 한 대립유전자만 남은 상태라 곡선·격자가 뜻이 없다 — 양 끝을 조금 남긴다
export const P_RANGE = [0.001, 0.999] as const;
const HW_DEFAULT_P = 0.5;
/** 관찰 수 상한 — 표본 크기로 충분하고 χ² 계산이 넘치지 않게 */
const OBS_MAX = 1e7;
const SEL_RANGE = { fitness: [0, 10], generations: [10, 1000] } as const;
export const SEL_DEFAULT: SelParams = { p0: 0.1, fitness: { AA: 1, Aa: 1, aa: 0.8 }, generations: 100 };

const LV_RATE = [0.05, 5] as const;
const LV_COUNT = [0.01, 1e7] as const;
/** 포식률·전환 비율은 개체수 크기에 따라 자릿수가 달라진다 */
const LV_COEF = [1e-9, 100] as const;
const LV_T = [1, 1000] as const;
const LV_START = { prey: 10, pred: 5 };
const LV_CYCLES = 3;
const LV_MAX_CYCLES = 20;
const LV_FAR = 100;

const num = (v: unknown, [lo, hi]: readonly [number, number], fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

export const normalizeBioSim = (data: unknown): BioSimData | null => {
    if (!data || typeof data !== 'object') return null;
    const d = data as { type?: unknown; title?: unknown; parameters?: unknown };
    const title = typeof d.title === 'string' ? d.title.slice(0, 60) : undefined;
    const p = (d.parameters && typeof d.parameters === 'object' ? d.parameters : {}) as Record<string, unknown>;
    if (d.type === 'hodgkin-huxley') {
        const start = num(p.start, HH_RANGE.start, HH_DEFAULT.start);
        const dur = num(p.dur, HH_RANGE.dur, HH_DEFAULT.dur);
        return {
            type: 'hodgkin-huxley', title,
            parameters: withObserveTime({ I: num(p.I, HH_RANGE.I, HH_DEFAULT.I), start, dur, T: num(p.T, HH_RANGE.T, HH_DEFAULT.T), ttx: p.ttx === true }),
        };
    }
    if (d.type === 'hardy-weinberg') {
        const o = (p.observed && typeof p.observed === 'object' ? p.observed : null) as Record<string, unknown> | null;
        const cnt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(OBS_MAX, Math.max(0, v))) : NaN);
        const obs: Observed | null = o ? { AA: cnt(o.AA), Aa: cnt(o.Aa), aa: cnt(o.aa) } : null;
        if (obs && [obs.AA, obs.Aa, obs.aa].every(Number.isFinite) && obs.AA + obs.Aa + obs.aa > 0) {
            const n = obs.AA + obs.Aa + obs.aa;
            return { type: 'hardy-weinberg', title, parameters: { p: num((2 * obs.AA + obs.Aa) / (2 * n), P_RANGE, HW_DEFAULT_P), observed: obs } };
        }
        // p 가 있으면 p, 없으면 열성 표현형 빈도 q2 에서 역산
        const q2 = typeof p.q2 === 'number' && Number.isFinite(p.q2) && p.q2 > 0 && p.q2 < 1 ? p.q2 : null;
        const pv = typeof p.p === 'number' && Number.isFinite(p.p) ? p.p : q2 !== null ? pFromRecessive(q2) : HW_DEFAULT_P;
        // √ 역산의 0.98999… 가 슬라이더에 그대로 보이지 않게 소수 넷째 자리로
        return { type: 'hardy-weinberg', title, parameters: { p: Math.round(num(pv, P_RANGE, HW_DEFAULT_P) * 1e4) / 1e4 } };
    }
    if (d.type === 'selection') {
        const f = (p.fitness && typeof p.fitness === 'object' ? p.fitness : {}) as Record<string, unknown>;
        const w = (k: 'AA' | 'Aa' | 'aa') => num(f[k], SEL_RANGE.fitness, SEL_DEFAULT.fitness[k]);
        let fitness = { AA: w('AA'), Aa: w('Aa'), aa: w('aa') };
        // 셋 다 0 이면 아무도 살아남지 않는다 — 기본값으로
        if (fitness.AA + fitness.Aa + fitness.aa === 0) fitness = { ...SEL_DEFAULT.fitness };
        const m = Math.max(fitness.AA, fitness.Aa, fitness.aa);
        const r3 = (v: number) => Math.round((v / m) * 1000) / 1000;
        return {
            type: 'selection', title,
            parameters: {
                p0: num(p.p0, P_RANGE, SEL_DEFAULT.p0),
                // 최댓값 1 기준 상대 적합도, 슬라이더 눈금(0.001) — 약한 선택(0.995)이 중립으로 뭉개지지 않게
                fitness: { AA: r3(fitness.AA), Aa: r3(fitness.Aa), aa: r3(fitness.aa) },
                generations: Math.round(num(p.generations, SEL_RANGE.generations, SEL_DEFAULT.generations)),
            },
        };
    }
    if (d.type === 'lotka-volterra') {
        const prey0 = num(p.prey0, LV_COUNT, LV_START.prey), pred0 = num(p.pred0, LV_COUNT, LV_START.pred);
        const growth = num(p.growth, LV_RATE, 1), death = num(p.death, LV_RATE, 1.5);
        // 빠진 계수는 평형이 처음 개체수의 2배가 되게 — 1000마리로 물어도 바로 멸종하거나 폭발하지 않는다
        let predation = num(p.predation, LV_COEF, growth / (2 * pred0));
        let conversion = num(p.conversion, LV_COEF, death / (2 * prey0 * predation));
        // 평형에서 100배 넘게 떨어진 조합은 개체수가 0 에 붙은 선만 남는다 — 계수를 다시 정한다
        const far = (v: number) => v > LV_FAR || v < 1 / LV_FAR;
        if (far(prey0 * conversion * predation / death) || far(pred0 * predation / growth)) {
            predation = growth / (2 * pred0);
            conversion = death / (2 * prey0 * predation);
        }
        const name = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 12) : undefined);
        return {
            type: 'lotka-volterra', title,
            parameters: {
                prey0, pred0, growth, predation, conversion, death,
                // 주기가 수십 번 들어가면 선이 뭉쳐 읽을 수 없다
                T: Math.min(num(p.T, LV_T, Math.ceil(LV_CYCLES * smallCycle(growth, death))), Math.ceil(LV_MAX_CYCLES * smallCycle(growth, death))),
                preyName: name(p.preyName), predName: name(p.predName),
            },
        };
    }
    return null;
};
