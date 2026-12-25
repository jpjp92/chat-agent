/**
 * 대화를 지우면 첨부도 지운다(server/attachment-files.ts, DEV_261225 §22). 실행: npx tsx tests/test-attachment-cleanup.mts
 * 진짜 supabase-js 에 가짜 서버를 물린다(네트워크 없음) — 요청 주소와 본문까지 본다.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ownFilePath, removeFiles, sessionFiles, uploadedPaths } from '../server/attachment-files';
import { withOptionalColumns } from '../server/chat-message-save';

let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` → ${JSON.stringify(detail)}`}`); if (!ok) fail++; };
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const BASE = 'https://proj.supabase.co', ME = '0f8fad5b-d9cb-469f-a165-70867728950e', OTHER = '11111111-d9cb-469f-a165-70867728950e';
const url = (path: string) => `${BASE}/storage/v1/object/public/${path}`;
const mine = (n: string, b = 'chat-imgs') => `${b}/${ME}/${n}`;

console.log('── 1. 어떤 파일이 내 것인가 ──');
check('내 폴더의 파일', ownFilePath(url(mine('1_a.png')), ME, BASE) === mine('1_a.png') && ownFilePath(`${url(mine('1_a.png'))}?t=1`, ME, `${BASE}/`) === mine('1_a.png'));
same('🔴 남의 폴더·공용 약 사진·옛 평면 경로·다른 프로젝트·웹 링크·base64 는 아니다', [
    url(`chat-imgs/${OTHER}/1_a.png`), url('chat-imgs/drug-cache/1.png'), url('chat-docs/123_a.pdf'), url(`bio-icons/${ME}/a.svg`),
    `https://old.supabase.co/storage/v1/object/public/${mine('1_a.png')}`, 'https://arxiv.org/a.pdf', 'data:image/png;base64,AAAA', undefined, { a: 1 },
].map(u => ownFilePath(u, ME, BASE)), Array(9).fill(null));
check('🔴 경로를 거슬러 올라가지 못한다', [`${ME}/../${OTHER}/a.png`, `${ME}/..`, `${ME}/%2e%2e%2fa.png`, `${ME}/`].every(p => ownFilePath(url(`chat-imgs/${p}`), ME, BASE) === null));
same('보낸 첨부를 전부(이미지는 storageUrl, 문서는 data), 같은 파일은 한 번', uploadedPaths([
    { data: 'data:image/png;base64,AA', storageUrl: url(mine('1_a.png')) }, { data: url(mine('2_b.pdf', 'chat-docs')) }, { data: 'data:text/csv;base64,AA' }, null, { data: url(mine('1_a.png')) }, { data: 'https://arxiv.org/x.pdf' },
], ME, BASE), [mine('1_a.png'), mine('2_b.pdf', 'chat-docs')]);
same('첨부가 없거나 형식이 틀려도', [uploadedPaths(undefined, ME, BASE), uploadedPaths('x', ME, BASE)], [[], []]);

console.log('\n── 2. 읽고 지우기 ──');
type Call = { method: string; path: string; q: string; body: string };
type Reply = { status?: number; body: unknown };
const fake = (reply: (c: Call) => Reply | undefined) => {
    const calls: Call[] = [];
    const db = createClient(BASE, 'anon', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (async (u: string | URL | Request, init?: RequestInit) => {
        const at = new URL(String(u));
        const c = { method: init?.method ?? 'GET', path: at.pathname, q: decodeURIComponent(at.search), body: String(init?.body ?? '') };
        calls.push(c);
        const r = reply(c) ?? { body: [] };
        return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch } });
    return { db, calls, deletes: () => calls.filter(c => c.method === 'DELETE').map(c => [c.path.split('/').pop(), JSON.parse(c.body).prefixes]) };
};
const removed = (c: Call): Reply | undefined => c.method === 'DELETE' ? { body: JSON.parse(c.body).prefixes.map((name: string) => ({ name })) } : undefined;
const quiet = async <T,>(fn: () => Promise<T>) => { const w = console.warn, lines: string[] = []; console.warn = (...a: unknown[]) => { lines.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); }; try { await fn(); } finally { console.warn = w; } return lines; };

let f = fake(() => ({ body: [
    { attachment_url: url(mine('1_a.png')), attachment_paths: [mine('1_a.png'), mine('2_b.pdf', 'chat-docs'), `chat-imgs/${OTHER}/x.png`] },
    { attachment_url: url(mine('0_old.png')) }, { attachment_url: 'application/pdf', attachment_paths: null }, { attachment_url: 'https://arxiv.org/a.pdf' },
] }));
same('🔴 새 기록(전부) + 옛 메시지(첫 번째 주소), 남의 경로는 버린다', (await sessionFiles(f.db, 's1', ME, BASE)).paths, [mine('1_a.png'), mine('2_b.pdf', 'chat-docs'), mine('0_old.png')]);
check('그 대화 것만, 칸 이름을 적지 않고 읽는다(SQL 전 배포)', /session_id=eq\.s1/.test(f.calls[0].q) && /select=\*/.test(f.calls[0].q), f.calls[0]);
f = fake(() => ({ status: 500, body: { code: 'XX000', message: 'x' } }));
check('목록을 못 읽으면 알린다', !!(await sessionFiles(f.db, 's1', ME, BASE)).error);

