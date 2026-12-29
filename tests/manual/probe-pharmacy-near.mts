/**
 * 약국 도구의 기준 장소 칸(near_place)을 모델이 제대로 채우나 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-pharmacy-near.mts [반복=2]`
 *
 * 정답과 통과 기준은 측정 전에 정한다: gpt-6-luna 11/12 · gemini-3.5-flash-lite 10/12(반복 모두 정답), "강남 약국" 에 역을 채우지 않을 것.
 * 코드의 바로잡기(splitPlace)를 거친 값으로 채점한다. 호출: 12 × 반복 2 × 모델 2 = 48회, 약 $0.05 추정. 유료 키(TIER1).
 * PN_DRY=1 이면 호출 없이 문항 수만 보인다. 원자료는 OUT(기본 스크래치 밖에 남기지 않게 지정할 것).
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
for (const k of Object.keys(process.env)) if (/^API_KEY\d*$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1; process.env.GEMINI_PAID_FIRST = 'true';
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY_TIER1;
process.env.LANGSMITH_TRACING = 'false'; process.env.LANGCHAIN_TRACING_V2 = 'false';

/** [질문, 맞는 기준 장소, 맞는 이름·동·도로 칸] — '-' 는 비워 두는 것이 맞다 */
const CASES: [string, string, string][] = [
    ['강남역 약국', '강남역', '-'], ['코엑스 근처 약국', '코엑스', '-'], ['판교역에서 지금 여는 약국', '판교역', '-'], ['서울아산병원 앞 약국 어디 있어?', '서울아산병원|아산병원', '-'],
    ['부산대학교 주변 약국 알려줘', '부산대학교|부산대', '-'], ['pharmacy near Hongdae Station', '홍대입구역|홍대역|홍대입구|홍대', '-'],
    ['강남 약국', '-', '-'], ['역삼동 약국', '-', '역삼동'], ['전주 안덕원로 약국', '-', '안덕원로'], ['수원시 영통구 약국', '-', '-'], ['일요일에 여는 마포구 약국', '-', '-'], ['종로 온누리약국 찾아줘', '-', '온누리약국|온누리|종로온누리약국|종로 온누리약국'],
];
const reps = Number(process.argv[2] ?? 2), MODELS = ['gemini-3.5-flash-lite', 'gpt-6-luna'];
if (process.env.PN_DRY === '1') { console.log(`문항 ${CASES.length} × ${reps} × ${MODELS.length} = ${CASES.length * reps * MODELS.length}회`); process.exit(0); }
if (!process.env.OUT) { console.log('OUT 을 지정하세요'); process.exit(1); }

const { splitPlace } = await import('../../server/agent/hospital-tool.ts');
const { getLocalFunctionTool } = await import('../../server/agent/local-tool-registry.ts');
const { generateOpenAIChat } = await import('../../server/openai/chat.ts');
const { runLangChainPath } = await import('../../server/agent/nodes/langchain-path.ts');
const { getSystemInstruction } = await import('../../server/agent/prompt.ts');
const { assemblePrompt } = await import('../../server/agent/prompt-assembly.ts');
const { HumanMessage } = await import('@langchain/core/messages');

const now = new Date(), base = getSystemInstruction('Korean');
const dateStr = now.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
type Args = Record<string, string | null | undefined>;
async function ask(model: string, q: string): Promise<Args | undefined> {
    const state = { messages: [new HumanMessage(q)], intent: 'pharmacy_search', pillData: null, webContent: '', contextInfo: '', movieContext: '', activeCards: {}, cardContexts: {} };
    const finalInstruction = assemblePrompt({ base, state, langName: 'Korean', latestUserText: q, now, tz: 'Asia/Seoul', currentDateStr: dateStr, cardEntity: null, hospitalStatus: null } as never);
    if (model.startsWith('gemini')) {
        const { messages } = await runLangChainPath({ state, finalInstruction, resolvedModel: model, apiKey: process.env.API_KEY_TIER1!, systemInstructionBase: base, useLangChain: true, sdkSuccess: false, isYoutubeRequest: false, hasVideoData: false, langName: 'Korean' } as never) as { messages: { tool_calls?: { args: Args }[] }[] };
        return messages[0]?.tool_calls?.[0]?.args;
    }
    let args: Args | undefined;
    const tool = { ...getLocalFunctionTool('pharmacy_search')!, execute: async (a: Args) => { args = a; return '```json:pharmacy\n{"query":"x","count":1,"pharmacies":[{"name":"x"}]}\n```'; } };
    await generateOpenAIChat({ model, messages: state.messages, instructions: finalInstruction, useWebSearch: false, maxOutputTokens: 4096, functionTool: tool } as never);
    return args;
}

const log = console.log; console.log = () => {};
const raw = Object.fromEntries(await Promise.all(MODELS.map(async (model) => {
    const rows: { i: number; ms: number; ok: boolean; args?: Args; got: string }[] = [];
    for (let r = 0; r < reps; r++) for (const [i, [q, near, word]] of CASES.entries()) {
        const t = Date.now();
        const args = await ask(model, q).catch((e: Error) => ({ error: e.message.slice(0, 120) }) as Args);
        const p = splitPlace(args?.near_place, args?.keyword), got = `${p.near ?? '-'} / ${p.dong ?? '-'}`;
        rows.push({ i, ms: Date.now() - t, args, got: args?.error ?? got, ok: !!args && !args.error && near.split('|').includes(p.near ?? '-') && word.split('|').includes(p.dong ?? '-') });
        if (rows.length === 3 && rows.every((x) => x.args?.error)) return [model, rows];
    }
    return [model, rows];
}))) as Record<string, { i: number; ms: number; ok: boolean; args?: Args; got: string }[]>;
console.log = log;
fs.writeFileSync(process.env.OUT, JSON.stringify(raw, null, 1));
for (const [model, rows] of Object.entries(raw)) {
    const ms = rows.map((x) => x.ms).sort((a, b) => a - b);
    log(`\n■ ${model} — 문항 ${CASES.filter((_, i) => rows.filter((x) => x.i === i && x.ok).length === reps).length}/${CASES.length} · 호출 ${rows.filter((x) => x.ok).length}/${rows.length} · 지연 p50 ${ms[ms.length >> 1]}ms`);
    for (const x of rows.filter((y) => !y.ok)) log(`  ${x.got} 기대 ${CASES[x.i][1]} / ${CASES[x.i][2]} | ${CASES[x.i][0]} | ${JSON.stringify(x.args)}`);
}
process.exit(0);
