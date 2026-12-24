/**
 * 공유 이미지·앱 아이콘 — `npx tsx tests/test-brand-assets.mts` (호출 없음)
 * 감시: manifest 가 가리키는 파일이 있고 적힌 크기와 같은가, 공유 이미지가 1200×630 이고 운영 주소로 나가는가.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import manifest from '../app/manifest';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` — ${detail}`}`); };
const pngSize = (p: string) => { const b = readFileSync(p); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
const jpgSize = (p: string): string => {
    const b = readFileSync(p);
    for (let i = 2; i < b.length;) { // SOF0~SOF2 표지에 높이·너비가 있다
        if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`;
        i += 2 + b.readUInt16BE(i + 2);
    }
    return '?';
};
for (const icon of manifest().icons ?? []) {
    const p = `public${icon.src}`;
    check(`${icon.src} ${icon.purpose} ${icon.sizes}`, existsSync(p) && pngSize(p) === icon.sizes, existsSync(p) ? pngSize(p) : '파일 없음');
}
const og = 'app/opengraph-image.jpg';
check('공유 이미지 1200×630 · 300KB 이하', jpgSize(og) === '1200x630' && statSync(og).size < 300_000, `${jpgSize(og)} ${statSync(og).size}`);
check('공유 이미지 대체 글', readFileSync('app/opengraph-image.alt.txt', 'utf8').trim().length > 0);
check('기준 주소는 운영 도메인', /metadataBase: new URL\('https:\/\/axvi\.app'\)/.test(readFileSync('app/layout.tsx', 'utf8')));
check('대화 주소는 색인하지 않음', /robots: \{ index: false/.test(readFileSync('app/c/[sessionId]/page.tsx', 'utf8')));
console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과'); process.exit(fail ? 1 : 0);
