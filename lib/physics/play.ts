/**
 * 포물선 재생 시각 — 경과 시간(ms) → 궤적 위 비율(0~1). 카드의 rAF 루프가 프레임마다 부르고, 하니스가 경계를 본다.
 * 실제 시간 그대로(1초 = 1초) 흐르되, 비행 시간이 길면 PLAY_MAX_MS 안에 끝나게 배속한다 — 20초 비행을 20초 기다리게 하지 않으려고.
 */
export const PLAY_MAX_MS = 4000;

/** 처음부터 끝까지 재생에 걸리는 시간 */
export const playDurationMs = (T: number) => Math.min(Math.max(T, 0) * 1000, PLAY_MAX_MS);

/** from = 재생을 시작(또는 이어서)한 비율. 끝(착지)에서 1로 멈춘다 */
export const playFrac = (elapsedMs: number, T: number, from = 0) => {
    const dur = playDurationMs(T);
    if (dur <= 0) return 1;
    return Math.min(1, Math.max(0, from + Math.max(0, elapsedMs) / dur));
};
