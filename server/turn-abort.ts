import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * 요청 단위 "응답 중지" 신호 — PLAN_STOP_RESPONSE_261218 §2.
 *
 * 사용자가 ■ 를 누르거나 연결이 끊기면 route.ts 가 이 신호를 abort 한다. 모델 호출은 저마다
 * 시간 상한 신호만 갖고 있어, 그 신호에 이것을 합쳐야 생성이 실제로 멈춘다.
 * 호출처를 인자로 바꾸지 않으려고 key-tier.ts 처럼 AsyncLocalStorage 를 쓴다 — 감싸지 않은 경로
 * (프로브·다른 라우트)는 신호가 없어 지금과 같다.
 * `server-only` 표시는 두지 않는다 — openai/chat.ts 를 직접 부르는 하니스가 조건 없이 불러온다(비밀이 없는 순수 모듈).
 */
const store = new AsyncLocalStorage<AbortSignal>();

export const runWithTurnSignal = <T>(signal: AbortSignal, fn: () => T): T => store.run(signal, fn);

/** 이번 턴이 중지됐는가 — 중지 뒤엔 재시도·폴백하지 않는다(시간 초과로 오인하면 다시 생성한다) */
export const isTurnAborted = (): boolean => store.getStore()?.aborted === true;

/** 호출의 시간 상한 신호에 턴 중지 신호를 합친다. 턴 밖이면 그대로 */
export const withTurnAbort = (signal: AbortSignal): AbortSignal => {
    const turn = store.getStore();
    return turn ? AbortSignal.any([signal, turn]) : signal;
};
