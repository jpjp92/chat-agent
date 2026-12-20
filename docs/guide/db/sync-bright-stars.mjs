/**
 * 이름 있는 밝은 별 좌표표 만들기 — d3-celestial(BSD-3, Olaf Frohn)의 starnames.json + stars.6.json → data/bright-stars.json.
 * 별자리 카드가 모델이 쓴 별 좌표를 이름으로 바로잡는 데 쓴다(PLAN_SIM_IMPROVEMENT_261220 A6 — 모델이 Bellatrix 에 Alnilam 좌표를 늘 같게 냄).
 * 앱은 결과 파일만 읽는다. 원본 데이터가 바뀌었을 때만 다시 돌린다.
 *
 * 실행(저장소 루트):
 *   node docs/guide/db/sync-bright-stars.mjs            # GitHub 에서 받아 생성
 *   node docs/guide/db/sync-bright-stars.mjs <폴더>     # 미리 받아 둔 starnames.json·stars.6.json 으로
 *
 * 한 줄 = [ra(시), dec(도), 등급, 영어 이름, 한국어, 별칭…] — 별칭은 앱 화면 언어 이름(영어와 다를 때만).
 * 화면 언어를 늘리면(ja·zh 예정) ALIAS_LANGS 에 더하고 다시 돌린다 — 원본에 ja·zh 이름이 있다.
 * 라이선스 원문은 data/bright-stars.LICENSE.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const ALIAS_LANGS = ['es', 'fr'];
const SRC = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data';
const dir = process.argv[2];
const load = async (f) => dir ? JSON.parse(readFileSync(resolve(dir, f), 'utf-8')) : (await fetch(`${SRC}/${f}`)).json();

const names = await load('starnames.json');
const stars = new Map((await load('stars.6.json')).features.map(f => [String(f.id), f]));
const clean = (s) => (s || '').replace(/[\u200e\u200f]/g, '').trim();
const rows = [];
for (const [hip, n] of Object.entries(names)) {
    const en = clean(n.name), f = stars.get(hip);
    if (!en || !f) continue;
    const [lon, dec] = f.geometry.coordinates;
    const ra = ((lon % 360) + 360) % 360 / 15;
    const aliases = [...new Set(ALIAS_LANGS.map(k => clean(n[k])).filter(a => a && a !== en))];
    rows.push([Number(ra.toFixed(4)), Number(dec.toFixed(4)), f.properties.mag, en, clean(n.ko), ...aliases]);
}
rows.sort((a, b) => a[2] - b[2]);
const out = { source: 'd3-celestial (BSD-3-Clause, (c) 2015 Olaf Frohn) — see bright-stars.LICENSE', generatedAt: new Date().toISOString(), stars: rows };
writeFileSync(resolve(process.cwd(), 'data/bright-stars.json'), JSON.stringify(out).replace(/\],\[/g, '],\n['));
console.log(`별 ${rows.length}개 → data/bright-stars.json`);
