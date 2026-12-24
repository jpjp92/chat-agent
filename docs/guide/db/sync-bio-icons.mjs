/**
 * 생물학 아이콘 적재 — 매니페스트 → SVG 받기 → 정리 → 버킷 `bio-icons` 업로드 → 테이블 `bio_icons` upsert
 *
 * 먼저 docs/guide/db/bio-icons.sql 실행(버킷·테이블). 계획: docs/plans/viz/PLAN_BIO_DIAGRAM_261129.md §4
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
import { pathToFileURL } from 'url';
import { createClient } from '@supabase/supabase-js';
import { DOMParser, DOMImplementation, XMLSerializer } from '@xmldom/xmldom';

const env = Object.fromEntries(readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8').split('\n')
    .filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const SB_URL = env.SUPABASE_URL, SB_KEY = env.SUPABASE_KEY;
if (!SB_URL || !SB_KEY) { console.error('SUPABASE_URL·SUPABASE_KEY 필요'); process.exit(1); }
const supabase = createClient(SB_URL, SB_KEY);
const isDryRun = process.argv.includes('--dry-run');

const MANIFEST = resolve(process.cwd(), 'docs/plans/viz/PLAN_BIO_DIAGRAM_261129.icons.json');
const ALLOWED = new Set(['CC0-1.0', 'PDM-1.0', 'MIT', 'CC-BY-4.0', 'CC-BY-3.0']);
const BUCKET = 'bio-icons';
const MAX_BYTES = 512 * 1024;

/**
 * SVG 정리 — 공개 버킷에서 그대로 서빙되므로 **파싱 후 허용 목록**으로 다시 만든다(정규식 제거는 우회된다:
 * 엔티티로 감춘 href, 접두사 붙은 script, style 요소 등 — 11-29 보안 검토).
 * - 요소: 그리기에 필요한 것만(아래 ELEMENTS). 나머지(script·foreignObject·style·iframe·image·a …)는 자식째 버린다.
 * - 속성: 표시 속성만(ATTRS). on* 이벤트는 목록에 없으니 빠진다.
 * - href: `#조각` 만. 스타일 값에 `url(` 이 있으면 `url(#…)` 만 허용.
 */
const ELEMENTS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs',
    'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'use', 'symbol', 'title', 'desc']);
const ATTRS = new Set(['viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points',
    'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
    'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'transform', 'id', 'clip-path', 'clip-rule', 'mask', 'offset',
    'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'fx', 'fy', 'preserveaspectratio', 'style',
    'href', 'xlink:href', 'version', 'xmlns', 'xmlns:xlink', 'display', 'visibility']);
const safeValue = (name, value) => {
    const v = value.trim();
    if (name === 'href' || name === 'xlink:href') return /^#[\w-]+$/.test(v);
    if (/url\s*\(/i.test(v)) return /^[^()]*url\(\s*#[\w-]+\s*\)[^()]*$/i.test(v) && !/[<>]/.test(v);
    return !/javascript:|expression\s*\(|@import|[<>]/i.test(v);
};

export function sanitizeSvg(svg) {
    const errors = [];
    const doc = new DOMParser({ onError: (level, msg) => { if (level !== 'warning') errors.push(msg); } }).parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    if (errors.length || !root || root.localName.toLowerCase() !== 'svg') throw new Error('SVG 파싱 실패 ' + (errors[0] ?? ''));
    // <style> 은 버리되, 단순한 클래스 규칙(.cls-1{fill:#abc;stroke:…})의 표시 속성만 요소 속성으로 옮긴다 —
    // Bioicons 일부(박테리오파지·세균·잎·바이러스)가 색을 클래스로 준다. 선택자·속성·값 모두 허용 목록으로 걸러
    // 스타일 시트 자체는 남기지 않는다.
    const classDecls = new Map();
    for (const st of Array.from(doc.getElementsByTagName('style'))) {
        for (const m of (st.textContent ?? '').matchAll(/((?:\.[\w-]+\s*,?\s*)+)\{([^}]*)\}/g)) {
            const decls = m[2].split(';').map(d => d.split(':').map(x => x.trim())).filter(([k, v]) => k && v && ATTRS.has(k.toLowerCase()) && k !== 'style' && safeValue(k, v));
            for (const cls of m[1].split(',').map(x => x.trim().replace(/^\./, '')).filter(Boolean)) {
                classDecls.set(cls, [...(classDecls.get(cls) ?? []), ...decls]);
            }
        }
    }
    const out = new DOMImplementation().createDocument('http://www.w3.org/2000/svg', 'svg', null);
    const copy = (src, dst) => {
        for (const cls of (src.getAttribute?.('class') ?? '').split(/\s+/).filter(Boolean)) {
            for (const [k, v] of classDecls.get(cls) ?? []) dst.setAttribute(k, v);
        }
        for (const a of Array.from(src.attributes ?? [])) {
            const name = a.name.toLowerCase();
            if (ATTRS.has(name) && safeValue(name, a.value)) dst.setAttribute(a.name, a.value);
        }
        for (const c of Array.from(src.childNodes)) {
            if (c.nodeType === 1) {
                if (!ELEMENTS.has(c.localName.toLowerCase())) continue; // 허용 밖 요소는 자식째 버린다
                const el = out.createElementNS('http://www.w3.org/2000/svg', c.localName);
                copy(c, el); dst.appendChild(el);
            } else if (c.nodeType === 3 && /^(title|desc)$/i.test(src.localName)) {
                dst.appendChild(out.createTextNode(c.data));
            }
        }
    };
    copy(root, out.documentElement);
    out.documentElement.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const result = new XMLSerializer().serializeToString(out);
    if (/<script|foreignObject|javascript:|\son[a-z]+\s*=/i.test(result)) throw new Error('정리 후에도 실행 요소가 남음');
    return result;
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

// 직접 실행할 때만 적재 — 시험에서 sanitizeSvg 만 가져다 쓸 수 있게
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
