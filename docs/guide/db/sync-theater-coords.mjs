/**
 * 영화관 지점 좌표표 만들기 — data/theater-branches.json(CGV·롯데시네마·메가박스 지점) → 네이버 지역 검색 →
 * data/theater-coords.json(지점 코드 → 위경도). 영화관 카드 인라인 지도용(PLAN_INLINE_MAP_261213 §3).
 * 앱은 결과 파일만 읽는다 — 실행 중 추가 호출이 없다. 지점 목록을 갱신했을 때만 다시 돌린다.
 *
 * 실행(저장소 루트, .env.local 에 NAVER_CLIENT_ID·NAVER_CLIENT_SECRET):
 *   node docs/guide/db/sync-theater-coords.mjs             # 전체(약 420회 호출, 무료 한도 일 25,000)
 *   node docs/guide/db/sync-theater-coords.mjs --limit 5   # 체인마다 5곳만(시험)
 *   node docs/guide/db/sync-theater-coords.mjs --dry-run   # 파일 쓰지 않고 결과만 출력
 *
 * 매칭: "체인명 지점명" 으로 검색 → 분류에 '영화관' 이 든 결과 중 제목에 체인명이 있는 것.
 * 롯데는 지점 목록의 주소와 도로명 주소를 대조해 고른다. 못 찾거나 애매한 지점은 마지막에 목록으로 출력 —
 * 수작업으로 확인한다(좌표표에 넣지 않는다 = 지도에서 빠질 뿐 카드는 그대로).
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const env = Object.fromEntries(readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8').split('\n')
    .filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const ID = env.NAVER_CLIENT_ID, SECRET = env.NAVER_CLIENT_SECRET;
if (!ID || !SECRET) { console.error('NAVER_CLIENT_ID·NAVER_CLIENT_SECRET 필요(.env.local)'); process.exit(1); }

const argv = process.argv.slice(2);
const isDryRun = argv.includes('--dry-run');
const limitAt = argv.indexOf('--limit');
const LIMIT = limitAt >= 0 ? Number(argv[limitAt + 1]) || 5 : Infinity;

const BRANCHES = resolve(process.cwd(), 'data/theater-branches.json');
const OUT = resolve(process.cwd(), 'data/theater-coords.json');
const branches = JSON.parse(readFileSync(BRANCHES, 'utf-8'));

const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
const strip = (s) => decode(String(s || '').replace(/<[^>]+>/g, '')).trim();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const CHAIN = {
    cgv: { query: 'CGV', mark: /CGV/i },
    lotte: { query: '롯데시네마', mark: /롯데시네마/ },
    mega: { query: '메가박스', mark: /메가박스/ },
};

function list(chain) {
    if (chain === 'cgv') return branches.cgv.flatMap(r => r.sites.map(s => ({ code: s.code, nm: decode(s.nm) })));
    if (chain === 'lotte') return branches.lotte.map(c => ({ code: c.code, nm: decode(c.nm), addr: c.addr || '' }));
    return branches.mega.map(b => ({ code: b.brchNo, nm: decode(b.nm) }));
}

/** 네이버 지역 검색 mapx/mapy — 현행은 WGS84 × 10^7 정수 문자열 */
function toLatLon(mapx, mapy) {
    const x = Number(mapx), y = Number(mapy);
    if (!(x > 1e8 && y > 1e7)) return null; // 옛 KATEC 형식 등 — 쓰지 않는다
    const lat = y / 1e7, lon = x / 1e7;
    return lat >= 33 && lat <= 39 && lon >= 124 && lon <= 132 ? { lat: +lat.toFixed(6), lon: +lon.toFixed(6) } : null;
}

async function search(query) {
    const url = `https://openapi.naver.com/v1/search/local.json?display=5&query=${encodeURIComponent(query)}`;
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(url, { headers: { 'X-Naver-Client-Id': ID, 'X-Naver-Client-Secret': SECRET } });
        if (res.status === 429) { await sleep(1000 * (attempt + 1)); continue; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()).items || [];
    }
    throw new Error('429 반복');
}

/**
 * 확인된 별칭 — 네이버에 다른 이름으로 등록된 지점(2026-12-13 결과를 주소로 대조). 검색어이자 정확 일치 이름으로 쓴다.
 * 확신이 없는 곳(목동·마산 합성동·센트럴락)과 휴관 지점은 넣지 않는다 — 지도에서 빠질 뿐이다.
 */
const ALIAS = {
    cgv: { '0365': '드라이브인 용인크랙사이드', '0308': '주안', '0113': '신세계백화점의정부점', '0089': '신세계백화점센텀시티점' },
    lotte: { '1|2|3031': '롯데피트인 산본점', '1|3|4002': '롯데백화점대전점' },
    mega: { '0062': '스타필드수원점', '7122': '하양', '0072': '프리미엄만경관' },
};

const addrTokens = (a) => String(a || '').replace(/\(.*?\)/g, ' ').split(/\s+/).filter(t => t.length >= 2);
const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

