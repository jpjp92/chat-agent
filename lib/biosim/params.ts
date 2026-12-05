/**
 * json:biosim 의 형식 판정 — 그릴 수 있으면 정규화한 값을, 모르는 type·빠진 값이면 null.
 * 숫자는 범위로 자른다(LLM 이 I=500 을 내도 그림이 깨지지 않게). 계산은 lib/biosim 이 한다.
 */
import type { HHParams } from './hodgkin-huxley';

export type BioSimData = { type: 'hodgkin-huxley'; title?: string; parameters: HHParams };
/** 구현된 type — 프롬프트가 알려 주는 목록과 같아야 한다(test-biosim 이 대조) */
export const BIOSIM_TYPES = ['hodgkin-huxley'] as const;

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
    return null;
};
