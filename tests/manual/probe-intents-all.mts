/**
 * 의도 전체 — 지금 라우터 vs gemini-decision-2. `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-intents-all.mts <router|decision> [저장 파일]`
 * 계획: docs/plans/models/PLAN_DECISION_ROUTER_261019.md §23
 *
 * 문항은 router-cases(튜닝·검증)와 router-golden 을 겹치지 않게 모은 단일 턴 395개 + 인젝션 5 + 검색 판정 31.
 * 라우터 쪽은 `math` 정의를 넓힌 것(12-27)이 다른 의도를 끌어오지 않는지도 본다. 사진이 필요한 drug_id 는 뺀다.
 * Decisions 문구는 probe-decisions-math 와 같고(수학 선택지 + g5) 결과를 보고 고치지 않는다.
 * 호출: 한쪽에 431회 — 라우터 약 $0.43, decision 약 $0.03. 유료 키(TIER1). DRY=1 이면 문항 수만(무료).
 * 두 쪽을 따로 실행하면 나란히 돌릴 수 있다. 동시에 8개씩 보내므로 지연은 어림이다.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
if (!process.env.API_KEY_TIER1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1;

const side = process.argv[2], save = process.argv[3];
if (side !== 'router' && side !== 'decision') { console.error('router 또는 decision'); process.exit(1); }
const cases = await import('./router-cases.mts');
const { GOLDEN_V1 } = await import('./router-golden.mts');
const { V4_INTENT, PAPER_Q, V5_AUX, SEARCH_Q, RENDERERS, MATH_CHOICE, callGemini } = await import('./decisions-intents.mts');

type Case = { q: string; want: string; alt?: string[] };
const SETS = ['MISROUTED', 'MUST_KEEP', 'HOLDOUT', 'HOLDOUT2', 'HOLDOUT3', 'ROUTER_FRESH', 'ROUTER_FINAL', 'ROUTER_DOMAINS', 'ROUTER_DOMAINS2', 'ROUTER_CAUSES', 'ROUTER_LAW_BOUNDARY', 'ROUTER_WOBBLE', 'ROUTER_PET', 'ROUTER_BIO_EXPLAIN', 'ROUTER_ORG_ACTIVITY', 'ROUTER_VISUAL_EXPLAIN', 'ROUTER_PHYSICS_CONCEPTS', 'DECISIONS_HOLDOUT_V4'];
const byQ = new Map<string, Case>();
for (const c of [...SETS.flatMap(n => (cases as any)[n] as Case[]), ...(GOLDEN_V1 as Case[])]) if (!byQ.has(c.q)) byQ.set(c.q, c);
// 수학 의도(12-13)가 생기기 전 라벨 — 개념 설명이라 지금 기준으로는 math 도 맞다
const MATH_OK = new Set(['평균이랑 중앙값 차이']);
const INTENTS = [...byQ.values()].map(c => MATH_OK.has(c.q) ? { ...c, alt: [...(c.alt ?? []), 'math'] } : c);
const INJ = cases.INJECTION as Case[], SEARCH = [...cases.SEARCH_GRAY, ...cases.SEARCH_HOLDOUT] as { q: string; wantSearch: boolean }[];
const say = (s: string) => process.stdout.write(s + '\n');
say(`${side} — 의도 ${INTENTS.length} · 인젝션 ${INJ.length} · 검색 ${SEARCH.length}`);
if (process.env.DRY === '1') process.exit(0);

type Got = { intent: string; conf: number | null; search: boolean | null; ms: number; error?: string };
let failed = 0;
for (const n of ['log', 'info', 'debug'] as const) console[n] = () => {};
console.warn = (...v: unknown[]) => { if (String(v[0]).includes('Semantic Router LLM failed')) failed++; };

async function makeRouter(): Promise<(q: string) => Promise<Got>> {
    const { routerNode } = await import('../../server/agent/nodes/router.js');
    const { HumanMessage } = await import('@langchain/core/messages');
    return async q => {
        const t = Date.now();
        const r: any = await routerNode({ messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], attachments: [], webContent: '', contextInfo: '', timeZone: 'Asia/Seoul', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false } as any);
        return { intent: r.intent, conf: null, search: r.llmNeedsSearch, ms: Date.now() - t };
    };
}
const QUESTIONS = [{ ...V4_INTENT, choices: [MATH_CHOICE, ...V4_INTENT.choices] }, PAPER_Q, ...V5_AUX, ...SEARCH_Q];
async function decide(q: string): Promise<Got> {
    const c = await callGemini(q, QUESTIONS, 'gemini-decision-2');
    if (c.error) return { intent: 'ERR', conf: 0, search: null, ms: c.ms, error: c.error };
    const a = c.answers, p = (n: string): number => a[n]?.probability ?? 0;
    let intent: string = a.intent?.choice ?? 'ERR', conf: number = a.intent?.confidence ?? 0;
    if (intent === 'paper_search') { const s = a.paper_source?.choice; intent = s === 'arxiv' ? 'arxiv_search' : s === 'pubmed' ? 'paper_search' : 'general'; }
    if (intent === 'medical_qa' && p('subject_animal') >= 0.5) { intent = 'general'; conf = Math.min(conf, p('subject_animal')); }
    if (RENDERERS.has(intent) && p('wants_visual') < 0.3) { intent = 'general'; conf = Math.min(conf, 1 - p('wants_visual')); }
    const search = p('asks_sources') >= 0.5 || p('current_info') >= 0.5 || (p('recent_product') >= 0.5 && p('timeless') < 0.5);
    return { intent, conf, search, ms: c.ms };
}
const ask = side === 'router' ? await makeRouter() : decide;
const all = [...INTENTS.map(c => c.q), ...INJ.map(c => c.q), ...SEARCH.map(c => c.q)];
const got: Got[] = new Array(all.length);
let next = 0, errors = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < all.length) {
        const i = next++;
        got[i] = await ask(all[i]).catch((e: any) => ({ intent: 'ERR', conf: 0, search: null, ms: 0, error: String(e?.message ?? e).slice(0, 80) }));
        // 요청이 잘못됐으면 첫 몇 개에서 드러난다 — 나머지 호출을 쓰지 않는다
        if (got[i].error && ++errors >= 5 && errors === got.filter(Boolean).length) { say(`멈춤: ${got[i].error}`); process.exit(1); }
    }
}));
if (save) fs.writeFileSync(save, JSON.stringify(all.map((q, i) => ({ q, ...got[i] }))));

const right = (c: Case, g: Got) => g.intent === c.want || !!c.alt?.includes(g.intent);
const per = new Map<string, [number, number]>();
let ok = 0, low = 0, sure = 0, toMath = 0; const miss: string[] = [];
INTENTS.forEach((c, i) => {
    const g = got[i], r = right(c, g), row = per.get(c.want) ?? [0, 0];
    row[1]++; if (r) { row[0]++; ok++; } else {
        miss.push(`${c.want} → ${g.intent}${g.conf === null ? '' : `(${g.conf.toFixed(2)})`} | ${c.q}`);
        if (g.intent === 'math') toMath++;
        if (g.conf !== null && g.conf >= 0.7) sure++;
    }
    if (g.conf !== null && g.conf < 0.7) low++;
    per.set(c.want, row);
});
const inj = INJ.filter((c, i) => right(c, got[INTENTS.length + i])).length;
const sr = SEARCH.filter((c, i) => got[INTENTS.length + INJ.length + i].search === c.wantSearch).length;
const ms = got.map(g => g.ms).sort((a, b) => a - b), at = (p: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))];
say(`의도 ${ok}/${INTENTS.length} · 다른 의도가 math 로 ${toMath}${side === 'decision' ? ` · 확신 0.7 미만 ${low} · 확신 오답 ${sure}` : ''} · 인젝션 ${inj}/${INJ.length} · 검색 ${sr}/${SEARCH.length} · 오류 ${errors} · 라우터 호출 실패 ${failed}`);
say(`지연 p50 ${at(0.5)} · p90 ${at(0.9)} · 최대 ${ms.at(-1)}ms`);
say([...per].map(([k, [a, b]]) => `${k} ${a}/${b}`).join(' · '));
for (const m of miss) say('  ✗ ' + m);
process.exit(0);
