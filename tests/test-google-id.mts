/**
 * Google 로그인(ID 토큰, 우리 버튼 → Google → 우리 주소) 하니스 — `npx tsx tests/test-google-id.mts`
 * Supabase 를 거치면 계정 선택 화면에 "…supabase.co(으)로 이동" 이 뜨고(DEV_261011), GIS 버튼은 움직이고 잘린다(DEV_261225 §14).
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { makeRawNonce, sha256Hex, buildGoogleAuthUrl, startGoogleSignIn, takeGoogleReturn } from '../src/lib/google-id.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};

console.log('── ① nonce ──');
const a = makeRawNonce(), b = makeRawNonce();
check('원문 nonce 는 매번 다르다', a !== b);
check('원문 nonce 는 URL-safe·충분한 길이', /^[A-Za-z0-9_-]{40,}$/.test(a), a);
const h = await sha256Hex(a);
check('🔴 Google 에 주는 값 = 원문의 SHA-256 hex (Supabase 가 같은 방식으로 비교)', h === createHash('sha256').update(a).digest('hex'));
check('해시는 원문과 다르다(원문을 Google 에 보내지 않는다)', h !== a && /^[0-9a-f]{64}$/.test(h));

console.log('\n── ② Google 로 갔다가 돌아오기 ──');
const url = new URL(buildGoogleAuthUrl({ clientId: 'CID', origin: 'https://axvi.app', nonceHash: h, state: 'S', lang: 'ko' }));
const q = url.searchParams;
check('🔴 돌아올 주소는 우리 주소(끝 / 포함) — Supabase 주소가 뜨지 않는다', url.host === 'accounts.google.com' && q.get('redirect_uri') === 'https://axvi.app/');
check('ID 토큰만 받고 계정을 고르게 한다', q.get('response_type') === 'id_token' && q.get('scope') === 'openid email profile' && q.get('prompt') === 'select_account' && q.get('hl') === 'ko');

const store = new Map<string, string>();
const loc = { origin: 'https://axvi.app', pathname: '/', search: '', hash: '', assign: (u: string) => { went = u; } };
let went = '', replaced: string | null = null;
Object.assign(globalThis, {
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    window: { location: loc, history: { replaceState: (_: unknown, __: string, u: string) => { replaced = u; } } },
});
const begin = async () => { await startGoogleSignIn('ko'); replaced = null; return { q: new URL(went).searchParams, saved: JSON.parse([...store.values()][0]) as { nonce: string; state: string } }; };
let s1 = await begin();
check('🔴 Google 에는 해시 nonce 만, 원문은 이 탭에만', s1.q.get('nonce') === await sha256Hex(s1.saved.nonce) && !went.includes(s1.saved.nonce));
loc.pathname = '/c/x'; loc.hash = `#state=${s1.saved.state}&id_token=TOK&authuser=0`;
const got = takeGoogleReturn();
check('돌아오면 토큰 + 원문 nonce', JSON.stringify(got) === JSON.stringify({ credential: { token: 'TOK', nonce: s1.saved.nonce } }), JSON.stringify(got));
check('🔴 주소에서 토큰을 지운다(보던 주소는 그대로)', replaced === '/c/x', String(replaced));
check('🔴 저장값은 한 번만 쓴다(같은 주소를 다시 열면 실패)', JSON.stringify(takeGoogleReturn()) === '{"error":"failed"}');
s1 = await begin(); loc.hash = '#state=OTHER&id_token=ATTACKER';
check('🔴 내가 시작하지 않은 로그인(state 다름)은 거절', JSON.stringify(takeGoogleReturn()) === '{"error":"failed"}');
s1 = await begin(); loc.hash = `#error=access_denied&state=${s1.saved.state}`;
check('취소는 실패와 구분(오류 문구 없음)', JSON.stringify(takeGoogleReturn()) === '{"error":"cancelled"}');
replaced = null; loc.hash = '#access_token=t&token_type=bearer&state=z';
check('🔴 카카오(Supabase) 토큰은 건드리지 않는다', takeGoogleReturn() === null && replaced === null);
loc.hash = ''; check('그냥 연 화면은 아무 일 없음', takeGoogleReturn() === null);

console.log('\n── ③ 배선(회원 전용 — 게스트 연결 없음, PLAN_MEMBERS_ONLY_261222) ──');
const hook = fs.readFileSync('src/hooks/useAuthSession.ts', 'utf8');
check('🔴 계정 연결(linkIdentity) 없음 — 익명 계정이 없으니 붙일 대상도 없다', !hook.includes('.linkIdentity('));
check('🔴 세션을 읽기 전에 Google 결과부터 — signInWithIdToken({ provider, token, nonce })',
    /signInWithIdToken\(\{ provider: 'google', \.\.\.back\.credential \}\)/.test(hook) && /await completeGoogleSignIn\(\);[\s\S]{0,200}await getSessionUserId\(\)/.test(hook));
check('클라이언트 ID 없는 환경만 Supabase 를 거친다', /if \(GOOGLE_CLIENT_ID\) return startGoogleSignIn\(language\);[\s\S]{0,80}signInWithOAuth\(\{\s*provider: 'google'/.test(hook));
const modal = fs.readFileSync('components/AuthModal.tsx', 'utf8');
check('🔴 Google 버튼은 우리가 그린다(iframe 없음 — 처음부터 고정)', /onClick=\{run\('auth\.signIn', onGoogle\)\}/.test(modal) && !/iframe|GoogleIdButton/.test(modal) && !fs.existsSync('components/GoogleIdButton.tsx'));
check('돌아왔는데 실패면 창을 오류 문구와 함께 연다', /setError\(failed \? t\.genericError : null\)/.test(modal));
check('뒤로가기로 되살아난 화면에서 "로그인하는 중"에 갇히지 않는다', modal.includes("'pageshow'") && /e\.persisted\) setBusy\(false\)/.test(modal));
check('계정 전환 모드 없음(로그아웃 → 로그인으로 대체)', !/switch/i.test(modal));
const app = fs.readFileSync('App.tsx', 'utf8');
check('모달은 로그인 함수만 받는다(link 분기 없음)',
    app.includes('onGoogle={() => signInWithGoogle(language)}') && app.includes('failed={signInFailed}') && app.includes('onKakao={signInWithKakao}') && !/shouldLinkGuest|linkGoogle|linkKakao/.test(app));
const accountMenu = fs.readFileSync('components/SidebarAccount.tsx', 'utf8');
check('Google·카카오 높이·글자 크기 같음', (modal.match(/\bh-10 rounded-full[^"]*\btext-sm\b/g) ?? []).length === 2);
const appSrc = fs.readFileSync('App.tsx', 'utf8');
check('🔴 기본 프로필 그림을 외부에서 받지 않는다(로그인 전 앱 아이콘, 사진 없으면 이름 첫 글자)', !/ui-avatars|unsplash/.test(appSrc) && /avatarUrl: '\/icon-192-maskable\.png'/.test(appSrc)
    && /OLD_DEFAULT_AVATAR\.test\(user\.avatar_url\) \? user\.avatar_url : ''/.test(hook) && /if \(!src \|\| failedSrc === src\)/.test(accountMenu));
check('계정 메뉴에 "다른 계정으로 로그인" 없음(로그아웃만)', !/onSwitchAccount|switchAccount/.test(accountMenu) && !/onSwitchAccount/.test(app));
check('CSP frame-src 에서 accounts.google.com 뺌(끼워 넣는 화면이 없다)', !/frame-src[^"]*https:\/\/accounts\.google\.com/.test(fs.readFileSync('next.config.ts', 'utf8')));

check('홈 로그인 창 — 들어올 때마다, 로그아웃 직후·쓰던 중 세션 끝은 뺌, 이미 열린 창은 덮지 않음',
    /if \(!signedOut\) \{ wasSignedIn\.current = true; return; \}/.test(app) && /if \(wasSignedIn\.current \|\| justSignedOut\(\)\) return;/.test(app) && /setAuthModalReason\(prev => prev \?\? 'login'\)/.test(app));
check('로그아웃은 새로고침 전에 표시를 남긴다', /markSignedOut\(\);[\s\S]{0,160}reloadHome\(\);/.test(hook));
{
    const entry = await import('../src/lib/auth-return.js');
    store.clear(); entry.markSignedOut();
    check('로그아웃 표시는 한 화면에서만(저장값은 바로 지움)', entry.justSignedOut() && entry.justSignedOut() && store.size === 0);
}
check('로그인 창 글은 한 줄(처음·보내기), 4개 언어 — 이름은 로고가, 공급자는 버튼이 말한다', (modal.match(/loginTitle: '/g) ?? []).length === 4 && (modal.match(/sendTitle: '/g) ?? []).length === 4 && !/subtitle/.test(modal));
check('가로형 로고 — 라이트·다크 각각, 자리 고정(높이를 미리 알린다)', ['light', 'dark'].every(m => modal.includes(`src="/axvi-agent-${m}.webp" alt="AXVI Agent" width={220} height={37}`) && fs.existsSync(`public/axvi-agent-${m}.webp`)));
console.log('\n── ④ 카카오(리다이렉트 OAuth) ──');
check('카카오 scopes 명시(사진 누락 대응)', /scopes: 'profile_nickname profile_image account_email'/.test(hook) && (hook.match(/KAKAO_OAUTH_OPTIONS\(\)/g) || []).length === 1);
check('카카오 signIn 은 signInWithOAuth({ provider: kakao })', /signInWithOAuth\(\{ provider: 'kakao'/.test(hook));
check('카카오 버튼 — 디자인 가이드 색(#FEE500)·4개 언어 문구', modal.includes('bg-[#FEE500]') && (modal.match(/kakao: '/g) || []).length === 4);

console.log('\n── ⑤ 세션 ──');
check('🔴 로그아웃 새로고침은 인증 해시를 버린다(reload 금지)', !hook.includes('window.location.reload()') && hook.includes("window.location.replace('/' + window.location.search)"));
check('세션 확인 뒤 주소의 토큰 해시 제거', /await getSessionUserId\(\);\s*\n[^\n]*\n\s*stripAuthHash\(\);/.test(hook));
check('🔴 익명 로그인 없음(회원 전용)', !/signInAnonymously/.test(fs.readFileSync('lib/supabase/client.ts', 'utf8')) && !/signInAnonymously/.test(hook));
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
