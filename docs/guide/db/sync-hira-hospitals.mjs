/**
 * 심평원 「전국 병의원 및 약국 현황」 CSV → Supabase `hira_hospitals`. 분기마다 새 파일을 받아 다시 돌린다.
 *
 * 실행: node --env-file=.env.local docs/guide/db/sync-hira-hospitals.mjs "<폴더>" [--dry-run]
 * 폴더 이름 끝의 날짜(`…_20260930`)가 기준일이다. 1번(병원정보)·5번(진료과목) 파일만 읽는다.
 * 새 기준일의 행을 모두 넣은 뒤에만 옛 행을 지운다 — 중간에 끊겨도 목록이 비지 않는다. 먼저 `hira-hospitals.sql` 실행.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const dir = resolve(process.argv[2] ?? ''), dryRun = process.argv.includes('--dry-run');
const stamp = basename(dir).match(/(\d{4})(\d{2})(\d{2})$/);
if (!stamp) { console.error('폴더 이름 끝에 기준일(YYYYMMDD)이 있어야 한다'); process.exit(1); }
const asOf = stamp.slice(1).join('-');

/** 따옴표 안의 쉼표·줄바꿈을 지키는 CSV 읽기. 행마다 { 열 이름: 값 } */
function* readCsv(prefix) {
    const file = readdirSync(dir).find((name) => name.startsWith(`${prefix}.`) && name.endsWith('.csv'));
    if (!file) throw new Error(`${prefix}번 파일이 없다`);
    const text = new TextDecoder('euc-kr').decode(readFileSync(join(dir, file)));   // WHATWG euc-kr = CP949
    let header, row = [], cell = '', quoted = false;
    for (let i = 0; i <= text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c ?? '';
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(cell.trim()); cell = ''; }
        else if (c === '\n' || c === undefined) {
            row.push(cell.trim()); cell = '';
            if (!header) header = row;
            else if (row.length === header.length) yield Object.fromEntries(header.map((h, j) => [h, row[j]]));
            else if (row.length > 1) throw new Error(`${file}: 칸 수가 다르다 — ${row[1]}`);
            row = [];
        } else if (c !== '\r') cell += c;
    }
}

const subjects = new Map();
for (const r of readCsv('5')) {
    const id = r['암호화요양기호'];
    if (!subjects.has(id)) subjects.set(id, new Set());
    subjects.get(id).add(r['진료과목코드']);
}
const num = (v) => (Number(v) ? Number(v) : null);
const rows = [];
for (const r of readCsv('1')) rows.push({
    ykiho: r['암호화요양기호'], name: r['요양기관명'], cl_code: r['종별코드'], cl_name: r['종별코드명'],
    sido_cd: r['시도코드'] === '240000' ? '360000' : r['시도코드'], sggu_name: r['시군구코드명'], dong: r['읍면동'] || null,
    address: r['주소'], phone: r['전화번호'] || null, url: r['병원홈페이지'] || null, opened: r['개설일자'] || null,
    doctors: Number(r['총의사수']) || 0, lat: num(r['좌표(Y)']), lon: num(r['좌표(X)']),
    subjects: [...(subjects.get(r['암호화요양기호']) ?? [])].sort(), as_of: asOf,
});
const broken = rows.filter((r) => !r.ykiho || !r.name || !r.address || !/^\d{6}$/.test(r.sido_cd)).length;
console.log(`기준일 ${asOf} · 병원 ${rows.length} · 진료과목 있는 곳 ${rows.filter((r) => r.subjects.length).length} · 잘못된 행 ${broken}`);
if (broken || rows.length < 50_000) { console.error('파일이 온전하지 않다 — 멈춤'); process.exit(1); }
if (dryRun) { console.log(rows[0]); process.exit(0); }

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY);
const BATCH = 1000;
for (let i = 0; i < rows.length; i += BATCH) {
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
        ({ error } = await db.from('hira_hospitals').upsert(rows.slice(i, i + BATCH), { onConflict: 'ykiho' }));
        if (!error) break;
    }
    if (error) { console.error(`${i}번째부터 실패 — 옛 행은 그대로 둔다:`, error.message); process.exit(1); }
    process.stdout.write(`\r넣음 ${Math.min(i + BATCH, rows.length)}/${rows.length}`);
}
const { count, error } = await db.from('hira_hospitals').select('ykiho', { count: 'exact', head: true }).eq('as_of', asOf);
if (error || count !== rows.length) { console.error(`\n넣은 수가 다르다(${count}) — 옛 행은 그대로 둔다`, error?.message ?? ''); process.exit(1); }
const removed = await db.from('hira_hospitals').delete({ count: 'exact' }).lt('as_of', asOf);
console.log(`\n완료 ${count}곳 · 옛 행 ${removed.error ? `삭제 실패: ${removed.error.message}` : `${removed.count}곳 삭제`}`);
