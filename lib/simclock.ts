/**
 * 시뮬레이션 재생 시계(순수) — 경과 시간(ms) → 진행률 0~1. 카드의 rAF 루프(`useSimClock`)가 프레임마다 부른다.
 * 포물선·충돌·경사면·심장 주기가 같은 규칙으로 재생되게 한 곳에 둔다. 배속·반복은 쓰는 카드가 생길 때 화면에 낸다.
 */
interface ClockOpts {
    /** 처음부터 끝까지 1배속으로 걸리는 시간 */
    durationMs: number;
    /** 재생을 시작(또는 이어서)한 진행률 */
    from?: number;
    speed?: number;
    /** 끝에 닿으면 처음으로(주기 운동). 아니면 1 에서 멈춘다 */
    loop?: boolean;
}

export const clockAt = (elapsedMs: number, { durationMs, from = 0, speed = 1, loop = false }: ClockOpts): number => {
    if (durationMs <= 0) return 1;
    const p = Math.max(0, from + (Math.max(0, elapsedMs) * speed) / durationMs);
    return loop ? p % 1 : Math.min(1, p);
};
