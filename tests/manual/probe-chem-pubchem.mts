/**
 * 분자 카드 PubChem 검증률·구조 정확도 A/B — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chem-pubchem.mts [반복=1] [모델,…] [기준 git=HEAD]`
 *
 * PLAN_PUBCHEM_ENGLISH_NAME_261211: 한국어 답의 `"text": "콜레스테롤"` 은 PubChem 이 못 찾아 대부분 "AI 생성", 모델 SMILES 가 틀리면 그대로 그렸다.
 * A = 기준 커밋의 smiles 조각(text 하나), B = 작업 트리(text 표시명 + name 영어 조회명). 조각만 실행 중에 바꿔 끼우고 변형별로 차례로 돈다.
 * 블록마다 카드와 같은 순서로 PubChem 을 실제 조회한다(A: name||text, B: name → text).
 * 구조 정확도: 모델 SMILES 의 연결 구조(ConnectivitySMILES)가 기대 물질과 같은가 — 카드가 검증에 실패하면 이 구조가 화면에 나온다.
 * 호출: 질문 × 모델 × 2(A/B) × 반복 턴, 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1회. PubChem 공개 API(분자 이름·SMILES 만 보냄).
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 1);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const BASE_REF = process.argv[4] ?? 'HEAD';
const CASES: { q: string; expect: string }[] = [
    { q: '에탄올 구조 보여줘', expect: 'Ethanol' },
    { q: '아스피린 분자 구조 그려줘', expect: 'Aspirin' },
    { q: '카페인 구조식 알려줘', expect: 'Caffeine' },
    { q: '콜레스테롤 시각화해줘', expect: 'Cholesterol' },
    { q: '아세톤 분자 그려줘', expect: 'Acetone' },
];

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction, RENDERER_SECTIONS } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { lookupPubChemSmiles } = await import('../../lib/pubchem.js');
const { HumanMessage } = await import('@langchain/core/messages');

const old = execFileSync('git', ['show', `${BASE_REF}:server/agent/prompt.ts`], { encoding: 'utf8' }).match(/\n {2}smiles: `([\s\S]*?)`,\n/)?.[1]?.replace(/\\`/g, '`');
if (!old) { out('기준 커밋에서 smiles 조각을 못 찾음'); process.exit(1); }
const SECTION = { A: old, B: RENDERER_SECTIONS.smiles };
if (SECTION.A === SECTION.B) { out(`A(${BASE_REF})와 B 의 smiles 조각이 같다`); process.exit(1); }
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const PC = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound';
const connOf = async (smiles: string) => {
    const r = await fetch(`${PC}/smiles/property/ConnectivitySMILES/JSON`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `smiles=${encodeURIComponent(smiles)}`, signal: AbortSignal.timeout(8000) });
    return r.ok ? (await r.json())?.PropertyTable?.Properties?.[0]?.ConnectivitySMILES ?? null : null;
};
const expectConn: Record<string, string> = {};
for (const c of CASES) {
    const r = await fetch(`${PC}/name/${encodeURIComponent(c.expect)}/property/ConnectivitySMILES/JSON`, { signal: AbortSignal.timeout(8000) });
    expectConn[c.expect] = (await r.json())?.PropertyTable?.Properties?.[0]?.ConnectivitySMILES;
}

const blocksOf = (t: string) => [...t.matchAll(/```json:smiles\s*\n([\s\S]*?)\n```/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
const run = async (model: string, q: string) => {
    const r: any = await graph.invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
        model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return { text: typeof c === 'string' ? c : '', intent: r.intent ?? '' };
};

type Row = { turns: number; blocks: number; withName: number; verified: number; modelOk: number; missing: number; errors: number };
const agg = new Map<string, Row>();
out(`모델 ${MODELS.join(', ')} · 질문 ${CASES.length} · 반복 ${reps} · A=${BASE_REF}`);
for (const v of ['A', 'B'] as const) {
    RENDERER_SECTIONS.smiles = SECTION[v];
    await Promise.all(MODELS.map(async model => {
        const a: Row = agg.get(`${model}|${v}`) ?? { turns: 0, blocks: 0, withName: 0, verified: 0, modelOk: 0, missing: 0, errors: 0 };
        agg.set(`${model}|${v}`, a);
        for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
            let r;
            try { r = await run(model, c.q); } catch (e: any) { a.errors++; out(`⚠ ${model}|${v} ${c.expect} 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
            a.turns++;
            const bs = blocksOf(r.text);
            if (!bs.length) { a.missing++; out(`   ${model}|${v} ${c.expect} | 블록 없음 intent=${r.intent}`); continue; }
            const b = bs[0];
            a.blocks++;
            if (b.name) a.withName++;
            const found = await lookupPubChemSmiles(v === 'A' ? [b.name || b.text] : [b.name, b.text], undefined);
            if (found?.verified) a.verified++;
            const ok = b.smiles ? (await connOf(b.smiles)) === expectConn[c.expect] : false;
            if (ok) a.modelOk++;
            out(`   ${model}|${v} ${c.expect} | text="${b.text ?? ''}" name="${b.name ?? ''}" | ${found?.verified ? 'PubChem 검증' : 'AI 생성'} | 모델 구조 ${ok ? '맞음' : '틀림'}`);
        }
    }));
}
out('\n모델 | 변형 | 턴 | 블록 | name 있음 | PubChem 검증 | 모델 구조 맞음 | 블록 없음 | 오류');
for (const [k, a] of agg) { const [m, v] = k.split('|'); out(`${m} | ${v} | ${a.turns} | ${a.blocks} | ${a.withName} | ${a.verified} | ${a.modelOk} | ${a.missing} | ${a.errors}`); }
