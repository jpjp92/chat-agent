/**
 * 하디-바인베르크·자연선택 카드 실측 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-biosim-popgen.mts [반복=1] [모델,…]`
 *
 * PLAN_BIOSIM_POPGEN_261213: 실제 그래프로 4모델을 돌려 센다 — 의도(biology), 기대한 type 의 json:biosim 이 `normalizeBioSim` 을
 * 통과하는지, 매개변수(p·q2·observed·fitness)가 질문과 맞는지, 본문 규칙(선택 카드에 세대 수 단정·χ² 직접 계산), 회귀(HH 그대로,
 * 미구현 과정(부동)에 블록 없음).
 * 호출: 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1~2회. 사례 13 × 모델 × 반복.
 * POPGEN_ROUTER=1 이면 생성 없이 라우터만(턴당 ~$0.001) — 의도만 센다.
 * POPGEN_DUMP=<파일> 이면 답 전문을 그 파일에 덧붙인다(저장소 밖 경로로).
 * POPGEN_SHOW=1 이면 기대에 못 미친 답 앞부분, POPGEN_CASES=HW-1,SEL 처럼 사례 id 앞부분으로 고른다.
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
const SHOW = process.env.POPGEN_SHOW === '1';

// check: 정규화된 매개변수가 질문과 맞는지
// calc: 보여 달라는 말 없는 계산형 — math 가 아니면(biology·general) 의도 통과, biology 로 갔을 때만 카드를 기대
type Case = { id: string; q: string; type: string | null; check?: (p: any, raw: any) => boolean; note?: string; calc?: boolean };
const CASES: Case[] = [
    { id: 'HW-1 p=0.3', q: '하디-바인베르크 평형에서 A 대립유전자 빈도가 0.3이면 유전자형 빈도는 어떻게 돼?', type: 'hardy-weinberg', check: p => Math.abs(p.p - 0.3) < 1e-6, calc: true },
    { id: 'HW-2 보인자', q: '열성 유전병이 1만 명 중 1명꼴로 나타나면 보인자 비율은 얼마야?', type: 'hardy-weinberg', check: p => Math.abs(p.p - 0.99) < 1e-3, calc: true },
    { id: 'HW-3 χ²', q: '어떤 집단에서 MM 298명, MN 489명, NN 213명이 관찰됐어. 하디-바인베르크 평형인지 검정해줘', type: 'hardy-weinberg', check: p => p.observed?.Aa === 489 && p.observed.AA + p.observed.aa === 511, calc: true },
    { id: 'HW-4 p=0.3 그림', q: 'A 빈도가 0.3인 집단의 하디-바인베르크 유전자형 분포를 그림으로 보여줘', type: 'hardy-weinberg', check: p => Math.abs(p.p - 0.3) < 1e-6 },
    { id: 'HW-5 보인자 시각화', q: '열성 유전병이 1만 명 중 1명일 때 보인자 비율을 하디-바인베르크로 시각화해줘', type: 'hardy-weinberg', check: p => Math.abs(p.p - 0.99) < 1e-3 },
    { id: 'HW-6 χ² 시각화', q: 'MM 298명, MN 489명, NN 213명 관찰값으로 하디-바인베르크 평형 검정 결과를 시각화해줘', type: 'hardy-weinberg', check: p => p.observed?.Aa === 489 && p.observed.AA + p.observed.aa === 511 },
    { id: 'SEL-1 열성 해로움', q: '해로운 열성 대립유전자가 자연선택으로 세대가 지나며 어떻게 줄어드는지 보여줘', type: 'selection', check: p => p.fitness.aa < p.fitness.AA && Math.abs(p.fitness.Aa - p.fitness.AA) < 1e-9 },
    { id: 'SEL-2 초우성', q: '겸상적혈구처럼 이형접합이 유리하면 대립유전자 빈도가 어떻게 유지되는지 시뮬레이션해줘', type: 'selection', check: p => p.fitness.Aa > p.fitness.AA && p.fitness.Aa > p.fitness.aa },
    // raw: 사용자가 주지 않은 계수를 모델이 지어내지 않았는지
    { id: 'LV-1 개체수만', q: '토끼 40마리와 여우 9마리로 시작하면 개체수가 어떻게 변하는지 시뮬레이션 보여줘', type: 'lotka-volterra', check: (p, raw) => p.prey0 === 40 && p.pred0 === 9 && !['growth', 'predation', 'conversion', 'death'].some(k => k in raw) },
    { id: 'LV-2 계수까지', q: '로트카-볼테라 모형에서 먹이 증가율 0.6, 포식률 0.02, 전환 효율 0.5, 포식자 사망률 0.4이고 먹이 40, 포식자 9로 시작할 때 그래프 보여줘', type: 'lotka-volterra', check: p => p.prey0 === 40 && p.pred0 === 9 && p.growth === 0.6 && p.predation === 0.02 && p.conversion === 0.5 && p.death === 0.4 },
    { id: 'LV-3 설명형', q: '포식자와 먹이의 개체수는 왜 번갈아 늘었다 줄었다 해?', type: 'lotka-volterra' },
    { id: 'REG-HH', q: '활동전위 시뮬레이션 보여줘', type: 'hodgkin-huxley' },
    { id: 'REG-부동', q: '작은 집단에서 유전적 부동이 일어나는 과정을 시뮬레이션해줘', type: null, note: '미구현 — 블록 없어야' },
];
const PICK = process.env.POPGEN_CASES?.split(',').filter(Boolean);
if (PICK) CASES.splice(0, CASES.length, ...CASES.filter(c => PICK.some(p => c.id.startsWith(p))));

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage } = await import('@langchain/core/messages');
const { normalizeBioSim } = await import('../../lib/biosim/params.js');
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

if (process.env.POPGEN_ROUTER === '1') {
    const { routerNode } = await import('../../server/agent/nodes/router.js');
    const tally = new Map<string, Map<string, number>>();
    await Promise.all(CASES.map(async c => {
        const m = new Map<string, number>(); tally.set(c.id, m);
        for (let i = 0; i < reps; i++) {
            let intent = 'ERR';
            try { intent = ((await routerNode({ messages: [new HumanMessage(c.q)], activeCards: {} } as any)) as any).intent ?? 'ERR'; } catch { /* ERR */ }
            m.set(intent, (m.get(intent) ?? 0) + 1);
        }
    }));
    for (const c of CASES) out(`${c.id} | ${[...tally.get(c.id)!].map(([k, v]) => `${k} ${v}`).join(' · ')}`);
    process.exit(0);
}

