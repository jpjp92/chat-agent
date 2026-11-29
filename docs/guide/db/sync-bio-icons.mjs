/**
 * 생물학 아이콘 적재 — 매니페스트 → SVG 받기 → 정리 → 버킷 `bio-icons` 업로드 → 테이블 `bio_icons` upsert
 *
 * 먼저 docs/guide/db/bio-icons.sql 실행(버킷·테이블). 계획: docs/plans/PLAN_BIO_DIAGRAM_261129.md §4
 *
 * 실행(저장소 루트):
 *   node docs/guide/db/sync-bio-icons.mjs            # 전체(멱등 — 같은 파일은 덮어쓰기)
 *   node docs/guide/db/sync-bio-icons.mjs --dry-run  # 받기·정리만, 업로드 안 함
 *
 * 라이선스: 매니페스트의 license 가 허용 목록(CC0·PDM·MIT·CC BY)이 아니면 건너뛴다 — 테이블 check 제약과 같은 기준.
 * 원본 해시가 테이블의 값과 다르면 경고한다(상류 파일이 바뀌었다 — 라이선스 재확인 필요).
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { createHash } from 'crypto';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8').split('\n')
    .filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const SB_URL = env.SUPABASE_URL, SB_KEY = env.SUPABASE_KEY;
if (!SB_URL || !SB_KEY) { console.error('SUPABASE_URL·SUPABASE_KEY 필요'); process.exit(1); }
const supabase = createClient(SB_URL, SB_KEY);
const isDryRun = process.argv.includes('--dry-run');

const MANIFEST = resolve(process.cwd(), 'docs/plans/PLAN_BIO_DIAGRAM_261129.icons.json');
const ALLOWED = new Set(['CC0-1.0', 'PDM-1.0', 'MIT', 'CC-BY-4.0', 'CC-BY-3.0']);
const BUCKET = 'bio-icons';
const MAX_BYTES = 512 * 1024;

/**
 * SVG 정리 — 공개 버킷에서 그대로 서빙되므로 실행될 수 있는 것은 전부 뺀다.
 * script·foreignObject 요소, on* 이벤트 속성, 외부(http·javascript·data:text) 참조, <?xml-stylesheet?>.
 * 남는 게 <svg> 로 시작하지 않으면 실패로 본다.
 */
function sanitizeSvg(svg) {
    let s = svg
        .replace(/<\?xml-stylesheet[^>]*\?>/gi, '')
        .replace(/<!DOCTYPE[^>]*>/gi, '')
        .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
        .replace(/<script[^>]*\/>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s(xlink:)?href\s*=\s*("|')\s*(https?:|javascript:|data:text)[^"']*\2/gi, '');
    s = s.replace(/^[\s\S]*?(<svg[\s>])/i, '$1').trim();
    if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) throw new Error('정리 후 SVG 가 아님');
    if (/<script|javascript:|\son[a-z]+\s*=/i.test(s)) throw new Error('정리 후에도 실행 요소가 남음');
    return s;
}

async function main() {
    const { items } = JSON.parse(readFileSync(MANIFEST, 'utf-8'));
    const { data: existing } = isDryRun ? { data: [] } : await supabase.from('bio_icons').select('id, original_sha256');
    const prevHash = new Map((existing ?? []).map(r => [r.id, r.original_sha256]));
    let ok = 0, skipped = 0, failed = 0;

    for (const it of items) {
        if (!ALLOWED.has(it.license)) { console.warn(`  건너뜀 ${it.id}: 라이선스 ${it.license}`); skipped++; continue; }
        try {
            const res = await fetch(it.svg, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'chat-agent-bio-icons' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const raw = await res.text();
            if (raw.length > MAX_BYTES) throw new Error(`너무 큼 ${raw.length}B`);
            const sha = createHash('sha256').update(raw).digest('hex');
            if (prevHash.get(it.id) && prevHash.get(it.id) !== sha) console.warn(`  ⚠️ ${it.id}: 원본이 바뀌었다 — 라이선스 재확인`);
            const clean = sanitizeSvg(raw);
            const path = `${it.source}/${it.id}.svg`;

            if (isDryRun) { console.log(`  [dry] ${path} ${raw.length}B → ${clean.length}B`); ok++; continue; }

            const up = await supabase.storage.from(BUCKET).upload(path, Buffer.from(clean), { contentType: 'image/svg+xml', upsert: true, cacheControl: '604800' });
            if (up.error) throw new Error('업로드: ' + up.error.message);
            const { error } = await supabase.from('bio_icons').upsert({
                id: it.id, name_ko: it.ko, name_en: it.name_en ?? null, sci_name: it.sci_name ?? null, aliases: it.aliases ?? [],
                kind: it.kind, storage_path: path, source: it.source, source_page: it.page, license: it.license,
                license_url: it.license_url, author: it.author ?? null, attribution: it.attribution ?? null,
                original_sha256: sha, checked_at: '2026-11-29', active: true,
            }, { onConflict: 'id' });
            if (error) throw new Error('테이블: ' + error.message);
            console.log(`  ✓ ${path} (${it.license})`);
            ok++;
        } catch (e) {
            console.error(`  ✗ ${it.id}: ${e.message}`);
            failed++;
        }
    }
    // 🔴 이 줄을 잘라내지 말 것 — 실패 건수를 놓친다(sync-mfds-pills 와 같은 교훈)
    console.log(`\n완료: ${ok}건 ${isDryRun ? '확인' : '적재'}, ${skipped}건 라이선스 건너뜀, ${failed}건 실패`);
    if (failed) process.exitCode = 1;
}

main();
