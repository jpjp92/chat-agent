/** 경로에도 서명·개인정보가 들어갈 수 있어 로그에는 호스트만 남긴다. */
export function logUrlHost(raw: string): string {
    try { return new URL(raw).hostname; } catch { return 'invalid-url'; }
}

/** 외부 예외의 메시지·중첩 cause에는 요청 URL과 인증정보가 섞일 수 있다. */
export function logErrorCode(error: unknown): string {
    if (error instanceof Error && error.name === 'AbortError') return 'ABORTED';
    if (error instanceof Error && error.name === 'TimeoutError') return 'TIMEOUT';
    return 'UPSTREAM_ERROR';
}