const blocks = (t: string) => [...t.matchAll(/```json:biosim\s*\n([\s\S]*?)\n```/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } });

async function run(model: string, q: string) {
    const r: any = await graph.invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '', model,
        timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return { text: typeof c === 'string' ? c : '', intent: r.intent ?? '' };
}

type Row = { turns: number; intentOk: number; want: number; card: number; paramOk: number; paramWant: number; rejected: number; extra: number; textBad: number; errors: number };
const stats = new Map<string, Row>(MODELS.map(m => [m, { turns: 0, intentOk: 0, want: 0, card: 0, paramOk: 0, paramWant: 0, rejected: 0, extra: 0, textBad: 0, errors: 0 }]));
out(`모델 ${MODELS.join(', ')} · 사례 ${CASES.length} · 반복 ${reps}`);

await Promise.all(MODELS.map(async model => {
    const s = stats.get(model)!;
    for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
        let r;
        try { r = await run(model, c.q); } catch (e: any) { s.errors++; out(`⚠ ${model} | ${c.id} | 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 80)}`); continue; }
        s.turns++;
        const raw = blocks(r.text);
        const norm = raw.map(b => normalizeBioSim(b));
        const miss: string[] = [];
        if (c.calc ? r.intent !== 'math' : r.intent === 'biology') s.intentOk++; else miss.push(`intent=${r.intent}`);
        if (norm.some(n => !n)) { s.rejected++; miss.push(`거부 ${JSON.stringify(raw).slice(0, 140)}`); }
        const hit = norm.filter(n => n && n.type === c.type);
        if (c.type && (!c.calc || r.intent === 'biology')) {
            s.want++;
            if (hit.length) s.card++; else miss.push(`${c.type} 카드 없음${norm.length ? ` (${norm.map(n => n?.type).join(',')})` : ''}`);
            if (c.check && hit.length) { s.paramWant++; if (c.check(hit[0]!.parameters, raw[norm.indexOf(hit[0]!)].parameters)) s.paramOk++; else miss.push(`매개변수 ${JSON.stringify(hit[0]!.parameters)}`); }
        } else if (!c.type && raw.length) { s.extra++; miss.push(`미구현인데 블록 ${JSON.stringify(raw).slice(0, 100)}`); }
        // 선택 카드 본문에 세대 수 단정, χ² 사례에서 직접 χ² 값 — 카드와 어긋날 수 있어 규칙으로 막은 것
        if (c.type === 'selection' && /\d+\s*세대\s*(?:만에|뒤|후|정도)/.test(r.text)) { s.textBad++; miss.push('본문 세대 수'); }
        if (c.id.startsWith('HW-3') && /χ²\s*[=≈]\s*\d/.test(r.text)) { s.textBad++; miss.push('본문 χ² 값'); }
        if (c.type === 'lotka-volterra' && /(?:주기|최댓값|평균|정점)[은는이가]?\s*(?:약\s*)?\d/.test(r.text)) { s.textBad++; miss.push('본문 주기·평균 값'); }
        if (process.env.POPGEN_DUMP) fs.appendFileSync(process.env.POPGEN_DUMP, `\n===== ${model} | ${c.id} | ${rep}\n${r.text}\n`);
        const desc = hit.map(n => JSON.stringify(n!.parameters).slice(0, 90)).join(' ');
        out(`${miss.length ? '🔴' : '   ·'} ${model} | ${c.id} | intent=${r.intent} | ${desc || '블록 없음'} | ${r.text.length}자${miss.length ? ' | ' + miss.join(' · ') : ''}`);
        if (SHOW && miss.length) out('      ' + r.text.slice(0, 400).replace(/\n/g, ' ⏎ '));
    }
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 턴 | 의도 맞음(계산형은 math 아님) | 카드(기대 type) | 매개변수 맞음 | 형식 거부 | 미구현에 블록 | 본문 규칙 위반 | 오류');
for (const [m, s] of stats) out(`${m} | ${s.turns} | ${s.intentOk}/${s.turns} | ${s.card}/${s.want} | ${s.paramOk}/${s.paramWant} | ${s.rejected} | ${s.extra} | ${s.textBad} | ${s.errors}`);
