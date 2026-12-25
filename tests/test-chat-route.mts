/**
 * 대화 주소 `/c/<uuid>` — `npx tsx tests/test-chat-route.mts`
 *
 * ① 경로 규칙(lib/chat-route.ts) 경계값 ② 주소 바꾸기(push/replace·같은 주소 건너뜀·`/` 일 때만 차지)
 * ③ 배선(소스 정규식): 사용자 행동에서만 주소를 바꾸는지, 인증 초기화 중 null 에서 건드리지 않는지,
 *    세션 단건 조회 400·404, `/c/[id]` noindex, 계정이 바뀌는 새로고침은 `/` 로.
 * (docs/plans/platform/PLAN_CHAT_URL_261221.md)
 */
import fs from 'node:fs';
import path from 'node:path';
import { chatPath, claimHomeUrl, isSessionId, routeFromPath, setChatUrl } from '../lib/chat-route.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  ok ? pass++ : fail++;
  console.log(`${ok ? '✅' : '❌'} ${name}${ok || got === undefined ? '' : `  → ${JSON.stringify(got)}`}`);
};

const ID = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';

// ── ① 경로 규칙 ──────────────────────────────────────────────
check('isSessionId: uuid', isSessionId(ID));
check('isSessionId: 짧은 값 거절', !isSessionId('abc'));
check('isSessionId: 하이픈 없는 32자 거절', !isSessionId(ID.replace(/-/g, '')));
check('chatPath(id)', chatPath(ID) === `/c/${ID}`, chatPath(ID));
check('chatPath(null) = /', chatPath(null) === '/');

const r = (p: string) => routeFromPath(p);
check('/ → home', r('/').kind === 'home');
check('빈 경로 → home', r('').kind === 'home');
check('/c/<uuid> → chat', JSON.stringify(r(`/c/${ID}`)) === JSON.stringify({ kind: 'chat', id: ID }), r(`/c/${ID}`));
check('끝 / 허용', r(`/c/${ID}/`).kind === 'chat');
check('대문자 → 소문자 id', JSON.stringify(r(`/c/${ID.toUpperCase()}`)) === JSON.stringify({ kind: 'chat', id: ID }), r(`/c/${ID.toUpperCase()}`));
check('/c/abc → bad', r('/c/abc').kind === 'bad');
check('/c → bad', r('/c').kind === 'bad');
check('/c/<uuid>/x → bad', r(`/c/${ID}/x`).kind === 'bad');
check('잘린 uuid → bad', r(`/c/${ID.slice(0, 20)}`).kind === 'bad');
check('잘못된 % 인코딩 → bad', r('/c/%E0%A4%A').kind === 'bad');
check('/cats 는 대화 경로 아님 → home', r('/cats').kind === 'home');

// ── ② 주소 바꾸기 — 가짜 window ───────────────────────────────
type Call = [string, string];
const calls: Call[] = [];
const loc = { pathname: '/', search: '', hash: '' };
(globalThis as any).window = {
  location: loc,
  history: {
    pushState: (_s: unknown, _t: string, url: string) => { calls.push(['push', url]); Object.assign(loc, { pathname: url.split('?')[0], hash: '' }); },
    replaceState: (_s: unknown, _t: string, url: string) => { calls.push(['replace', url]); Object.assign(loc, { pathname: url.split('?')[0], hash: '' }); },
  },
};
const reset = (pathname: string, search = '') => { calls.length = 0; Object.assign(loc, { pathname, search, hash: '' }); };

reset('/'); setChatUrl(ID, 'push');
check('대화 고름 → push /c/<id>', JSON.stringify(calls) === JSON.stringify([['push', `/c/${ID}`]]), calls);
reset(`/c/${ID}`); setChatUrl(ID, 'push');
check('이미 그 주소면 쌓지 않음', calls.length === 0, calls);
reset(`/c/${ID}`, '?vv=1'); setChatUrl(null, 'push');
check('쿼리는 남긴다', JSON.stringify(calls) === JSON.stringify([['push', '/?vv=1']]), calls);
reset(`/c/${ID}`); setChatUrl(null, 'replace');
check('replace 는 replaceState', calls[0]?.[0] === 'replace', calls);

