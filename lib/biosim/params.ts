/**
 * json:biosim 의 형식 판정 — 그릴 수 있으면 정규화한 값을, 모르는 type·빠진 값이면 null.
 * 숫자는 범위로 자른다(LLM 이 I=500 을 내도 그림이 깨지지 않게). 계산은 lib/biosim 이 한다.
 */
import type { HHParams } from './hodgkin-huxley';

export type BioSimData = { type: 'hodgkin-huxley'; title?: string; parameters: HHParams };

export const HH_RANGE = { I: [0, 60], start: [0, 20], dur: [0.1, 50], T: [10, 100] } as const;
export const HH_DEFAULT: HHParams = { I: 10, start: 5, dur: 1, T: 30, ttx: false };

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
        // 자극이 끝난 뒤 반응을 볼 여유(10 ms)는 남긴다
        const T = Math.max(num(p.T, HH_RANGE.T, HH_DEFAULT.T), Math.min(HH_RANGE.T[1], start + dur + 10));
        return {
            type: 'hodgkin-huxley', title,
            parameters: { I: num(p.I, HH_RANGE.I, HH_DEFAULT.I), start, dur, T, ttx: p.ttx === true },
        };
    }
    return null;
};
