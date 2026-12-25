/**
 * Google ID 토큰 로그인(GIS) 하니스 — `npx tsx tests/test-google-id.mts`
 * DEV_261011 §5: 리다이렉트 OAuth 는 계정 선택 화면에 "…supabase.co(으)로 이동" 이 뜬다 → 앱 안에서 ID 토큰.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { makeRawNonce, sha256Hex, gisLocale } from '../src/lib/google-id.js';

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

console.log('\n── ② 로케일 ──');
check('로케일 매핑', gisLocale('ko') === 'ko' && gisLocale('fr') === 'fr' && gisLocale('xx') === 'en');

console.log('\n── ③ 배선(회원 전용 — 게스트 연결 없음, PLAN_MEMBERS_ONLY_261222) ──');
const btn = fs.readFileSync('components/GoogleIdButton.tsx', 'utf8');
check('Google 에는 해시 nonce, 콜백엔 원문 nonce', /nonce: hashed/.test(btn) && /nonce: raw/.test(btn));
check('클라이언트 ID 없음·로드 실패 → onUnavailable(리다이렉트 폴백)', /if \(!GOOGLE_CLIENT_ID\) \{ cb\.current\.onUnavailable\(\)/.test(btn) && /catch[\s\S]*onUnavailable\(\)/.test(btn));
check('innerHTML 미사용', !btn.includes('innerHTML'));
const hook = fs.readFileSync('src/hooks/useAuthSession.ts', 'utf8');
check('🔴 계정 연결(linkIdentity) 없음 — 익명 계정이 없으니 붙일 대상도 없다', !hook.includes('.linkIdentity('));
check('signIn 은 signInWithIdToken({ provider, token, nonce }) 뒤 인증 해시 없이 새로고침',
    /signInWithIdToken\(\{ provider: 'google', token: cred\.token, nonce: cred\.nonce \}\)[\s\S]{0,200}reloadWithoutAuthHash\(\)/.test(hook));
check('리다이렉트 Google 로그인 유지(GIS 폴백)', /signInWithOAuth\(\{\s*\n?\s*provider: 'google'/.test(hook));
const modal = fs.readFileSync('components/AuthModal.tsx', 'utf8');
check('GIS 실패 시 리다이렉트 버튼', /!gisFailed \?/.test(modal) && /onClick=\{run\('auth\.signIn', onGoogleRedirect\)\}/.test(modal));
check('계정 전환 모드 없음(로그아웃 → 로그인으로 대체)', !/switch/i.test(modal));
const app = fs.readFileSync('App.tsx', 'utf8');
check('모달은 로그인 함수만 받는다(link 분기 없음)',
    app.includes('onGoogleRedirect={signInWithGoogle}') && app.includes('onCredential={signInGoogleIdToken}') && app.includes('onKakao={signInWithKakao}') && !/shouldLinkGuest|linkGoogle|linkKakao/.test(app));
const accountMenu = fs.readFileSync('components/SidebarAccount.tsx', 'utf8');
check('🔴 Google 버튼 자리는 높이 고정 + 알약으로 자른다(흰 네모·버튼 둘·카카오 밀림 방지)', /\[clip-path:inset\(-2px_round_20px\)\][^`]*\bh-8\b/.test(fs.readFileSync('components/GoogleIdButton.tsx', 'utf8')) && /relative w-full h-8/.test(fs.readFileSync('components/GoogleIdButton.tsx', 'utf8')));
const gisBtn = fs.readFileSync('components/GoogleIdButton.tsx', 'utf8');
check('🔴 계정 정보가 든 버튼이 나오지 않는 크기(medium)', /size: 'medium'/.test(gisBtn) && !/size: 'large'/.test(gisBtn));
const modalSrc = fs.readFileSync('components/AuthModal.tsx', 'utf8');
check('Google·카카오 높이·글자 크기 같음(GIS medium 32px·14px)', (modalSrc.match(/\bh-8 rounded-full[^"]*\btext-sm\b/g) ?? []).length === 2);
check('🔴 Google iframe 을 CSS 로 키우지 않는다', !/scale\(|SCALE|\bscale-|\bzoom\b/.test(gisBtn));
const gisWrap = gisBtn.match(/<div className="([^"]*)" aria-busy=\{disabled\}>\s*<div ref=\{box\} className="([^"]*)"/);
check('🔴 iframe 을 감싼 요소에 opacity·transition 없음 — 누르는 순간 커지고 잘렸다. 흐리기는 위에 덮어서', !!gisWrap && !/opacity|transition|filter|transform/.test(gisWrap[1] + gisWrap[2]) && /disabled && ready && <div aria-hidden/.test(gisBtn));
const appSrc = fs.readFileSync('App.tsx', 'utf8');
check('🔴 기본 프로필 그림을 외부에서 받지 않는다(로그인 전 앱 아이콘, 사진 없으면 이름 첫 글자)', !/ui-avatars|unsplash/.test(appSrc) && /avatarUrl: '\/icon-192-maskable\.png'/.test(appSrc)
    && /OLD_DEFAULT_AVATAR\.test\(user\.avatar_url\) \? user\.avatar_url : ''/.test(hook) && /if \(!src \|\| failedSrc === src\)/.test(accountMenu));
check('계정 메뉴에 "다른 계정으로 로그인" 없음(로그아웃만)', !/onSwitchAccount|switchAccount/.test(accountMenu) && !/onSwitchAccount/.test(app));
check('CSP frame-src 에 accounts.google.com', /frame-src[^"]*https:\/\/accounts\.google\.com/.test(fs.readFileSync('next.config.ts', 'utf8')));

check('홈 첫 진입 로그인 창 — 탭마다 한 번, 로그인한 탭(로그아웃 직후)은 안 띄움, 이미 열린 창은 덮지 않음',
    /if \(!signedOut\) \{ markEntryLoginShown\(\); return; \}/.test(app) && /if \(entryLoginShown\(\)\) return;/.test(app) && /setAuthModalReason\(prev => prev \?\? 'login'\)/.test(app));
check('첫 진입 창 문구 — 할 일(Google·카카오 로그인), 4개 언어', modal.includes("loginTitle: 'AXVI Agent 시작하기'") && modal.includes("subtitle: 'Google 또는 카카오 계정으로 로그인하세요.'") && (modal.match(/subtitle: '/g) || []).length === 4);
console.log('\n── ④ 카카오(리다이렉트 OAuth) ──');
check('카카오 scopes 명시(사진 누락 대응)', /scopes: 'profile_nickname profile_image account_email'/.test(hook) && (hook.match(/KAKAO_OAUTH_OPTIONS\(\)/g) || []).length === 1);
check('카카오 signIn 은 signInWithOAuth({ provider: kakao })', /signInWithOAuth\(\{ provider: 'kakao'/.test(hook));
check('카카오 버튼 — 디자인 가이드 색(#FEE500)·4개 언어 문구', modal.includes('bg-[#FEE500]') && (modal.match(/kakao: '/g) || []).length === 4);

console.log('\n── ⑤ 세션 ──');
check('🔴 새로고침은 인증 해시를 버린다(reload 금지)', !hook.includes('window.location.reload()') && hook.includes('window.location.replace(window.location.pathname + window.location.search)'));
check('세션 확인 뒤 주소의 토큰 해시 제거', /await getSessionUserId\(\);\s*\n[^\n]*\n\s*stripAuthHash\(\);/.test(hook));
check('🔴 익명 로그인 없음(회원 전용)', !/signInAnonymously/.test(fs.readFileSync('lib/supabase/client.ts', 'utf8')) && !/signInAnonymously/.test(hook));
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
