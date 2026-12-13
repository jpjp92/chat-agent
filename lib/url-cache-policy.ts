/**
 * fetch-url 공유 캐시에 넣어도 되는 URL 인가(PLAN_SECURITY_CACHE_261204 §3 B).
 * 캐시는 URL 만 키로 모든 사용자가 14일 함께 쓴다 — 접근 권한이 URL 에 붙어 있으면(서명·토큰·계정) 그 본문은
 * 그 사람 것이라 공유하면 안 된다. 매개변수를 지워 키를 만들지는 않는다(지운 키가 다른 사람의 본문을 가리킬 수 있다).
 */
const SECRET_PARAMS = new Set([
    'token', 'access_token', 'id_token', 'refresh_token', 'auth', 'authorization', 'api_key', 'apikey',
    'signature', 'sig', 'x-amz-signature', 'x-amz-credential', 'x-amz-security-token',
    'x-goog-signature', 'x-goog-credential', 'session', 'sessionid', 'session_id', 'code', 'password', 'pwd',
]);

export function isShareableCacheUrl(raw: string): boolean {
    let u: URL;
    try { u = new URL(raw); } catch { return false; }
    if (u.username || u.password) return false;
    for (const k of u.searchParams.keys()) {
        if (SECRET_PARAMS.has(k.toLowerCase())) return false;
    }
    // 서명 URL 이 경로 대신 쿼리 쌍으로 오는 경우(Expires + Signature 등)는 위에서 걸린다
    return true;
}
