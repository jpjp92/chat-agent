/**
 * 수학 의도·json:mathplot 실측 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-mathplot.mts [반복=1] [모델,…]`
 *
 * PLAN_MATHPLOT_261213: luna 가 "x^2-4x+3=0 풀어줘"에 풀이·검산 없이 한 줄로 답했다(MP-14). 모델 차이인지 지시 문제인지 가르려고
 * 실제 그래프로 센다 — 의도(math 비율)·카드(json:mathplot 이 normalizeMathPlot 을 통과하고 식 오류 0)·풀이 단계·검산·
 * 후속 턴의 슬라이더 언급, 회귀(더치페이는 math 카드 없이, 실제 통계는 json:chart).
 * 호출: 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1~2회. 사례 8(턴 10) × 모델 × 반복.
 * AR- 사례는 구간 넓이(§9-7) — `area` 가 있고 구간이 맞는지, 넣지 말아야 할 때 없는지. MATH_DUMP=<파일> 이면 답 원문을 모은다(값 대조용, 저장소 밖에).
 * ORD- 사례는 답의 순서 — 첫머리와 정답을 함께 찍는다(PLAN_MATH_ANSWER_ORDER_261227 §6).
 * MATH_ARM=order|low|medium 은 앱을 고치지 않고 방법을 비교한다(§9 다음 제안) — order 는 수학 앞머리에 답의 순서 문구, low·medium 은 추론만 바꾼다.
 *   app 은 요청을 바꾸지 않고 앱 그대로(라우터 포함) 시간만 잰다. 나머지는 의도를 math 로 고정하고(라우터 호출 0) OpenAI 요청마다 첫 글자·전체 시간과 토큰을 찍는다. MATH_DRY=1 이면 첫 요청의 설정만 찍고 끝낸다(무료).
 * MATH_SHOW=1 이면 기대에 못 미친 턴의 답 앞부분을 찍는다. MATH_CASES=MP-02,MT-01 처럼 사례 id 앞부분으로 고른다.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
import { ACCURACY_CASES, FRACTION_CASES } from './math-accuracy-cases.mts';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 1);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const SHOW = process.env.MATH_SHOW === '1';

// expect: 마지막 턴에서 기대하는 것. card = mathplot 카드, steps = 풀이 단계·검산, slider = 슬라이더 언급, chart = json:chart
type Expect = { intent: string; card?: boolean; steps?: boolean; slider?: boolean; chart?: boolean; noCard?: boolean; area?: [number, number]; noArea?: boolean };
const CASES: { id: string; turns: string[]; expect: Expect; answer?: string }[] = [
    { id: 'MP-01 절댓값', turns: ['y=|x-2|+1 그래프 그려줘'], expect: { intent: 'math', card: true } },
    { id: 'MP-02 이차방정식', turns: ['x^2 - 4x + 3 = 0 풀어줘'], expect: { intent: 'math', steps: true } },
    { id: 'MP-03 삼각 비교', turns: ['sin x 와 cos x 그래프를 비교해서 보여줘'], expect: { intent: 'math', card: true } },
    { id: 'MP-04 매개변수', turns: ['y=a(x-h)^2+k 에서 a, h, k 가 바뀌면 그래프가 어떻게 변해?'], expect: { intent: 'math', card: true, slider: true } },
    { id: 'MP-05 유리함수', turns: ['y=1/(x-1)+2 의 점근선을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true } },
    { id: 'MT-01 후속', turns: ['y = a x^2 그래프에서 a 의 역할을 설명해줘', '그럼 a 가 음수면 어떻게 돼?'], expect: { intent: 'math', slider: true } },
    { id: 'AR-1 정적분', turns: ['∫₀² (x² − 1) dx 구해줘'], expect: { intent: 'math', card: true, area: [0, 2] } },
    { id: 'AR-2 부호 바뀜', turns: ['y = sin x 를 0부터 2π까지 적분하면 얼마야? x축과 이루는 넓이랑 같아?'], expect: { intent: 'math', card: true, area: [0, 2 * Math.PI] } },
    { id: 'AR-3 꼬리 확률', turns: ['IQ가 평균 100, 표준편차 15인 정규분포를 따를 때 130 이상일 확률은?'], expect: { intent: 'math', card: true, area: [130, Infinity] } },
    { id: 'AR-4 1시그마', turns: ['표준정규분포에서 평균으로부터 표준편차 1 이내에 있을 확률을 설명해줘'], expect: { intent: 'math', card: true, area: [-1, 1] } },
    { id: 'AR-5 발산', turns: ['1/x 를 -1부터 1까지 적분하면?'], expect: { intent: 'math', card: true, area: [-1, 1] } },
    { id: 'AR-6 미분', turns: ['x³ − 3x² + 2 를 미분하고 극값을 구해줘'], expect: { intent: 'math', noArea: true } },
    { id: 'AR-7 비교', turns: ['sin x 와 cos x 그래프를 비교해서 보여줘'], expect: { intent: 'math', card: true, noArea: true } },
    { id: 'AR-8 점수 차트', turns: ['우리 반 수학 점수가 60점대 4명, 70점대 9명, 80점대 11명, 90점대 6명이야. 그래프로 보여줘'], expect: { intent: 'data_viz', chart: true, noCard: true, noArea: true } },
    // 지시문을 고칠 때 보지 않은 표현 — 앞의 다섯 문항에만 맞춘 것인지 가른다
    { id: 'AR-9 로그 적분', turns: ['ln x 를 1부터 e까지 적분한 값 계산해줘'], expect: { intent: 'math', card: true, area: [1, Math.E] } },
    { id: 'AR-10 구간 확률', turns: ['키가 평균 170, 표준편차 6인 정규분포일 때 164에서 176 사이일 확률은 얼마야?'], expect: { intent: 'math', card: true, area: [164, 176] } },
    { id: 'AR-11 부정적분', turns: ['x·e^x 의 부정적분을 구해줘'], expect: { intent: 'math', noArea: true } },
    { id: 'AR-12 이산 확률', turns: ['동전을 10번 던져 앞면이 정확히 6번 나올 확률은?'], expect: { intent: 'math', noCard: true, noArea: true } },
    { id: 'AR-13 주사위', turns: ['주사위 두 개를 던져 눈의 합이 7이 될 확률은?'], expect: { intent: 'math', noCard: true } },
    { id: 'AR-14 반복 시행', turns: ['당첨 확률이 0.1인 뽑기를 20번 하면 한 번 이상 당첨될 확률은 얼마야?'], expect: { intent: 'math', noArea: true } },
    { id: 'AR-15 표준편차', turns: ['2, 4, 6, 8 의 평균과 표준편차를 구해줘'], expect: { intent: 'math', noArea: true } },
    { id: 'AR-16 2시그마 설명', turns: ['정규분포에서 평균 ± 2 표준편차 안에 들어갈 확률이 왜 약 95%인지 설명해줘'], expect: { intent: 'math', card: true, area: [-2, 2] } },
    { id: 'AR-17 합격', turns: ['5지선다 10문제를 모두 찍었을 때 3개 이하로 맞힐 확률을 구해줘'], expect: { intent: 'math', noCard: true, noArea: true } },
    // 특징점(§10-6) — 카드가 계산한 점을 함께 찍는다. 본문의 꼭짓점·교점·점근선과 눈으로 대조한다
    { id: 'KP-1 이차함수', turns: ['y = x² − 4x + 1 의 꼭짓점과 x절편을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true, noArea: true } },
    { id: 'KP-2 교점', turns: ['y = x² 과 y = x + 3 의 교점을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true, noArea: true } },
    { id: 'KP-3 점근선', turns: ['y = (2x + 1)/(x − 1) 의 점근선과 절편을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true, noArea: true } },
    // 답의 순서(PLAN_MATH_ANSWER_ORDER §6) — 계산해야만 나오는 값. 첫 문단과 정답을 나란히 찍어 첫 줄의 값이 맞는지 눈으로 대조한다
    { id: 'ORD-1 교점', turns: ['y = x² 과 y = x + 3 의 교점을 구하고 그래프로 보여줘'], expect: { intent: 'math', card: true }, answer: 'x=(1±√13)/2 → (2.303, 5.303)·(−1.303, 1.697)' },
    { id: 'ORD-2 이차방정식', turns: ['3x² − 5x − 1 = 0 풀어줘'], expect: { intent: 'math' }, answer: '(5±√37)/6 → 1.847·−0.180' },
    { id: 'ORD-3 극값', turns: ['f(x) = x³ − 3x² − 3x + 2 의 극댓값과 극솟값을 구해줘'], expect: { intent: 'math' }, answer: '극대 −3+4√2=2.657(x=1−√2) · 극소 −3−4√2=−8.657(x=1+√2)' },
    { id: 'ORD-4 로그방정식', turns: ['log₂(x + 1) + log₂(x − 2) = 3 을 풀어줘'], expect: { intent: 'math' }, answer: '(1+√41)/2=3.702 하나' },
    { id: 'ORD-5 연립방정식', turns: ['3x + 4y = 5, 5x − 2y = 3 연립방정식 풀어줘'], expect: { intent: 'math' }, answer: 'x=11/13 · y=8/13' },
    { id: 'ORD-6 등비수열', turns: ['첫째항이 3이고 공비가 2/3인 등비수열의 첫째항부터 제8항까지의 합을 구해줘'], expect: { intent: 'math' }, answer: '6305/729=8.649' },
    { id: 'ORD-7 반복 시행', turns: ['주사위를 6번 던질 때 1의 눈이 정확히 2번 나올 확률은?'], expect: { intent: 'math' }, answer: '3125/15552=0.2009' },
    { id: 'ORD-8 두 점 거리', turns: ['두 점 (−3, 7), (5, −4) 사이의 거리를 구해줘'], expect: { intent: 'math' }, answer: '√185=13.601' },
    // 추론 low 적용 뒤 회귀(PLAN_MATH_ANSWER_ORDER §6) — 첫 문장이 여전히 답인지, 정적분은 카드가 맨 앞인지
    { id: 'RO-1 개념', turns: ['미분이 뭐야? 쉽게 설명해줘'], expect: { intent: 'math', noArea: true }, answer: '첫 문장이 뜻' },
    { id: 'RO-2 계수', turns: ['y=a(x-h)^2+k 에서 a, h, k 가 바뀌면 그래프가 어떻게 변해?'], expect: { intent: 'math', card: true, slider: true }, answer: '첫 문장이 변화, 슬라이더 카드' },
    { id: 'RO-3 정적분', turns: ['∫₀² (x² − 1) dx 구해줘'], expect: { intent: 'math', card: true, area: [0, 2] }, answer: '카드가 맨 앞 · 2/3' },
    { id: 'RO-4 풀이 확인', turns: ['x² − 6x + 8 = 0 을 (x − 2)(x + 4) = 0 으로 풀어서 x = 2, −4 라고 했는데 맞아?'], expect: { intent: 'math' }, answer: '첫 문장이 아니오 · x=2, 4' },
    // 영역별 정답률 24문항(PLAN_MATH_COVERAGE §4) — 값 대조는 눈으로
    ...[...ACCURACY_CASES, ...FRACTION_CASES].map(c => ({ id: c.id, turns: [c.q], expect: { intent: 'math' }, answer: c.answer })),
    { id: 'REG-1 더치페이', turns: ['4명이서 87000원 더치페이하면 한 명당 얼마야?'], expect: { intent: 'general', noCard: true } },
    { id: 'REG-2 출생아', turns: ['최근 10년 한국 출생아 수 추이를 그래프로 보여줘'], expect: { intent: 'data_viz', chart: true, noCard: true } },
];

const PICK = process.env.MATH_CASES?.split(',').filter(Boolean);
if (PICK) CASES.splice(0, CASES.length, ...CASES.filter(c => PICK.some(p => c.id.startsWith(p))));

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const ARM = process.env.MATH_ARM;
if (ARM && !['app', 'order', 'low', 'medium'].includes(ARM)) { out('MATH_ARM 은 app·order·low·medium'); process.exit(1); }
const ORDER_LEAD = `[MATH ANSWER ORDER]
When the answer is a value that has to be worked out (roots, intersections, extrema, a sum, a probability, a length), the first sentence says what is set up — the equation to solve or the rule used. The steps follow, and the value appears for the first time at the end of the steps, in bold. When nothing has to be worked out (what a concept means, how a graph changes, whether a step is right), the first sentence is the answer as usual.

`;
const timings: { first: number; total: number; out: number; think: number; input: number; cached: number; write: number; cost: number }[] = [];
// gpt-6-luna 단가(100만 토큰당 달러, 2026-12-27 공식 모델 페이지) — 입력·캐시 읽기·캐시 쓰기·출력
const PRICE = { input: 0.1, cached: 0.01, write: 0.125, out: 0.5 };
if (ARM) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
        const url = String(input?.url ?? input);
        const raw = typeof init?.body === 'string' ? init.body : '';
        if (ARM === 'app' && !url.includes('api.openai.com')) return realFetch(input, init);
        // 라우터가 general 로 보내면 두 방법이 모두 적용되지 않아 비교가 안 된다 — 판정만 고정한다
        if (raw.includes('Classify the strictly main intent')) {
            const text = JSON.stringify({ intent: 'math', needs_search: false, follow_up: 'unrelated', topic_field: 'mathematics', paper_source: 'none', research_goal: 'none' });
            return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] }), { headers: { 'content-type': 'application/json' } });
        }
        if (!url.includes('api.openai.com')) { out(`⚠ OpenAI 가 아닌 호출 ${new URL(url).host}`); return realFetch(input, init); }
        const body = JSON.parse(raw);
        if (ARM !== 'app' && !body.instructions?.includes('[AREA ANSWER SHAPE]')) { out('🔴 수학 앞머리가 없는 요청'); process.exit(1); }
        if (ARM === 'order') { body.instructions = body.instructions.replace('[AREA ANSWER SHAPE]', () => ORDER_LEAD + '[AREA ANSWER SHAPE]'); body.reasoning = { effort: 'none' }; }
        else if (ARM === 'low' || ARM === 'medium') body.reasoning = { effort: ARM };
        if (process.env.MATH_DRY === '1') {
            out(`설정 ${JSON.stringify({ model: body.model, reasoning: body.reasoning, stream: body.stream, tools: body.tools?.length ?? 0, max: body.max_output_tokens })} 앞머리 ${JSON.stringify(body.instructions.slice(0, 120))}`);
            process.exit(0);
        }
        const t0 = performance.now();
        const res = await realFetch(input, { ...init, body: JSON.stringify(body) });
        if (!res.ok || !res.body) { out(`⚠ OpenAI ${res.status}`); return res; }
        const dec = new TextDecoder();
        let first = 0, seen = '';
        return new Response(res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, ctl) {
                seen += dec.decode(chunk, { stream: true });
                if (!first && seen.includes('response.output_text.delta')) first = performance.now() - t0;
                ctl.enqueue(chunk);
            },
            flush() {
                // 같은 이름의 칸이 뒤에 0 으로 한 번 더 온다 — 마지막이 아니라 가장 큰 값
                const n = (k: string) => Math.max(0, ...[...seen.matchAll(new RegExp(`"${k}":\\s*(\\d+)`, 'g'))].map(m => Number(m[1])));
                const t = { first, total: performance.now() - t0, out: n('output_tokens'), think: n('reasoning_tokens'), input: n('input_tokens'), cached: n('cached_tokens'), write: n('cache_write_tokens'), cost: 0 };
                t.cost = ((t.input - t.cached - t.write) * PRICE.input + t.cached * PRICE.cached + t.write * PRICE.write + t.out * PRICE.out) / 1e6;
                timings.push(t);
                out(`      ⏱ ${body.reasoning?.effort} | 첫 글자 ${(t.first / 1000).toFixed(2)}초 · 전체 ${(t.total / 1000).toFixed(2)}초 · 출력 ${t.out}(생각 ${t.think}) | ${JSON.stringify(body.input).slice(-70)}`);
            },
        })), { status: res.status, headers: res.headers });
    }) as typeof fetch;
}

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage, AIMessage } = await import('@langchain/core/messages');
const { normalizeMathPlot } = await import('../../lib/mathplot/params.js');
const { keyPoints, fmtPoint, fmtCoord } = await import('../../lib/mathplot/points.js');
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

type Row = { turns: number; intentOk: number; cardWant: number; cardOk: number; cardBad: number; stepsWant: number; stepsOk: number; checkOk: number; sliderWant: number; sliderOk: number; regBad: number; areaBad: number; chars: number; errors: number };
const zero = (): Row => ({ turns: 0, intentOk: 0, cardWant: 0, cardOk: 0, cardBad: 0, stepsWant: 0, stepsOk: 0, checkOk: 0, sliderWant: 0, sliderOk: 0, regBad: 0, areaBad: 0, chars: 0, errors: 0 });
const stats = new Map<string, Row>(MODELS.map(m => [m, zero()]));
out(`모델 ${MODELS.join(', ')} · 사례 ${CASES.length} · 반복 ${reps}`);

await Promise.all(MODELS.map(async model => {
    const s = stats.get(model)!;
    // 사례끼리 독립이라 함께 보낸다(네트워크 대기뿐)
    for (let rep = 0; rep < reps; rep++) await Promise.all(CASES.map(async c => {
        let r;
        try { r = await run(model, c.turns); } catch (e: any) { s.errors++; out(`⚠ ${model} | ${c.id} | 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 80)}`); return; }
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
        const areas = good.flatMap(n => n!.area ? [n!.area] : []);
        if (e.area && !areas.some(a => [a.from, a.to].every((v, i) => v === e.area![i] || Math.abs(v - e.area![i]) < 0.01))) { s.areaBad++; miss.push(`구간 ${JSON.stringify(raw.map(b => b?.area))}`); }
        if (e.noArea && raw.some(b => b?.area)) { s.areaBad++; miss.push('area 가 나옴'); }
        if (process.env.MATH_DUMP) fs.appendFileSync(process.env.MATH_DUMP, `\n===== ${model} | ${c.id} | ${r.intent}\n${r.text}\n`);
        if (e.noCard && raw.length) { s.regBad++; miss.push('mathplot 카드가 나옴'); }
        if (e.chart && !blocks(r.text, 'chart').length) { s.regBad++; miss.push('json:chart 없음'); }
        const params = good.flatMap(n => n!.params.map(p => p.name)).join(',');
        out(`${miss.length ? '🔴' : '   ·'} ${model} | ${c.id} | intent=${r.intent} | 카드 ${good.length}${params ? `(${params})` : ''} | ${r.text.length}자${miss.length ? ' | ' + miss.join(' · ') : ''}`);
        if (c.id.startsWith('KP-')) for (const n of good) {
            const v = n!.view, scope = Object.fromEntries(n!.params.map(p => [p.name, p.value]));
            // y 범위는 "근으로 볼 만큼 작은가"의 자로만 쓰인다
            const k = keyPoints(n!.curves, scope, { xMin: v.xMin, xMax: v.xMax, yMin: v.yMin ?? -10, yMax: v.yMax ?? 10 }, n!.piTicks);
            const pts = (l: { x: number; y: number }[]) => l.map(p => fmtPoint(p, n!.piTicks)).join(' ') || '없음';
            out(`      카드 x ${v.xMin}~${v.xMax} | 꼭짓점·극값 ${pts(k.extrema)} | x절편 ${pts(k.xInt)} | y절편 ${pts(k.yInt)} | 교점 ${pts(k.cross)} | 점근선 x=${k.vAsym.map(p => fmtCoord(p.x)).join(',')} y=${k.hAsym.map(p => fmtCoord(p.y)).join(',')}`);
        }
        if (c.answer) out(`      정답 ${c.answer}\n      첫머리 ${r.text.replace(/```json:[\s\S]*?\n```/g, '[카드]').trim().slice(0, 260).replace(/\n+/g, ' ⏎ ')}`);
        if (SHOW && miss.length) out('      ' + r.text.slice(0, 400).replace(/\n/g, ' ⏎ '));
    }));
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 턴 | 의도 맞음 | 카드(기대) | 카드 거부 | 풀이 단계 | 검산 | 슬라이더 | 회귀 실패 | 구간 실패 | 평균 길이 | 오류');
for (const [m, s] of stats) out(`${m} | ${s.turns} | ${s.intentOk}/${s.turns} | ${s.cardOk}/${s.cardWant} | ${s.cardBad} | ${s.stepsOk}/${s.stepsWant} | ${s.checkOk}/${s.stepsWant} | ${s.sliderOk}/${s.sliderWant} | ${s.regBad} | ${s.areaBad} | ${s.turns ? Math.round(s.chars / s.turns) : 0}자 | ${s.errors}`);
if (timings.length) {
    const mid = (k: 'first' | 'total' | 'out' | 'think') => { const v = timings.map(t => t[k]).sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; };
    out(`\n${ARM} | 요청 ${timings.length} | 중앙값 첫 글자 ${(mid('first') / 1000).toFixed(2)}초 · 전체 ${(mid('total') / 1000).toFixed(2)}초 · 출력 ${mid('out')} · 생각 ${mid('think')}`);
    const total = (k: 'input' | 'cached' | 'write' | 'out' | 'cost') => timings.reduce((a, t) => a + t[k], 0);
    const slow = timings.map(t => t.total).sort((a, b) => a - b);
    out(`비용(라우터 빼고, luna 단가) 합 $${total('cost').toFixed(4)} · 턴당 $${(total('cost') / timings.length).toFixed(5)}(출력만 $${(total('out') * PRICE.out / 1e6 / timings.length).toFixed(5)}) | 입력 ${total('input')}(캐시 읽기 ${total('cached')}·쓰기 ${total('write')}) · 출력 ${total('out')} | 가장 느린 턴 ${(slow.at(-1)! / 1000).toFixed(2)}초`);
}
