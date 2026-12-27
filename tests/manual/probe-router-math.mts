/**
 * 수학 의도 라우팅 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-router-math.mts [반복=1]` (PLAN_MATHPLOT_261213 §9-12)
 *
 * 적분·분포 확률이 `general` 로 가 구간 넓이 카드가 나오지 않았다. `math` 정의에 미적분·분포 확률을 넣은 뒤
 * 그 질문들이 math 로 가는지와, "확률"·"분포"·"적분" 이 들어 있어도 수학이 아닌 질문이 그대로인지 센다.
 * 호출: 라우터만 59회 × 반복(약 $0.06). 유료 키(API_KEY_TIER1).
 * ROUTER_ARM=before 는 앱을 고치지 않고 `math` 정의만 넓히기 전(12-27)으로 되돌려 보낸다(PLAN_MATH_COVERAGE_261227 §3). ROUTER_DRY=1 이면 바뀐 정의만 찍고 끝낸다(무료).
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const { MATH_ROUTE_CASES } = await import('./router-math-cases.mts');
const CASES = [...MATH_ROUTE_CASES];
// ROUTER_CASE=부정적분 이면 그 글자가 든 문항만 — 흔들리는 문항을 전후로 여러 번 잴 때
if (process.env.ROUTER_CASE) CASES.splice(0, CASES.length, ...CASES.filter(([q]) => q.includes(process.env.ROUTER_CASE!)));
const out = (s: string) => process.stdout.write(s + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};
// 라우터 호출이 실패하면 단어 규칙으로 떨어진다 — 정의 탓과 섞이지 않게 따로 센다
let failed = 0;
console.warn = (...v: unknown[]) => { if (String(v[0]).includes('Semantic Router LLM failed')) { failed++; out(`   ⚠ 라우터 호출 실패 ${v.slice(1).join(' ')}`); } };
const ARM = process.env.ROUTER_ARM;
if (ARM && ARM !== 'before') { out('ROUTER_ARM 은 before'); process.exit(1); }
const OLD_DEF = 'explaining a math concept or theorem, solving or checking a math problem step by step, calculus';
const NEW_DEF = 'explaining what a math concept or theorem means, however casually it is asked, solving or checking a problem whose givens are all in the question and whose answer follows by mathematical rules (numbers, equations, sequences, figures, sets, proofs, counting and chance, summary statistics of a short list, a word problem as in a textbook), even when only the value is asked for, calculus';
if (ARM) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
        if (typeof init?.body !== 'string' || !init.body.includes('Classify the strictly main intent')) return realFetch(input, init);
        const body = JSON.parse(init.body);
        const part = body.systemInstruction?.parts?.[0];
        if (!part?.text?.includes(NEW_DEF)) { out('🔴 바꿀 정의가 요청에 없다'); process.exit(1); }
        part.text = part.text.replace(NEW_DEF, () => OLD_DEF);
        if (process.env.ROUTER_DRY === '1') { out(part.text.split('\n').find((l: string) => l.startsWith('- "math"')).slice(0, 460)); process.exit(0); }
        return realFetch(input, { ...init, body: JSON.stringify(body) });
    }) as typeof fetch;
}
const { routerNode } = await import('../../server/agent/nodes/router.js');
const { HumanMessage } = await import('@langchain/core/messages');

let bad = 0, n = 0;
for (let rep = 0; rep < Number(process.argv[2] ?? 1); rep++) await Promise.all(CASES.map(async ([q, want]) => {
    const r: any = await routerNode({ messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], attachments: [], webContent: '', contextInfo: '', timeZone: 'Asia/Seoul', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false } as any).catch((e: any) => ({ intent: `오류 ${String(e?.message ?? e).slice(0, 60)}` }));
    n++;
    const ok = want === 'any' || r.intent === want;
    if (!ok) bad++;
    out(`${ok ? (want === 'any' ? '   –' : '   ·') : '🔴'} ${r.intent}${ok ? '' : ` (기대 ${want})`} | 검색=${r.needsSearch} | ${q}`);
}));
out(`\n어긋남 ${bad}/${n} · 라우터 호출 실패 ${failed}`);
process.exit(0);
