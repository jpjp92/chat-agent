/**
 * DB·첨부 백업 — 읽기만 한다. 무료 요금제에는 자동 백업이 없다(12-25 확인). 데이터를 지우기 전, 그리고 한 달에 한 번.
 *
 * 실행: node --env-file=.env.local docs/guide/db/backup-db.mjs [--no-files]
 * 결과: reference/now/db-backup/<날짜_시각>/(git 제외) — 표마다 `<표>.jsonl.gz`, 계정 `auth-users.jsonl.gz`, 첨부 `files/<버킷>/…`, `manifest.json`
 * 🔒 대화 원문·이메일이 들어 있다 — 저장소가 공개라 git 이 무시하는 자리에만 쓴다(아니면 멈춘다). 소유자만 읽기, 공유 금지.
 * ⚠️ `git clean -x` 는 무시된 파일도 지운다 — 이 저장소에서 쓰지 않는다. 가끔 다른 디스크에도 복사해 둔다.
 *
 * 되살릴 수 있는 것: 표의 행 전부·첨부 파일. 계정(auth)은 목록과 로그인 연결 정보까지 — 비밀번호 해시·세션은 API 로 받을 수 없다
 * (앱은 Google·카카오만 쓴다). 표 구조는 이 폴더의 `.sql` 이 원본이고, `admin` 스키마는 API 로 안 보여 빠진다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
if (!url || !key) { console.error('SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 필요하다'); process.exit(1); }
const headers = { apikey: key, Authorization: `Bearer ${key}` };
const call = async (path, init = {}) => {
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url + path, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(120_000) }).catch(error => error);
        if (res.ok) return res;
        if (attempt === 2) throw new Error(`${path.split('?')[0]} → ${res.status ?? res.message}`);
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
};

process.umask(0o077);
const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', '_').replace(':', '');
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const out = join(repo, 'reference', 'now', 'db-backup', stamp);
try { execFileSync('git', ['check-ignore', '-q', join(out, 'x')], { cwd: repo }); } catch { console.error('백업 폴더가 git 에서 제외돼 있지 않다 — 멈춤'); process.exit(1); }
mkdirSync(out, { recursive: true });
const manifest = { at: new Date().toISOString(), project: new URL(url).hostname.split('.')[0], tables: {}, files: {}, problems: [] };
const save = (name, rows) => writeFileSync(join(out, `${name}.jsonl.gz`), gzipSync(rows.map(r => JSON.stringify(r)).join('\n')));

// 표 — 기본키 순서로 끝까지. 순서가 없으면 쪽 경계에서 빠지거나 겹친다
const { definitions } = await (await call('/rest/v1/')).json();
for (const [table, def] of Object.entries(definitions)) {
    const pk = Object.entries(def.properties).filter(([, p]) => p.description?.includes('<pk/>')).map(([c]) => c);
    if (!pk.length) { manifest.problems.push(`${table}: 기본키를 모름 — 건너뜀`); continue; }
    const rows = [];
    for (;;) {
        const page = await (await call(`/rest/v1/${table}?select=*&order=${pk.join(',')}&limit=1000&offset=${rows.length}`)).json();
        rows.push(...page);
        if (page.length < 1000) break;
    }
    const total = Number((await call(`/rest/v1/${table}?select=${pk[0]}`, { method: 'HEAD', headers: { Prefer: 'count=exact', Range: '0-0' } })).headers.get('content-range')?.split('/')[1]);
    const unique = new Set(rows.map(r => pk.map(c => r[c]).join('|'))).size;
    if (unique !== rows.length || rows.length < total) manifest.problems.push(`${table}: 받은 ${rows.length}(중복 뺀 ${unique}) / 전체 ${total}`);
    save(table, rows);
    manifest.tables[table] = rows.length;
}

const users = [];
for (let page = 1; ; page++) {
    const { users: batch } = await (await call(`/auth/v1/admin/users?page=${page}&per_page=500`)).json();
    users.push(...batch);
    if (batch.length < 500) break;
}
// 목록에는 Google·카카오 연결 정보(identities)가 빠져 온다 — 되살릴 때 필요하니 정식 회원은 하나씩 받는다
for (const [i, user] of users.entries()) if (!user.is_anonymous) users[i] = await (await call(`/auth/v1/admin/users/${user.id}`)).json();
if (users.some(u => !u.is_anonymous && !u.identities?.length)) manifest.problems.push('auth-users: 로그인 연결 정보가 없는 회원이 있다');
save('auth-users', users);
manifest.tables['auth-users'] = users.length;

if (!process.argv.includes('--no-files')) {
    for (const { id: bucket } of await (await call('/storage/v1/bucket')).json()) {
        const list = async prefix => {
            const found = [];
            for (let offset = 0; ; offset += 1000) {
                const page = await (await call(`/storage/v1/object/list/${bucket}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) })).json();
                for (const item of page) {
                    const path = prefix ? `${prefix}/${item.name}` : item.name;
                    if (item.id) found.push({ path, size: item.metadata?.size }); else found.push(...await list(path));
                }
                if (page.length < 1000) return found;
            }
        };
        const files = await list(''), root = join(out, 'files', bucket);
        let bytes = 0;
        for (const { path, size } of files) {
            const target = resolve(root, path);
            // 파일 이름은 사용자가 정한 값이다 — 백업 폴더 밖으로 나가는 경로는 쓰지 않는다
            if (!target.startsWith(root + '/')) { manifest.problems.push(`${bucket}: 이상한 경로 하나를 건너뜀`); continue; }
            try {
                const body = Buffer.from(await (await call(`/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`)).arrayBuffer());
                if (size !== undefined && body.length !== size) manifest.problems.push(`${bucket}: 크기가 다른 파일 하나(${body.length}/${size})`);
                mkdirSync(dirname(target), { recursive: true });
                writeFileSync(target, body);
                bytes += body.length;
            } catch (error) { manifest.problems.push(`${bucket}: 받지 못한 파일 하나 — ${String(error.message).slice(-20)}`); }
        }
        manifest.files[bucket] = { files: files.length, mb: Math.round(bytes / 1e5) / 10 };
    }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(out);
console.log(JSON.stringify(manifest, null, 1));
process.exit(manifest.problems.length ? 1 : 0);
