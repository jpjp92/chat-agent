/**
 * GPT 답 길이 — `text.verbosity` A/B. 실제 그래프(라우터→검색→생성)로 같은 질문을 돌려 본문 길이·구조를 잰다.
 *   TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-verbosity.mts [반복=1] [팔,…]
 * 팔: `luna`(운영 그대로) · `luna-gptlen`(base 길이 문장 셋을 GPT 용 후보로 바꿈)
 *     · `luna-low`·`luna-high`(verbosity) · `luna-effort-low`(reasoning effort low) · `gemini`(gemini-3.8-flash, 비교 기준).
 * 운영 코드는 그대로 두고 fetch 를 감싸 OpenAI Responses 요청 본문의 verbosity·effort·길이 문장만 바꾼다.
 * 줄마다 `D` 는 그 턴 요청 지시문에 GPT 용 길이 문장 셋이 모두 들어갔는지(`luna-gptlen` 팔에만 떠야 한다).
 * 호출 수 = 사례 8 × 반복 × 팔 수(턴마다 라우터 1 + 생성 1~2). 답 원문은 `VERB_OUT`(기본 /tmp/verbosity-answers.json)에만 — 저장소에 두지 않는다.
 * 판정 없음: 길이·제목·목록·카드 수·지연을 나란히 본다. 질은 원문을 사람이 본다.
 */
import fs from 'node:fs';
for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('='); const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}
if (process.env.TIER1 !== '1' || !process.env.API_KEY_TIER1) { console.error('TIER1=1 과 API_KEY_TIER1 이 필요하다(무료 키 소진 방지)'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1;

// GPT 용 길이 문장 후보 — base(prompt-response.ts)의 문장 셋을 바꿔 끼운다. 12-19 +10%(잡음 수준)로 운영엔 넣지 않았다
const GPT_LENGTH_SWAPS: readonly (readonly [string, string])[] = [
    ['A question that has one answer gets one or two paragraphs with no heading.', 'A question that has one answer needs no heading.'],
    ['- Length follows the question: a factual question gets a short answer, and an explicit request to "explain in detail" or "compare thoroughly" gets the depth it asks for. Do not pad a short answer to look thorough, and do not compress a request for depth.',
        '- Length follows the question, and brevity means no padding, not less substance. A plain "what is X?" question gets the answer plus one or two details that make it useful (where it happens, why it matters) — not a single sentence. A request to explain, describe, compare, or walk through something gets the answer first, then how or why it works (the mechanism or the steps), one concrete example, and a common misconception or practical note when there is one — usually 3–5 short paragraphs, or a list when the content is parallel steps. When an intent rule below fixes a shape or length (a card, a table, a set number of sentences), follow that rule instead.'],
    ['Brevity governs YOUR PROSE: say it once, in as few words as carry the meaning.', 'Brevity governs YOUR PROSE: say each point once, without filler — but cover the points the question needs.'],
];

// 팔마다 바꾸는 값 — fetch 감싸개가 읽는다
let verbosity: 'low' | 'medium' | 'high' | undefined;
let gptLen = false;
let depthSent = false;
let effort: string | undefined;
let outTokens = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url;
    if (url === 'https://api.openai.com/v1/responses' && typeof init?.body === 'string') {
        const body = JSON.parse(init.body);
        if (String(body.model).startsWith('gpt-6')) {
            if (verbosity) body.text = { ...(body.text ?? {}), verbosity };
            if (effort) body.reasoning = { ...(body.reasoning ?? {}), effort };
            // 기준 팔: GPT 용으로 바꾼 길이 문장을 base 원문으로 되돌린다
            if (gptLen) body.instructions = GPT_LENGTH_SWAPS.reduce((acc, [from, to]) => acc.replace(from, to), String(body.instructions));
            // 실제로 보내는 본문 기준 — 문장 셋이 모두 바뀌어야 D(base 문장이 바뀌면 D 가 사라진다)
            if (GPT_LENGTH_SWAPS.every(([, to]) => String(body.instructions).includes(to))) depthSent = true;
            init = { ...init, body: JSON.stringify(body) };
        }
        const res = await realFetch(input, init);
        // 사용량만 엿본다(본문은 그대로 넘김)
        res.clone().json().then((j: any) => { outTokens += j?.usage?.output_tokens ?? 0; }).catch(() => {});
        return res;
    }
    return realFetch(input, init);
}) as typeof fetch;

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage } = await import('@langchain/core/messages');

