/** 대화 목록·대화 열기 — 연결이 한순간 끊겨도 한 번 다시 읽는다(DEV_261225 §16). 실행: npx tsx tests/test-session-read-retry.mts */
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x';
const { fetchSessions, fetchSessionMessages, createSession } = await import('../services/geminiService');
const { getSupabaseClient } = await import('../lib/supabase/client');
getSupabaseClient().auth.getSession = (async () => ({ data: { session: { access_token: 't' } }, error: null })) as unknown as ReturnType<typeof getSupabaseClient>['auth']['getSession'];

let fail = 0, calls = 0;
const check = (name: string, ok: boolean, got: unknown = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  — ${String(got)}`}`); if (!ok) fail++; };
/** 응답을 순서대로 — 숫자는 상태 코드, 'net' 은 연결 실패 */
const serve = (...steps: (number | 'net')[]) => {
    calls = 0;
    globalThis.fetch = (async () => {
        const s = steps[Math.min(calls++, steps.length - 1)];
        if (s === 'net') throw new TypeError('fetch failed');
        return new Response(JSON.stringify(s === 200 ? { sessions: [{ id: 'a' }], hasMore: false } : { error: 'x' }), { status: s });
    }) as typeof fetch;
};
const outcome = async (fn: () => Promise<unknown>) => { try { return await fn(); } catch (e) { return `throw ${(e as Error).message}`; } };

serve(200); await fetchSessions(); check('정상이면 한 번만', calls === 1, calls);
serve(500, 200); let r = await outcome(() => fetchSessions()); check('500 뒤 다시 읽어 목록이 나온다', calls === 2 && JSON.stringify(r).includes('"a"'), r);
serve('net', 200); r = await outcome(() => fetchSessions()); check('연결 실패도 같다', calls === 2 && JSON.stringify(r).includes('"a"'), r);
serve(500); r = await outcome(() => fetchSessions()); check('계속 실패하면 두 번에서 멈추고 오류', calls === 2 && String(r).includes('500'), `${calls} ${r}`);
serve('net'); r = await outcome(() => fetchSessions()); check('연결이 계속 안 되면 오류', calls === 2 && String(r).includes('network error'), `${calls} ${r}`);
serve(404); r = await outcome(() => fetchSessionMessages('x')); check('404(없는 대화)는 다시 하지 않는다', calls === 1 && (r as { status: number }).status === 404, calls);
serve(503, 200); r = await outcome(() => fetchSessionMessages('x')); check('대화 열기도 한 번 다시', calls === 2 && (r as { status: number }).status === 200, calls);
serve(500, 200); r = await outcome(() => createSession('t')); check('🔴 쓰기(대화 만들기)는 다시 하지 않는다 — 두 개가 생긴다', calls === 1 && String(r).startsWith('throw'), calls);
console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
