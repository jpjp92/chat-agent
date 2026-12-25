/**
 * 공급자가 "사용량 제한"으로 거절한 오류인가 — SDK 마다 status 로 오기도, 문구에만 있기도 하다.
 * 키 교체·모델 내리기가 이 판정에 걸려 있다. 좁히면 막힌 키를 계속 쓰고, 넓히면 멀쩡한 키를 쉬게 한다.
 */
export const isRateLimitError = (err: any): boolean => {
    const message = String(err?.message ?? '');
    return err?.status === 429 || message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
};
