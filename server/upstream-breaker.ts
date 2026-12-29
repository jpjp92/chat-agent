/**
 * 외부 공공 API 차단기 — 한 번 실패하면 잠시 건너뛴다(PLAN_PLACE_FALLBACK_261213).
 * 심평원은 응답하지 않을 때 12초를 기다린 뒤에야 카카오로 넘어간다. 장애가 이어지는 동안 사용자마다 그만큼 기다리지 않게,
 * 첫 실패 뒤 정해진 시간은 바로 대체 경로로 간다. 인스턴스 메모리라 인스턴스마다 따로지만 Fluid 재사용 동안 유지된다.
 */
const OPEN_MS = 3 * 60 * 1000;
const openUntil = new Map<string, number>();

export function breakerOpen(name: string, now = Date.now()): boolean {
    return (openUntil.get(name) ?? 0) > now;
}

export function breakerFail(name: string, now = Date.now()): void {
    openUntil.set(name, now + OPEN_MS);
}

export function breakerOk(name: string): void {
    openUntil.delete(name);
}
