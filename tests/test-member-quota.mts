/**
 * 회원 하루 한도·회원 전용 — PLAN_MEMBERS_ONLY_261222 · docs/guide/db/member-quota.sql
 *
 * 지키는 계약:
 *   1. 계열은 **사용자가 고른** 모델로(gpt·gemini)
 *   2. 🔴 확인 못 하면 막는다(fail-closed) — RPC 실패·값 없음(unconfigured) → unavailable. admin 은 RPC 실패에도 통과
 *   3. 차감된 턴만 되돌린다(admin·무제한은 counted=false) · 되돌리기는 서버 오류 턴만, service_role 만
 *   4. 라우트: 게스트 401 · 한도 429 · 확인 불가 503 · 보조 라우트도 RPC 실패 시 503
 *   5. 로그인 왕복 뒤 복귀는 대화 주소(/c/<uuid>)만
 *   6. 공개 저장소에 한도 숫자를 두지 않는다(SQL·코드)
 *
 * server/ 는 `server-only` 라 react-server 조건으로 자기 자신을 다시 띄운다. 네트워크 호출 없음(db 는 가짜).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

if (!process.env.__MEMBER_QUOTA_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname], {
        stdio: 'inherit',
        // server/supabase 가 import 때 클라이언트를 만든다 — 가짜 주소(호출하지 않음)
        env: { ...process.env, __MEMBER_QUOTA_CHILD: '1', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_KEY: 'test' },
    });
    process.exit(r.status ?? 1);
}

const { chatFamilyOf, consumeChatQuota } = await import('../server/chat-quota.js');

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `  — ${detail}` : ''}`);
    if (!ok) fail++;
};
const fakeDb = (res: { data?: any; error?: any }) => ({ rpc: async () => ({ data: res.data ?? null, error: res.error ?? null }) }) as any;
const silence = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const orig = console.error; console.error = () => {};
    try { return await fn(); } finally { console.error = orig; }
};

console.log('── 1. 계열 ──');
check('gpt-6-luna → gpt', chatFamilyOf('gpt-6-luna') === 'gpt');
check('gemini-3.8-flash → gemini', chatFamilyOf('gemini-3.8-flash') === 'gemini');

console.log('\n── 2. 차감 판정 ──');
const ok = await consumeChatQuota(fakeDb({ data: { allowed: true, reason: 'ok', used: 3, limit: 10 } }), 'gpt', 't');
check('ok → 허용·차감됨', ok.allowed && ok.counted === true);
const adm = await consumeChatQuota(fakeDb({ data: { allowed: true, reason: 'admin' } }), 'gpt', 't');
check('admin → 허용·안 셈(되돌릴 것 없음)', adm.allowed && adm.counted === false);
const unl = await consumeChatQuota(fakeDb({ data: { allowed: true, reason: 'unlimited' } }), 'gemini', 't');
check('무제한 → 허용·안 셈', unl.allowed && unl.counted === false);
const q = await consumeChatQuota(fakeDb({ data: { allowed: false, reason: 'quota', used: 10, limit: 10 } }), 'gemini', 't');
check('quota → 막음 + 사용·한도 전달', !q.allowed && q.reason === 'quota' && q.used === 10 && q.limit === 10);
const g = await consumeChatQuota(fakeDb({ data: { allowed: false, reason: 'guest' } }), 'gpt', 't');
check('guest → 막음', !g.allowed && g.reason === 'guest');
const unc = await silence(() => consumeChatQuota(fakeDb({ data: { allowed: false, reason: 'unconfigured' } }), 'gpt', 't'));
check('🔴 값 없음(unconfigured) → 막음(무제한으로 열리지 않게)', !unc.allowed && unc.reason === 'unavailable');
const err = await silence(() => consumeChatQuota(fakeDb({ error: { code: 'PGRST202', message: 'function not found' } }), 'gpt', 't', 'free'));
check('🔴 RPC 실패 → 막음(SQL 보다 먼저 배포돼도 무제한 아님)', !err.allowed && err.reason === 'unavailable');
const errPro = await silence(() => consumeChatQuota(fakeDb({ error: { code: 'x' } }), 'gpt', 't', 'pro'));
check('RPC 실패 + pro → 막음', !errPro.allowed);
const errAdm = await consumeChatQuota(fakeDb({ error: { code: 'x' } }), 'gpt', 't', 'admin');
check('RPC 실패 + admin → 통과(장애 중 운영자 확인용)·안 셈', errAdm.allowed && errAdm.counted === false);

console.log('\n── 3·4. 라우트 배선 ──');
const route = fs.readFileSync('app/api/chat/route.ts', 'utf8');
check('프로필에서 plan 을 함께 읽어 넘긴다', route.includes(".select('id, is_guest, plan')") && /consumeChatQuota\(db, family, traceId, profile\.plan\)/.test(route));
check('게스트 → 401 auth_required', /is_guest !== false\) return Response\.json\(\{ error: 'Login required', reason: AUTH_REQUIRED \}, \{ status: 401 \}\)/.test(route));
check('한도 → 429 quota_reached + 계열', /reason === 'quota'\) return Response\.json\(\{ error: QUOTA_REACHED_ERROR, family/.test(route) && route.includes('{ status: 429 }'));
check('확인 불가 → 503', /reason === 'unavailable'\) return Response\.json\([^)]*\{ status: 503 \}\)/.test(route));
check('되돌리기는 모델 전 URL 실패 턴 또는 답 글이 하나도 안 나간 오류·빈 답 턴 + 실제로 센 턴만',
    route.includes("const noAnswer = turnOutcome === 'url_fetch_failed' || ((turnOutcome === 'error' || turnOutcome === 'empty') && firstTextMs === undefined);")
    && /if \(noAnswer && quota\.counted\) after\(\(\) => refundChatQuota/.test(route));
const dispatch = fs.readFileSync('server/agent/stream-dispatch.ts', 'utf8');
check('🔴 스트리밍 조각도 text 로 나가 firstTextMs 가 찍힌다 — 일부를 받고 되돌려 받는 길 차단',
    /sendEvent\(\{ text: shown\.slice\(st\.previewText\.length\) \}\)/.test(dispatch)
    && /firstTextMs === undefined && typeof data\?\.text === 'string' && data\.text\) firstTextMs =/.test(route));
check('중지(■)한 턴은 센다(되돌리기 조건에 stopped 없음)', !/turnOutcome === 'stopped'[^\n]*refundChatQuota/.test(route));
const cq = fs.readFileSync('server/chat-quota.ts', 'utf8');
check('되돌리기는 service_role 클라이언트로', /supabaseAdmin\.rpc\('refund_chat_quota'/.test(cq));
const aux = fs.readFileSync('server/aux-quota.ts', 'utf8');
check('보조 라우트 RPC 실패 → 503(허용 아님)', /rpc failed — blocking[\s\S]{0,160}status: 503/.test(aux) && !/allowing/.test(aux));
const { titleQuotaReached } = await import('../server/aux-quota.js');
const quiet = console.warn; console.warn = () => {};
const titles = await Promise.all([{ data: { allowed: false, reason: 'quota' } }, { data: { allowed: true, reason: 'ok' } }, { data: { allowed: false, reason: 'invalid' } }, { error: { code: 'x' } }].map(r => titleQuotaReached({ db: fakeDb(r) } as any)));
console.warn = quiet;
check('제목 — 한도 초과만 막고, SQL 전 배포(invalid)·RPC 실패는 지금처럼 만든다', titles.join() === 'true,false,false,false', titles.join());
const rp = fs.readFileSync('lib/supabase/route.ts', 'utf8');
check('requireProfile — 게스트는 401 auth_required', /is_guest !== false\) return \{ res: Response\.json\(\{ error: 'Login required', reason: 'auth_required' \}, \{ status: 401 \}\) \}/.test(rp));

console.log('\n── 5. 로그인 뒤 복귀 ──');
const store = new Map<string, string>();
(globalThis as any).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
let replaced: string | null = null;
const loc = { pathname: '/', search: '', hash: '#access_token=t&token_type=bearer' };
(globalThis as any).window = { location: loc, history: { replaceState: (_: unknown, __: string, url: string) => { replaced = url; } } };
const { stashAuthReturn, restoreAuthReturnPath, takeAuthReturn } = await import('../src/lib/auth-return.js');
const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
stashAuthReturn({ path: `/c/${uuid}`, draft: '안녕', model: 'gpt-6-luna' });
restoreAuthReturnPath();
check('카카오로 `/` 에 돌아오면 보던 대화 주소로 — 토큰이 든 해시는 그대로(버리면 로그인이 사라진다)', replaced === `/c/${uuid}#access_token=t&token_type=bearer`, String(replaced));
Object.assign(loc, { hash: '#id_token=t&state=s' }); replaced = null; restoreAuthReturnPath();
check('Google 에서 돌아와도 같다', replaced === `/c/${uuid}#id_token=t&state=s`, String(replaced));
Object.assign(loc, { search: '?error=access_denied&error_code=x', hash: '' }); replaced = null; restoreAuthReturnPath();
check('카카오에서 취소하고 돌아와도 보던 주소로', replaced === `/c/${uuid}?error=access_denied&error_code=x`, String(replaced));
Object.assign(loc, { search: '', hash: '' }); replaced = null; restoreAuthReturnPath();
check('그냥 홈을 열면 옛 대화 주소로 옮기지 않는다', replaced === null, String(replaced));
loc.hash = '#access_token=t'; restoreAuthReturnPath();
check('홈을 연 뒤엔 옛 주소를 잊는다(다른 계정 로그인 때 "찾을 수 없음")', replaced === null, String(replaced));
check('주소만 잊고 질문·모델은 남는다', takeAuthReturn()?.draft === '안녕');
replaced = null; stashAuthReturn({ path: '/privacy' }); restoreAuthReturnPath();
check('대화 주소가 아니면 옮기지 않는다', replaced === null);
replaced = null; stashAuthReturn({ path: '//evil.example/c/x' }); restoreAuthReturnPath();
check('다른 출처 경로는 옮기지 않는다', replaced === null);
stashAuthReturn({ path: `/c/${uuid}`, draft: '안녕', model: 'gpt-6-luna' });
const t = takeAuthReturn();
check('질문·모델을 꺼내고 지운다', t?.draft === '안녕' && t?.model === 'gpt-6-luna' && takeAuthReturn() === null);

console.log('\n── 5-1. 한도 안내 ──');
const appSrc = fs.readFileSync('App.tsx', 'utf8');
check('다른 계열도 0 이면 바꾸라고 하지 않고 다시 채워지는 시각', /if \(otherLeft === 0\) return \{\s*\n\s*ko: '오늘 한도를 다 썼어요 · 자정에 다시 채워져요'/.test(appSrc));
check('한쪽만이면 다른 계열로 계속', appSrc.includes("ko: `오늘 ${name} 한도를 다 썼어요 · ${other}로 계속할 수 있어요`"));
check('안내는 남은 횟수를 새로 읽은 뒤(다른 계열 0 판정이 낡지 않게)', /refreshQuota\(\)\.then\(left => showToast\(quotaMessage\(family, family === 'gemini' \? left\?\.gpt : left\?\.gemini\)/.test(appSrc));
check('4개 언어 모두 두 문구', (appSrc.match(/limit reached|límite|Limite/gi) || []).length >= 4);

console.log('\n── 5-2. 보조 라우트 한도 안내 ──');
const notice = fs.readFileSync('src/lib/aux-quota-notice.ts', 'utf8');
check('세 종류 × 4개 언어, 다시 채워지는 시각', (notice.match(/자정에 다시 채워져요/g) || []).length === 3 && (notice.match(/midnight KST/g) || []).length === 3);
check('같은 종류는 페이지당 한 번(약 카드 여러 장)', /if \(shown\.has\(kind\)/.test(notice));
const gsvc = fs.readFileSync('services/geminiService.ts', 'utf8');
const stream = fs.readFileSync('src/hooks/useChatStream.ts', 'utf8');
check('링크 읽기 429 → 표시 후 링크 없이 계속', /response\.status === 429\) return \{ isPdf: false, content: '', quota: true \}/.test(gsvc) && (stream.match(/notifyAuxQuota\('fetch_url', language\)/g) || []).length === 2);
const drug = fs.readFileSync('components/DrugRenderer.tsx', 'utf8');
check('약 사진 429 → 대신할 사진이 없을 때만 안내', /response\.status === 429 && !hasProxyFallback\) notifyAuxQuota\('drug_image', language\)/.test(drug));
const movie = fs.readFileSync('components/MovieRenderer.tsx', 'utf8');
check('🔴 상영 정보 429 → 카드 안에 한도 문구("조회 실패: Daily limit reached"·"상영 없음" 아님)', /payload\?\.reason === 'quota'\s*\n?\s*\? <p[^>]*>\{tt\.quota\}<\/p>/.test(movie) && /reason === 'quota' \? tt\.quota/.test(movie));
const auxSrv = fs.readFileSync('server/aux-quota.ts', 'utf8');
check('서버 429 본문에 reason: quota', /reason: 'quota'[^\n]*status: 429/.test(auxSrv));

console.log('\n── 5-3. 계정 메뉴 ──');
const acct = fs.readFileSync('components/SidebarAccount.tsx', 'utf8');
check('남은 횟수 — 제목은 한 줄, 값은 아랫줄 계열 색 칩(좁은 메뉴에서 제목이 접히지 않게)', /whitespace-nowrap">\{t\.quotaLabel\}/.test(acct) && acct.includes('bg-sky-100') && acct.includes('bg-violet-100'));
check('프로필 사진 — Referer 안 보냄 + 실패하면 이름 첫 글자', /referrerPolicy="no-referrer" onError=\{\(\) => setFailedSrc\(src\)\}/.test(acct) && !/<img src=\{userProfile\.avatarUrl\}/.test(acct));

console.log('\n── 6. 공개 저장소에 한도 숫자 없음 ──');
const sql = fs.readFileSync('docs/guide/db/member-quota.sql', 'utf8');
check('제목 한도 — 표와 함수 양쪽에 종류가 있다', (sql.match(/'showtimes', 'title'\)/g) || []).length === 3);
check('member-quota.sql 에 plan_limits insert 값 없음', !/insert into public\.plan_limits[^;]*values\s*\(/i.test(sql.replace(/--[^\n]*/g, '')));
const limits = fs.readFileSync('lib/limits.ts', 'utf8');
check('lib/limits.ts 에 하루 횟수 상수 없음', !/LIMIT\s*=\s*\d+/.test(limits));
check('refund_chat_quota 는 service_role 만', /revoke execute on function public\.refund_chat_quota\(uuid, text\) from public, anon, authenticated;/.test(sql) && /grant execute on function public\.refund_chat_quota\(uuid, text\) to service_role;/.test(sql));

const dash = fs.readFileSync('docs/guide/db/admin-dashboard.sql', 'utf8').replace(/--[^\n]*/g, '');
check('🔴 대시보드용 뷰 — 이메일·이름·대화·파일 이름을 읽지 않고, 권한을 회수한다', !/auth\.users|email|display_name|\bcontent\b|\btitle\b|o\.name|attachment_/.test(dash)
    && (dash.match(/create or replace view admin\.\w+/g) || []).length === 4 && /revoke all on all tables in schema admin from public, anon, authenticated;/.test(dash));

console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
