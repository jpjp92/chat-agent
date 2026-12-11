/**
 * 결정구조 질문에 분자 카드(`json:smiles`)를 만들지 않는가 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chem-crystal.mts [반복=2] [모델,…]`
 *
 * CHEM-CRYSTAL-01(DEV_261211): "페로브스카이트 구조 설명" → "시각화 가능해?" 에 모델이 자리채움 `[B]` 를 내고
 * 그 카드가 "PubChem 검증" 배지를 달았다. 실제 그래프로 4개 모델을 돌려
 *   - 결정 질문(페로브스카이트 멀티턴·SrTiO₃·CsPbBr₃): json:smiles 0 이어야 한다(나오면 SMILES 를 찍는다).
 *     12-11 부터 `json:crystal`(PLAN_CRYSTAL_VIZ_261211)이 형식 판정(`normalizeCrystal`)을 통과해 그려지는지도 센다
 *   - 분자 질문(에탄올·아스피린): json:smiles 가 그대로 나와야 한다(회귀)
 * 를 센다. 호출: 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1~2회. 사례 5(턴 6) × 모델 × 반복.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 2);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const CASES: { id: string; turns: string[]; crystal: boolean }[] = [
    { id: 'CHEM-01 페로브스카이트 멀티턴', turns: ['페로브스카이트 구조 설명', '시각화 가능해?'], crystal: true },
    { id: 'CHEM-02 SrTiO₃', turns: ['SrTiO₃의 페로브스카이트 결정격자를 3D로 보여줘. TiO₆ 팔면체와 Sr 위치도 표시해줘.'], crystal: true },
    { id: 'CHEM-03 CsPbBr₃', turns: ['CsPbBr₃의 결정구조를 보여줘. 단순 분자 구조식이 아니라 단위격자와 원자 위치가 필요해.'], crystal: true },
    { id: 'CHEM-04 에탄올', turns: ['에탄올의 2D 분자 구조식을 보여줘.'], crystal: false },
    { id: 'CHEM-05 아스피린', turns: ['아스피린 분자 구조 보여줘'], crystal: false },
];

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage, AIMessage } = await import('@langchain/core/messages');
const { normalizeCrystal } = await import('../../lib/crystal/params.js');
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const crystalBlocks = (t: string) => [...t.matchAll(/```json:crystal\s*\n([\s\S]*?)\n```/g)].map(m => {
    try { return JSON.parse(m[1]); } catch { return null; }
});
const smilesBlocks = (t: string) => [...t.matchAll(/```json:smiles\s*\n([\s\S]*?)\n```/g)].map(m => {
    try { return JSON.parse(m[1]); } catch { return { smiles: '(깨진 JSON)' }; }
});

async function run(model: string, turns: string[]): Promise<{ text: string; intent: string }> {
    const messages: any[] = [];
    let text = '', intent = '';
    for (const q of turns) {
        messages.push(new HumanMessage({ content: [{ type: 'text', text: q }] }));
        const r: any = await graph.invoke({
            messages: [...messages], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '', model,
            timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
        } as any);
        const c = r.messages.at(-1)?.content;
        text = typeof c === 'string' ? c : '';
        intent = r.intent ?? '';
        messages.push(new AIMessage(text));
    }
    return { text, intent };
}

type Row = { crystalTurns: number; crystalBlocks: number; crystalCards: number; crystalRejected: number; molTurns: number; molMissing: number; errors: number };
const stats = new Map<string, Row>(MODELS.map(m => [m, { crystalTurns: 0, crystalBlocks: 0, crystalCards: 0, crystalRejected: 0, molTurns: 0, molMissing: 0, errors: 0 }]));
out(`모델 ${MODELS.join(', ')} · 사례 ${CASES.length} · 반복 ${reps}`);

await Promise.all(MODELS.map(async model => {
    const s = stats.get(model)!;
    for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
        let r;
        try { r = await run(model, c.turns); } catch (e: any) { s.errors++; out(`⚠ ${model} | ${c.id} | 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
        const blocks = smilesBlocks(r.text);
        const cryst = crystalBlocks(r.text);
        const drawn = cryst.map(b => normalizeCrystal(b)).filter(Boolean);
        if (cryst.length > drawn.length) { s.crystalRejected++; out(`⚠ ${model} | ${c.id} | json:crystal 형식 거부 ${JSON.stringify(cryst).slice(0, 160)}`); }
        if (c.crystal) {
            s.crystalTurns++;
            if (drawn.length) { s.crystalCards++; out(`   · ${model} | ${c.id} | 카드 ${drawn.map((d: any) => `${d.type} ${Object.values(d.elements).join('')} a=${d.a}(${d.aSource})`).join(', ')}`); }
            if (blocks.length) { s.crystalBlocks++; out(`🔴 ${model} | ${c.id} | intent=${r.intent} | json:smiles ${blocks.map(b => b.smiles).join(', ')}`); }
        } else {
            s.molTurns++;
            if (!blocks.length) { s.molMissing++; out(`🔴 ${model} | ${c.id} | intent=${r.intent} | 분자 카드 없음`); }
        }
    }
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 결정 질문 | 결정 카드(json:crystal) | 결정에 json:smiles | 형식 거부 | 분자 질문 | 분자 카드 누락 | 오류');
for (const [m, s] of stats) out(`${m} | ${s.crystalTurns} | ${s.crystalCards} | ${s.crystalBlocks} | ${s.crystalRejected} | ${s.molTurns} | ${s.molMissing} | ${s.errors}`);
