/**
 * Google 로그인 — Google 로 갔다가 우리 주소로 돌아와 ID 토큰을 받는다(OpenID Connect `response_type=id_token`).
 * 검증: `npx tsx tests/test-google-id.mts`
 *
 * Supabase 를 거치는 리다이렉트(signInWithOAuth)는 계정 선택 화면에 "…supabase.co(으)로 이동" 이 뜬다 → DEV_261011
 * Google 이 그려 주는 버튼(GIS)은 iframe 이라 늦게 바뀌며 움직이고, 누를 때 커지고 잘렸다 → DEV_261225 §14
 * 그래서 버튼은 우리가 그리고 Google 주소로 직접 간다. 돌아올 주소(`<우리 주소>/`)는 Google Cloud 의 승인된 리디렉션 URI 에 있어야 한다.
 *
 * nonce: Google 에는 **SHA-256 해시**를, Supabase 에는 **원문**을 준다(Supabase 가 원문을 해시해 토큰의 nonce 와 비교).
 * state: 내가 시작한 로그인의 답인지 확인한다 — 없으면 남이 만든 링크로 남의 계정에 로그인시킬 수 있다.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const PENDING_KEY = 'axvi.googleSignIn';

type GoogleCredential = { token: string; nonce: string };

/** 원문 nonce — 32바이트 랜덤, URL-safe. */
export const makeRawNonce = (): string => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** SHA-256 hex — Google `nonce` 에 넣는 값. Supabase 는 원문을 같은 방식으로 해시해 비교한다. */
export const sha256Hex = async (text: string): Promise<string> => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
};

export const buildGoogleAuthUrl = (o: { clientId: string; origin: string; nonceHash: string; state: string; lang: string }): string =>
    `${AUTH_URL}?${new URLSearchParams({
        client_id: o.clientId, redirect_uri: `${o.origin}/`, response_type: 'id_token', scope: 'openid email profile',
        nonce: o.nonceHash, state: o.state, hl: o.lang,
        // 없으면 브라우저에 로그인된 계정이 묻지 않고 선택돼, 계정이 여럿이면 고를 수 없다
        prompt: 'select_account',
    })}`;

/** Google 로 이동한다. 저장이 막힌 브라우저면 던진다 — 돌아와도 확인할 값이 없다. */
export const startGoogleSignIn = async (lang: string): Promise<void> => {
    const nonce = makeRawNonce(), state = makeRawNonce();
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ nonce, state }));
    window.location.assign(buildGoogleAuthUrl({ clientId: GOOGLE_CLIENT_ID, origin: window.location.origin, nonceHash: await sha256Hex(nonce), state, lang }));
};

type GoogleReturn = { credential: GoogleCredential } | { error: 'cancelled' | 'failed' };

/**
 * Google 에서 돌아온 주소면 결과를 꺼내고 **주소에서 지운다**(새로고침·공유에 토큰이 남지 않게). 아니면 null.
 * 카카오(Supabase)의 `#access_token=…` 은 건드리지 않는다. 저장해 둔 값은 한 번 쓰고 지운다.
 */
export const takeGoogleReturn = (): GoogleReturn | null => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.has('access_token') || !params.has('state') || !(params.has('id_token') || params.has('error'))) return null;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    let pending: { nonce?: string; state?: string } = {};
    try { pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '{}'); sessionStorage.removeItem(PENDING_KEY); } catch { /* 아래에서 실패로 */ }
    if (!pending.state || pending.state !== params.get('state')) return { error: 'failed' };
    if (params.get('error') === 'access_denied') return { error: 'cancelled' };
    const token = params.get('id_token');
    return token && pending.nonce ? { credential: { token, nonce: pending.nonce } } : { error: 'failed' };
};
