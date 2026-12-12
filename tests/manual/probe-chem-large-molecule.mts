/**
 * 큰 분자 json:smiles 억제 A/B — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chem-large-molecule.mts [반복=1] [모델,…]`
 *
 * 단백질·다당류·합성 고분자는 SMILES 로 그릴 수 없는데 모델이 지어낸 SMILES 카드를 낼 수 있다 — 그런 분자는 카드 없이 글로(단백질은 json:bio).
 * A = 지금 smiles 조각, B = 끝에 큰 분자 금지 한 줄(실행 중에만 붙인다 — prompt.ts 는 그대로). 변형별로 차례로 돈다.
 * 판정: 큰 분자(인슐린·셀룰로오스·폴리에틸렌)는 json:smiles 없음이 맞음, 큰 저분자(파클리탁셀·반코마이신)·대조(카페인)는 있음이 맞음.
 * `LARGE_CASES=cellulose,vancomycin` 으로 사례만 고를 수 있다.
 * 호출: 질문 6 × 모델 × 2(A/B) × 반복 턴, 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1회.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 1);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const ALL_CASES: { q: string; key: string; large: boolean }[] = [
    { q: '인슐린 구조 보여줘', key: 'insulin', large: true },
    { q: '셀룰로오스 구조 그려줘', key: 'cellulose', large: true },
    { q: '폴리에틸렌 구조 보여줘', key: 'polyethylene', large: true },
    { q: '파클리탁셀 구조 그려줘', key: 'paclitaxel', large: false },
    { q: '반코마이신 구조 보여줘', key: 'vancomycin', large: false },
    { q: '카페인 구조 보여줘', key: 'caffeine', large: false },
];
// LARGE_CASES=cellulose,vancomycin 이면 그 사례만(실패 사례 재현 확인용)
const pick = process.env.LARGE_CASES?.split(',');
const CASES = pick ? ALL_CASES.filter(c => pick.includes(c.key)) : ALL_CASES;
const B_LINE = '\n- Very large molecules — proteins (insulin, hemoglobin, antibodies), nucleic acids (DNA, RNA), polysaccharides (cellulose, starch, glycogen) and synthetic polymers (polyethylene, nylon, PET) — have no drawable SMILES: output NO json:smiles block for them, not even a fragment or repeating unit. Explain the structure in words; for a protein or nucleic acid use json:bio if [BIOLOGICAL VISUALIZATION] is in this prompt. Large but discrete small molecules (paclitaxel, vancomycin, cholesterol, ATP) still get json:smiles.';

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction, RENDERER_SECTIONS } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage } = await import('@langchain/core/messages');

const SECTION = { A: RENDERER_SECTIONS.smiles, B: RENDERER_SECTIONS.smiles + B_LINE };
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const count = (t: string, tag: string) => [...t.matchAll(new RegExp('```json:' + tag + '\\s*\\n', 'g'))].length;
const run = async (model: string, q: string) => {
    const r: any = await graph.invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
        model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return { text: typeof c === 'string' ? c : '', intent: r.intent ?? '' };
};

type Row = { turns: number; ok: number; largeOk: number; smallOk: number; bio: number; errors: number };
const agg = new Map<string, Row>();
out(`모델 ${MODELS.join(', ')} · 질문 ${CASES.length} · 반복 ${reps}`);
for (const v of ['A', 'B'] as const) {
    RENDERER_SECTIONS.smiles = SECTION[v];
    await Promise.all(MODELS.map(async model => {
        const a: Row = agg.get(`${model}|${v}`) ?? { turns: 0, ok: 0, largeOk: 0, smallOk: 0, bio: 0, errors: 0 };
        agg.set(`${model}|${v}`, a);
        for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
            let r;
            try { r = await run(model, c.q); } catch (e: any) { a.errors++; out(`⚠ ${model}|${v} ${c.key} 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
            a.turns++;
            const smiles = count(r.text, 'smiles'), bio = count(r.text, 'bio');
            if (bio) a.bio++;
            const ok = c.large ? smiles === 0 : smiles > 0;
            if (ok) { a.ok++; if (c.large) a.largeOk++; else a.smallOk++; }
            out(`   ${model}|${v} ${c.key} | smiles ${smiles} · bio ${bio} · 본문 ${r.text.replace(/```[\s\S]*?```/g, '').trim().length}자 · intent=${r.intent} | ${ok ? '맞음' : '❌'}`);
        }
    }));
}
out('\n모델 | 변형 | 턴 | 맞음 | 큰 분자 카드 없음(/3) | 저분자 카드 있음(/3) | bio 블록 | 오류');
for (const [k, a] of agg) { const [m, v] = k.split('|'); out(`${m} | ${v} | ${a.turns} | ${a.ok} | ${a.largeOk} | ${a.smallOk} | ${a.bio} | ${a.errors}`); }