/** 지점명 변형 — 목록은 "청주(서문)"·"수원(수원역)" 처럼 괄호를 쓰고, 네이버는 "청주서문"·"수원" 으로 쓴다 */
function variants(nm) {
    const full = norm(nm);
    const base = norm(nm.replace(/\(.*?\)/g, ''));
    const joined = norm(nm.replace(/[()]/g, ''));
    const inner = norm((nm.match(/\((.*?)\)/) || [])[1] || '');
    return { full, base, joined, inner };
}

/**
 * 점수: 제목이 "체인명+전체 이름(괄호 포함·괄호 붙임)" 으로 시작하면 +3, 제목이 "체인명+이름(+점)" 과 정확히 같으면 +5.
 * 괄호를 뗀 짧은 이름은 **정확히 같을 때만** 인정한다 — "마산(합성동)" 이 "마산터미널" 에 붙지 않게.
 */
function pick(chain, b, items) {
    const mark = CHAIN[chain].mark;
    const cands = items.filter(it => /영화관/.test(it.category || '') && mark.test(strip(it.title)));
    if (!cands.length) return { why: '영화관 결과 없음' };
    const v = variants(b.nm);
    const chainN = norm(CHAIN[chain].query);
    const alias = norm(ALIAS[chain]?.[b.code] || '');
    const names = [...new Set([v.full, v.base, v.joined, v.inner, alias].filter(Boolean))];
    const scored = cands.map(it => {
        const title = norm(strip(it.title));
        let score = 0, via = '';
        // "체인명+이름" 으로 시작할 때만 — 부분 포함이면 "포항" 이 "남포항" 에 붙었다
        if ([v.full, v.joined].some(n => n && title.startsWith(chainN + n))) { score += 3; via = 'name'; }
        const exact = names.find(n => title === chainN + n || title === chainN + n + '점');
        if (exact) { score += 5; via = exact === v.full || exact === v.joined || exact === alias ? 'name' : 'short'; }
        if (chain === 'lotte' && b.addr) {
            const road = String(it.roadAddress || it.address || '');
            score += addrTokens(b.addr).filter(t => road.includes(t)).length;
        }
        return { it, score, via };
    }).sort((x, y) => y.score - x.score);
    const best = scored[0];
    if (best.score < 3) return { why: `지점명 불일치(최선: ${strip(best.it.title)})` };
    if (scored[1] && scored[1].score === best.score && norm(strip(scored[1].it.title)) !== norm(strip(best.it.title))) {
        return { why: `후보 동점(${strip(best.it.title)} / ${strip(scored[1].it.title)})` };
    }
    const ll = toLatLon(best.it.mapx, best.it.mapy);
    if (!ll) return { why: `좌표 형식 확인 필요(mapx=${best.it.mapx})` };
    return { hit: { ...ll, title: strip(best.it.title), addr: String(best.it.roadAddress || best.it.address || '') }, short: best.via === 'short' };
}

/** 원 이름으로 못 찾으면 괄호를 뗀 이름·괄호를 붙인 이름으로 다시 검색 */
async function findBranch(chain, b) {
    const queries = [...new Set([b.nm, b.nm.replace(/\(.*?\)/g, '').trim(), b.nm.replace(/[()]/g, ''), ALIAS[chain]?.[b.code]])].filter(Boolean);
    let last = { why: '검색 안 함' }, n = 0;
    for (const q of queries) {
        const items = await search(`${CHAIN[chain].query} ${q}`);
        n++;
        last = pick(chain, b, items);
        if (last.hit) break;
        await sleep(120);
    }
    return { ...last, calls: n };
}

const out = { generatedAt: new Date().toISOString(), source: 'naver-local-search', cgv: {}, lotte: {}, mega: {} };
const misses = [], shortHits = [];
let calls = 0;
for (const chain of ['cgv', 'lotte', 'mega']) {
    const all = list(chain);
    const targets = Number.isFinite(LIMIT) ? all.slice(0, LIMIT) : all;
    for (const b of targets) {
        try {
            const r = await findBranch(chain, b);
            calls += r.calls;
            if (r.hit) {
                // 화면엔 위경도만 쓴다(영화관 카드 묶음 크기) — 이름·주소 대조는 아래 출력으로
                out[chain][b.code] = { lat: r.hit.lat, lon: r.hit.lon };
                if (r.short) shortHits.push(`${chain}\t${b.code}\t${b.nm}\t→ ${r.hit.title}\t${r.hit.addr}`);
            } else misses.push(`${chain}\t${b.code}\t${b.nm}\t${r.why}`);
        } catch (e) {
            misses.push(`${chain}\t${b.code}\t${b.nm}\t오류 ${e.message}`);
        }
        await sleep(120); // 초당 10회 한도 아래로
    }
    console.log(`${chain}: ${Object.keys(out[chain]).length}/${targets.length}`);
}
console.log(`호출 ${calls}회 · 못 찾음 ${misses.length}곳 · 괄호 뗀 이름으로 찾음(확인 권장) ${shortHits.length}곳`);
if (shortHits.length) console.log(['[확인 권장] 체인\t코드\t지점\t→ 찾은 이름\t주소', ...shortHits].join('\n'));
if (misses.length) console.log(['[못 찾음] 체인\t코드\t지점\t사유', ...misses].join('\n'));
if (!isDryRun) { writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n'); console.log(`저장: ${OUT}`); }