reset('/'); claimHomeUrl(ID);
check('첫 메시지: / 에서 replace /c/<새 id>', JSON.stringify(calls) === JSON.stringify([['replace', `/c/${ID}`]]), calls);
const OTHER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
reset(`/c/${OTHER}`); claimHomeUrl(ID);
check('첫 메시지: 그새 다른 대화로 옮겼으면 덮지 않음', calls.length === 0, calls);

// ── ③ 배선 ───────────────────────────────────────────────────
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sessions = read('src/hooks/useChatSessions.ts');
const stream = read('src/hooks/useChatStream.ts');
const auth = read('src/hooks/useAuthSession.ts');
const api = read('app/api/sessions/route.ts');
const fnBody = (src: string, head: RegExp) => {
  const m = head.exec(src);
  if (!m) return '';
  const rest = src.slice(m.index);
  const end = rest.search(/\n  };\n/);
  return end < 0 ? rest : rest.slice(0, end);
};

check('라우터 이동(router.push·next/navigation) 안 씀', !/next\/navigation|router\.push/.test(sessions + stream));
check('selectSession → push(뒤로가기용 끄기 옵션)', /const selectSession[\s\S]{0,200}pushUrl !== false\) setChatUrl\(id, 'push'\)/.test(sessions));
check('새 채팅 → push /', /const createNewSession[\s\S]{0,200}setChatUrl\(null, 'push'\)/.test(sessions));
check('목록이 비어 웰컴으로 가는 건 주소 안 건드림', !/setChatUrl/.test(fnBody(sessions, /const showWelcome/)));
check('보던 대화 삭제 → replace /', /setChatUrl\(null, 'replace'\)/.test(fnBody(sessions, /const removeSession/)));
const nullEffect = /if \(!userId\) \{[\s\S]*?return;\n    \}/.exec(sessions)?.[0] ?? '';
check('인증 초기화 중(userId null)엔 주소를 안 건드림', nullEffect.length > 0 && !/setChatUrl/.test(nullEffect), nullEffect.slice(0, 80));
check('딥링크는 첫 목록 로드 뒤', /if \(!id \|\| !userId \|\| isLoadingSessions\) return;/.test(sessions));
check('뒤로·앞으로(popstate) 리스너', /addEventListener\('popstate'/.test(sessions) && /removeEventListener\('popstate'/.test(sessions));
check('뒤로가기로 연 대화는 다시 쌓지 않음', /selectSession\(route\.id, \{ pushUrl: false \}\)/.test(sessions));
check('단건 404·400 → / + 안내', /status === 404 \|\| status === 400[\s\S]{0,250}setChatUrl\(null, 'replace'\)[\s\S]{0,60}reportError\('notFound'\)/.test(sessions));
check('안내 4개 언어', /notFound: \{[\s\S]*?ko:[\s\S]*?en:[\s\S]*?es:[\s\S]*?fr:/.test(sessions));
check('첫 메시지로 만든 대화 → claimHomeUrl', /setCurrentSessionId\(session\.id\);\s*claimHomeUrl\(session\.id\);/.test(stream));

// 경쟁 상태(12-21) — 늦게 온 응답이 옮겨 간 화면·주소를 되돌리지 않음
const openBody = fnBody(sessions, /const openById/);
check('단건 조회: 응답 뒤 아직 그 주소일 때만 화면 전환', /if \(stillAt\(id\)\) setCurrentSessionId\(id\)/.test(openBody));
check('단건 조회: 404 도 아직 그 주소일 때만 / 로', /if \(!stillAt\(id\)\) return;[\s\S]{0,80}setChatUrl\(null, 'replace'\)/.test(openBody));
check('로딩 표시는 마지막 요청만 끔', (sessions.match(/if \(seq === loadSeqRef\.current\) setIsLoadingMessages\(false\)/g) ?? []).length === 2);
check('첫 메시지: 아직 / 일 때만 화면을 새 대화로', /if \(routeFromPath\(window\.location\.pathname\)\.kind === 'home'\) \{\s*setCurrentSessionId\(session\.id\);\s*claimHomeUrl\(session\.id\);/.test(stream));

// 별자리 휠 안내(12-21) — 확대 때 닫기 타이머가 지워져 안내가 남던 것
const constel = read('components/ConstellationRenderer.tsx');
check('별자리: Ctrl+휠이면 안내 바로 닫음', /setWheelHint\(false\);\s*e\.preventDefault\(\);\s*handleWheel/.test(constel));
check('별자리: [zoom] effect 정리 함수가 안내 타이머를 지우지 않음', /return \(\) => canvas\.removeEventListener\('wheel', handleWheelPassive\);\s*\}, \[zoom\]\);/.test(constel));

check('API: uuid 아니면 400', /!isSessionId\(session_id\)\) return NextResponse\.json\([^)]*\{ status: 400 \}/.test(api));
check('API: 세션 행 없으면 404', /if \(!sessionRes\.data\) return NextResponse\.json\([^)]*\{ status: 404 \}/.test(api));
check('API: { session, messages }', /NextResponse\.json\(\{ session: sessionRes\.data, messages: messagesRes\.data \}\)/.test(api));

const cPage = read('app/c/[sessionId]/page.tsx');
check('/c/[id] noindex', /robots: \{ index: false/.test(cPage) && /<AppShell \/>/.test(cPage));
check('/ 도 같은 셸', /<AppShell \/>/.test(read('app/page.tsx')));

check('로그아웃 → /', /reloadHome\(\);/.test(fnBody(auth, /const signOut = /)));
check('Google 로그인 → `/` 로 돌아온 뒤 보던 대화 주소로(카카오와 같은 길, 값 검사는 test-member-quota)', /id_token/.test(read('src/lib/auth-return.ts')) && !/reloadWithoutAuthHash/.test(auth));
check('게스트 연결(linkIdentity) 없음 — 회원 전용(12-22)', !/\.linkIdentity\(/.test(auth));
check('복귀 주소 끝 # 제거', /href\.endsWith\('#'\)/.test(auth));

// 12-23 AUTH-01 — 로그아웃 상태에서 이전 사용자의 대화 제목이 보였다(캐시를 인증 확인 전에 그림)
const sess = read('src/hooks/useChatSessions.ts');
check('🔴 처음엔 빈 목록 — 캐시는 소유자 확인 뒤에만', /useState<ChatSession\[\]>\(\[\]\)/.test(sess) && /cached && cached\.ownerId === userId\) \{\s*\n\s*setSessions/.test(sess));
check('🔴 인증이 끝났는데 로그아웃이면 화면·저장소 목록을 비운다', /if \(!userId\) \{[\s\S]{0,200}clearSessionsCache\(\);\s*\n\s*setSessions\(\[\]\)/.test(sess) && /if \(!authReady\) return;/.test(sess));
check('늦게 온 이전 사용자 목록 응답은 버린다', /if \(ownerRef\.current !== resolvedUserId\) return;/.test(sess) && /if \(ownerRef\.current !== requestedBy\) return;/.test(sess));
check('🔴 새로고침 없는 계정 전환 — 이전 주인과 다르면 메모리 목록도 먼저 비운다(캐시가 비어 있어도)', /const prevOwner = ownerRef\.current;[\s\S]{0,120}if \(prevOwner && prevOwner !== userId\) \{[\s\S]{0,120}setSessions\(\[\]\)/.test(sess) && !/void loadUserSessions[\s\S]{0,5}/.test(sess.slice(sess.indexOf('if (!authReady || !userId) return;'), sess.indexOf('if (!authReady || !userId) return;') + 40)));
check('🔴 로그아웃이면 목록 로딩을 끈다(로그인 전 사이드바 스켈레톤이 남지 않게)', /if \(!userId\) \{[\s\S]{0,400}setIsLoadingSessions\(false\);\s*\n\s*return;/.test(sess));
check('App 이 인증 확인 끝을 넘긴다', /authReady: !isAuthLoading/.test(read('App.tsx')));

console.log(`\n${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