const files = [mine('1_a.png'), mine('3_c.png'), mine('2_b.pdf', 'chat-docs')];
f = fake(removed);
let log = await quiet(() => removeFiles(f.db, files, ME, BASE));
same('버킷마다 한 번에 지운다', f.deletes(), [['chat-imgs', [`${ME}/1_a.png`, `${ME}/3_c.png`]], ['chat-docs', [`${ME}/2_b.pdf`]]]);
check('다 지웠으면 조용히', log.length === 0, log);
f = fake(c => removed(c) ?? (c.q.includes('attachment_url=in.') ? { body: [{ attachment_url: url(mine('1_a.png')) }] } : { body: [{ attachment_paths: [mine('2_b.pdf', 'chat-docs')] }] }));
log = await quiet(() => removeFiles(f.db, files, ME, BASE));
same('🔴 다른 대화가 쓰는 파일은 남긴다(주소로도, 기록으로도)', f.deletes(), [['chat-imgs', [`${ME}/3_c.png`]]]);
check('남긴 것은 실패가 아니다', log.length === 0, log);
f = fake(c => removed(c) ?? (c.q.includes('attachment_paths=ov.') ? { status: 400, body: { code: '42703', message: 'no column' } } : undefined));
await removeFiles(f.db, files, ME, BASE);
check('attachment_paths 칸이 없는 DB 에서도 지운다', f.deletes().length === 2, f.deletes());
f = fake(c => removed(c) ?? { status: 500, body: { code: 'XX000', message: 'x' } });
log = await quiet(() => removeFiles(f.db, files, ME, BASE));
check('🔴 다른 대화가 쓰는지 확인하지 못하면 지우지 않는다', f.deletes().length === 0 && log.length === 2, { d: f.deletes(), log });
f = fake(c => c.method === 'DELETE' ? { body: [] } : undefined);
log = await quiet(() => removeFiles(f.db, files, ME, BASE));
check('권한이 없어 안 지워지면 개수만 남긴다(경로·이름 없음)', log.length === 1 && log[0].includes('"files":3') && !log[0].includes(ME) && !log[0].includes('.png'), log);
f = fake(c => c.method === 'DELETE' ? { status: 500, body: { message: 'x' } } : undefined);
check('저장소 오류에도 던지지 않는다', await quiet(() => removeFiles(f.db, files, ME, BASE)).then(() => true, () => false));
f = fake(removed); await removeFiles(f.db, [], ME, BASE);
check('첨부가 없는 대화는 아무것도 묻지 않는다', f.calls.length === 0);
f = fake(removed); await removeFiles(f.db, Array.from({ length: 70 }, (_, i) => mine(`${i}_a.png`)), ME, BASE);
check('많으면 나눠 묻는다(긴 주소 거절 방지)', f.calls.filter(c => c.method === 'GET').length === 6 && f.calls.every(c => c.q.length < 8000), Math.max(...f.calls.map(c => c.q.length)));

console.log('\n── 3. 배선 ──');
const sent: Record<string, unknown>[] = [];
await withOptionalColumns(async r => { sent.push(r); return { error: sent.length === 1 ? { code: 'PGRST204' } : null }; })({ content: '질문', attachment_paths: ['x'] });
check('🔴 칸이 없는 DB 에서도 질문은 저장된다', sent.length === 2 && sent[1].content === '질문' && !('attachment_paths' in sent[1]), sent);
const chat = src('../app/api/chat/route.ts');
check('검증된 프로필 id 로 적는다 · 없으면 칸을 싣지 않는다', /uploadedPaths\(allAttachments, profile\.id,/.test(chat) && /files\.length \? \{ attachment_paths: files \} : \{\}/.test(chat));
const del = src('../app/api/sessions/route.ts').split('export async function DELETE')[1].split('export async function PATCH')[0];
const at = ['await sessionFiles(', 'if (files.error) return fail', ".from('chat_sessions').delete()", "if (error) return fail(error, 'DELETE')", 'after(() => removeFiles('].map(x => del.indexOf(x));
check('🔴 읽기 → 대화 삭제 → 파일은 응답 뒤', at.every((v, i) => v > 0 && (!i || v > at[i - 1])), at);
check('🔴 사용자 권한으로만 지운다(service_role 없음)', ![src('../server/attachment-files.ts'), src('../app/api/sessions/route.ts'), src('../app/api/parse-document/route.ts')].some(s => /supabaseAdmin/.test(s)));
const parse = src('../app/api/parse-document/route.ts');
check('글자를 뽑으려고 올린 한글 파일은 읽은 뒤 지운다', parse.indexOf('.download(filePath)') < parse.indexOf('.remove([filePath])') && /after\(async \(\) => \{\s*const \{ error: removeError \}/.test(parse));
const cols = [src('../docs/guide/db/chat-messages-attachment-paths.sql'), src('../docs/guide/db/auth-mvp-schema.sql')];
check('SQL — 기존 DB 와 새 DB 양쪽에 칸이 있다', /add column if not exists attachment_paths text\[\]/.test(cols[0]) && /attachment_paths\s+text\[\]/.test(cols[1]));

const input = src('../components/ChatInput.tsx');
check('첨부 상한은 저장소 한도(50MB)와 같고, 네 언어 안내도 같다', /MAX_FILE_SIZE = 50 \* 1024 \* 1024;/.test(input) && /file\.size > MAX_FILE_SIZE/.test(input) && (input.match(/sizeError: "[^"]*\b50M[Bo]\)"/g) ?? []).length === 4);

console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과');
process.exit(fail ? 1 : 0);