const CASES = [
    { id: '짧은 사실', q: '광합성이 뭐야?' },
    { id: '개념 설명', q: '양자 얽힘이 뭔지 설명해줘' },
    { id: '코딩', q: '파이썬에서 리스트와 튜플 차이 알려줘' },
    { id: '비교', q: '전세와 월세 장단점 비교해줘' },
    { id: '건강', q: '역류성 식도염에 좋은 생활 습관 알려줘' },
    { id: '역사', q: '임진왜란이 일어난 배경을 설명해줘' },
    { id: '수학', q: '이차방정식 근의 공식 유도 과정 보여줘' },
    { id: '생물', q: '세포 호흡 과정을 단계별로 설명해줘' },
];
const ARMS: Record<string, { model: string; verbosity?: 'low' | 'medium' | 'high'; gptLen?: boolean; effort?: string }> = {
    luna: { model: 'gpt-6-luna' },
    'luna-low': { model: 'gpt-6-luna', verbosity: 'low' },
    'luna-high': { model: 'gpt-6-luna', verbosity: 'high' },
    'luna-gptlen': { model: 'gpt-6-luna', gptLen: true },
    // 운영은 effort none(함수 호출 제약, models.ts) — 길이가 추론 여부에 달렸는지만 본다
    'luna-effort-low': { model: 'gpt-6-luna', effort: 'low' },
    gemini: { model: 'gemini-3.8-flash' },
};
const RUNS = Number(process.argv[2] ?? 1);
const armNames = (process.argv[3] ?? 'luna,luna-gptlen,gemini').split(',');
for (const a of armNames) if (!ARMS[a]) { console.error(`모르는 팔: ${a}`); process.exit(1); }
const OUT = process.env.VERB_OUT ?? '/tmp/verbosity-answers.json';

const prose = (t: string) => t.replace(/```[\s\S]*?```/g, '');
const measure = (t: string) => {
    const p = prose(t);
    return {
        chars: p.replace(/\s+/g, '').length,
        heads: (p.match(/^#{1,4}\s/gm) ?? []).length,
        bullets: (p.match(/^\s*(?:[-*•]|\d+\.)\s/gm) ?? []).length,
        cards: (t.match(/```json:\w+/g) ?? []).length,
    };
};
type Row = { arm: string; id: string; run: number; intent: string; ms: number; outTokens: number; err?: string } & ReturnType<typeof measure>;
const rows: Row[] = [];
const answers: any[] = [];

for (let r = 0; r < RUNS; r++) for (const c of CASES) for (const arm of armNames) {
    // 사례마다 팔을 교대로 — 시간대·429 영향을 고르게
    const { model, verbosity: v, gptLen: g, effort: e } = ARMS[arm];
    verbosity = v; gptLen = !!g; effort = e; outTokens = 0; depthSent = false;
    let streamed = '';
    const graph = compileAgentGraph(getSystemInstruction('Korean'), false, (d: any) => { if (d.text) streamed += d.text; }, 'Korean');
    const t0 = Date.now();
    try {
        const out: any = await graph.invoke({
            messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
            model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false,
        });
        const text = (typeof out?.messages?.at(-1)?.content === 'string' ? out.messages.at(-1).content : '') || streamed;
        const row: Row = { arm, id: c.id, run: r + 1, intent: out?.intent ?? '?', ms: Date.now() - t0, outTokens, ...measure(text) };
        rows.push(row); answers.push({ arm, id: c.id, run: r + 1, q: c.q, text });
        console.log(`${arm.padEnd(10)} ${c.id.padEnd(6)} r${r + 1} ${row.intent.padEnd(9)} ${String(row.chars).padStart(5)}자 제목${row.heads} 목록${row.bullets} 카드${row.cards} out${row.outTokens || '-'} ${row.ms}ms${depthSent ? ' D' : ''}`);
    } catch (e: any) {
        rows.push({ arm, id: c.id, run: r + 1, intent: '?', ms: Date.now() - t0, outTokens: 0, chars: 0, heads: 0, bullets: 0, cards: 0, err: String(e?.message).slice(0, 80) });
        console.log(`${arm} ${c.id} r${r + 1} ERR ${String(e?.message).slice(0, 80)}`);
    }
}
fs.writeFileSync(OUT, JSON.stringify(answers, null, 2));

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
console.log('\n── 사례별 본문 글자 수(공백 제외, 반복 중앙값) ──');
console.log(`${'사례'.padEnd(8)}${armNames.map(a => a.padStart(11)).join('')}`);
for (const c of CASES) console.log(`${c.id.padEnd(8)}${armNames.map(a => String(median(rows.filter(x => x.arm === a && x.id === c.id && !x.err).map(x => x.chars))).padStart(11)).join('')}`);
console.log('\n── 팔별 요약 ──');
for (const a of armNames) {
    const ok = rows.filter(x => x.arm === a && !x.err);
    console.log(`${a.padEnd(10)} 글자 중앙값 ${median(ok.map(x => x.chars))} · 제목 ${median(ok.map(x => x.heads))} · 목록 ${median(ok.map(x => x.bullets))} · 지연 중앙값 ${median(ok.map(x => x.ms))}ms · 출력 토큰 중앙값 ${median(ok.map(x => x.outTokens)) || '-'} · 오류 ${rows.filter(x => x.arm === a && x.err).length}`);
}
console.log(`\n답 원문: ${OUT}`);
