/**
 * 수학 의도·json:mathplot 실측 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-mathplot.mts [반복=1] [모델,…]`
 *
 * PLAN_MATHPLOT_261213: luna 가 "x^2-4x+3=0 풀어줘"에 풀이·검산 없이 한 줄로 답했다(MP-14). 모델 차이인지 지시 문제인지 가르려고
 * 실제 그래프로 센다 — 의도(math 비율)·카드(json:mathplot 이 normalizeMathPlot 을 통과하고 식 오류 0)·풀이 단계·검산·
 * 후속 턴의 슬라이더 언급, 회귀(더치페이는 math 카드 없이, 실제 통계는 json:chart).
 * 호출: 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1~2회. 사례 8(턴 10) × 모델 × 반복.
 * MATH_SHOW=1 이면 기대에 못 미친 턴의 답 앞부분을 찍는다. MATH_CASES=MP-02,MT-01 처럼 사례 id 앞부분으로 고른다.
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
const SHOW = process.env.MATH_SHOW === '1';

// expect: 마지막 턴에서 기대하는 것. card = mathplot 카드, steps = 풀이 단계·검산, slider = 슬라이더 언급, chart = json:chart
type Expect = { intent: string; card?: boolean; steps?: boolean; slider?: boolean; chart?: boolean; noCard?: boolean };
const CASES: { id: string; turns: string[]; expect: Expect }[] = [
    { id: 'MP-01 절댓값', turns: ['y=|x-2|+1 그래프 그려줘'], expect: { intent: 'math', card: true } },
    { id: 'MP-02 이차방정식', turns: ['x^2 - 4x + 3 = 0 풀어줘'], expect: { intent: 'math', steps: true } },
    { id: 'MP-03 삼각 비교', turns: ['sin x 와 cos x 그래프를 비교해서 보여줘'], expect: { intent: 'math', card: true } },
    { id: 'MP-04 매개변수', turns: ['y=a(x-h)^2+k 에서 a, h, k 가 바뀌면 그래프가 어떻게 변해?'], expect: { intent: 'math', card: true, slider: true } },
    { id: 'MP-05 유리함수', turns: ['y=1/(x-1)+2 의 점근선을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true } },
    { id: 'MT-01 후속', turns: ['y = a x^2 그래프에서 a 의 역할을 설명해줘', '그럼 a 가 음수면 어떻게 돼?'], expect: { intent: 'math', slider: true } },
    { id: 'REG-1 더치페이', turns: ['4명이서 87000원 더치페이하면 한 명당 얼마야?'], expect: { intent: 'general', noCard: true } },
    { id: 'REG-2 출생아', turns: ['최근 10년 한국 출생아 수 추이를 그래프로 보여줘'], expect: { intent: 'data_viz', chart: true, noCard: true } },
];

const PICK = process.env.MATH_CASES?.split(',').filter(Boolean);
if (PICK) CASES.splice(0, CASES.length, ...CASES.filter(c => PICK.some(p => c.id.startsWith(p))));

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage, AIMessage } = await import('@langchain/core/messages');
const { normalizeMathPlot } = await import('../../lib/mathplot/params.js');
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const blocks = (t: string, kind: string) => [...t.matchAll(new RegExp('```json:' + kind + '\\s*\\n([\\s\\S]*?)\\n```', 'g'))].map(m => {
    try { return JSON.parse(m[1]); } catch { return null; }
});
// 풀이 단계: 수식 줄(블록·인라인 $$) 또는 번호 목록이 3개 이상. 검산: 대입해 확인하는 문장
const stepCount = (t: string) => (t.match(/^\s*(?:\d+[.)]|[-*]\s|\$\$|#{1,4}\s)/gm) ?? []).length;
const hasCheck = (t: string) => /검산|대입하(?:면|여|어)|확인(?:해|하)|check/i.test(t);
const hasSlider = (t: string) => /슬라이더|slider/i.test(t);

async function run(model: string, turns: string[]) {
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

type Row = { turns: number; intentOk: number; cardWant: number; cardOk: number; cardBad: number; stepsWant: number; stepsOk: number; checkOk: number; sliderWant: number; sliderOk: number; regBad: number; chars: number; errors: number };
const zero = (): Row => ({ turns: 0, intentOk: 0, cardWant: 0, cardOk: 0, cardBad: 0, stepsWant: 0, stepsOk: 0, checkOk: 0, sliderWant: 0, sliderOk: 0, regBad: 0, chars: 0, errors: 0 });
const stats = new Map<string, Row>(MODELS.map(m => [m, zero()]));
out(`모델 ${MODELS.join(', ')} · 사례 ${CASES.length} · 반복 ${reps}`);

await Promise.all(MODELS.map(async model => {
    const s = stats.get(model)!;
    for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
        let r;
        try { r = await run(model, c.turns); } catch (e: any) { s.errors++; out(`⚠ ${model} | ${c.id} | 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 80)}`); continue; }
        const e = c.expect;
        s.turns++; s.chars += r.text.length;
        const raw = blocks(r.text, 'mathplot');
        const norm = raw.map(b => normalizeMathPlot(b));
        const good = norm.filter(n => n && n.curves.length && n.curves.every(cv => !cv.error));
        const miss: string[] = [];
        if (r.intent === e.intent) s.intentOk++; else miss.push(`intent=${r.intent}`);
        if (raw.length > good.length) { s.cardBad++; miss.push(`카드 거부 ${JSON.stringify(raw).slice(0, 140)}`); }
        if (e.card) { s.cardWant++; if (good.length) s.cardOk++; else miss.push('카드 없음'); }
        if (e.steps) {
            s.stepsWant++;
            const n = stepCount(r.text);
            if (n >= 3) s.stepsOk++; else miss.push(`단계 ${n}`);
            if (hasCheck(r.text)) s.checkOk++; else miss.push('검산 없음');
        }
        if (e.slider) { s.sliderWant++; if (hasSlider(r.text)) s.sliderOk++; else miss.push('슬라이더 언급 없음'); }
        if (e.noCard && raw.length) { s.regBad++; miss.push('mathplot 카드가 나옴'); }
        if (e.chart && !blocks(r.text, 'chart').length) { s.regBad++; miss.push('json:chart 없음'); }
        const params = good.flatMap(n => n!.params.map(p => p.name)).join(',');
        out(`${miss.length ? '🔴' : '   ·'} ${model} | ${c.id} | intent=${r.intent} | 카드 ${good.length}${params ? `(${params})` : ''} | ${r.text.length}자${miss.length ? ' | ' + miss.join(' · ') : ''}`);
        if (SHOW && miss.length) out('      ' + r.text.slice(0, 400).replace(/\n/g, ' ⏎ '));
    }
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 턴 | 의도 맞음 | 카드(기대) | 카드 거부 | 풀이 단계 | 검산 | 슬라이더 | 회귀 실패 | 평균 길이 | 오류');
for (const [m, s] of stats) out(`${m} | ${s.turns} | ${s.intentOk}/${s.turns} | ${s.cardOk}/${s.cardWant} | ${s.cardBad} | ${s.stepsOk}/${s.stepsWant} | ${s.checkOk}/${s.stepsWant} | ${s.sliderOk}/${s.sliderWant} | ${s.regBad} | ${s.turns ? Math.round(s.chars / s.turns) : 0}자 | ${s.errors}`);
