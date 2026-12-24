/**
 * 배경 오브·브라우저 가장자리 색 — `npx tsx tests/test-edge-color.mts`
 *
 * 오브는 셸이 쌓임 맥락(isolate)이 없으면 셸 배경 뒤로 숨는다 — 지워도 아무 오류가 없어 소스로 고정한다.
 * 가장자리는 html 위→아래 그라데이션 + body 투명 + 안드로이드 theme-color (docs/plans/ui/PLAN_EDGE_COLOR_ORB_261221.md)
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
const darkOrbs = [...app.matchAll(/'--orb':'oklch\([^)]*\)', opacity:([\d.]+)/g)].map(m => Number(m[1]));
check('다크 오브 투명도 2/3(0.30·0.21·0.17)', JSON.stringify(darkOrbs) === JSON.stringify([0.3, 0.21, 0.17]));

// 주석은 빼고 본다 — 규칙 주석이 왜 블러를 안 쓰는지 설명하며 그 낱말을 쓴다
const orbRule = (/\.orb \{[^}]*\}/.exec(css)?.[0] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
check('오브는 방사형 그라데이션(색은 --orb)', /background: radial-gradient\(closest-side, var\(--orb\), transparent\)/.test(orbRule));
// 블러 원이 움직이면 위 유리 효과가 매 프레임 흐림을 다시 계산한다 — 폰 프레임 87ms·메뉴 156ms(DEV_261221 §3)
check('오브에 filter: blur 없음', !/filter:\s*blur/.test(orbRule));
check('오브 색을 background 로 직접 주지 않음(그라데이션을 덮음)', !/className="orb[^"]*" style=\{\{background:/.test(app));

check('라이트 가장자리 변수·color-scheme', /:root \{\s*--edge-top: #e2e8fe;\s*--edge-bottom: #e3f5fa;\s*color-scheme: light;/.test(css));
check('다크 가장자리 변수·color-scheme', /:root\.dark \{\s*--edge-top: #0c264e;\s*--edge-bottom: #172750;\s*color-scheme: dark;/.test(css));
check('html 위→아래 그라데이션', /html \{[^}]*background: linear-gradient\(var\(--edge-top\), var\(--edge-bottom\)\)/.test(css));
check('body 배경 없음(html 이 비치게)', !/<body className="[^"]*\bbg-/.test(layout));
check('theme-color 를 --edge-top 으로, 테마 바뀔 때', /getPropertyValue\('--edge-top'\)[\s\S]{0,400}meta\.content = top;\s*\}, \[isDark\]\);/.test(app));

// 다크 페이지 안 Google 로그인 버튼(iframe) — 색 체계가 어긋나면 흰 사각형 바탕(12-22)
check('Google 버튼 감싸개는 color-scheme 라이트', /className=\{`\[color-scheme:light\][\s\S]{0,500}<div ref=\{box\}/.test(read('components/GoogleIdButton.tsx')));

console.log(`\n${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
