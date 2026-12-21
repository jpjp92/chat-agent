/**
 * 배경 오브·브라우저 가장자리 색 — `npx tsx tests/test-edge-color.mts`
 *
 * 오브는 셸이 쌓임 맥락(isolate)이 없으면 셸 배경 뒤로 숨는다 — 지워도 아무 오류가 없어 소스로 고정한다.
 * 가장자리는 html 위→아래 그라데이션 + body 투명 + 안드로이드 theme-color (docs/plans/PLAN_EDGE_COLOR_ORB_261221.md)
 */
import fs from 'node:fs';
import path from 'node:path';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { if (ok) pass++; else fail++; console.log(`${ok ? '✅' : '❌'} ${name}`); };

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const app = read('App.tsx');
const css = read('app/globals.css');
const layout = read('app/layout.tsx');

check('셸이 isolate(오브가 셸 배경 위에)', /className="app-viewport-shell isolate /.test(app));
check('오브 층은 셸 안 -z-10', /pointer-events-none fixed inset-0 -z-10 overflow-hidden/.test(app));
const darkOrbs = [...app.matchAll(/oklch\([^)]*\)', opacity:([\d.]+)/g)].map(m => Number(m[1]));
check('다크 오브 투명도 2/3(0.30·0.21·0.17)', JSON.stringify(darkOrbs) === JSON.stringify([0.3, 0.21, 0.17]));

check('라이트 가장자리 변수·color-scheme', /:root \{\s*--edge-top: #e2e8fe;\s*--edge-bottom: #e3f5fa;\s*color-scheme: light;/.test(css));
check('다크 가장자리 변수·color-scheme', /:root\.dark \{\s*--edge-top: #0c264e;\s*--edge-bottom: #172750;\s*color-scheme: dark;/.test(css));
check('html 위→아래 그라데이션', /html \{[^}]*background: linear-gradient\(var\(--edge-top\), var\(--edge-bottom\)\)/.test(css));
check('body 배경 없음(html 이 비치게)', !/<body className="[^"]*\bbg-/.test(layout));
check('theme-color 를 --edge-top 으로, 테마 바뀔 때', /getPropertyValue\('--edge-top'\)[\s\S]{0,400}meta\.content = top;\s*\}, \[isDark\]\);/.test(app));

console.log(`\n${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
