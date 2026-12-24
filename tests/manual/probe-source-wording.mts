/**
 * "출처와 함께" 질문에서 Gemini 가 `(출처: …)` 를 글로 또 적는지 — 검색 지시문의 규칙 한 줄 유무 비교(DEV_261224 §21).
 * `TIER1=1 V=before|after npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-source-wording.mts`
 * before 는 나가는 요청에서 그 줄만 지운다(나머지 같음). 호출: 문항 3 × RUNS(2) × (라우터 1 + 생성 1), 유료 키·검색 요금 별도.
 * 고르기: MODEL=gemini-helium · RUNS=n · SHOW=1(걸린 자리 앞뒤)
 */
import { existsSync, readFileSync } from 'node:fs';
for (const f of ['.env.local', '.env']) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('='); const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}
if (process.env.TIER1 !== '1' || !process.env.API_KEY_TIER1) { console.error('TIER1=1 과 API_KEY_TIER1 이 필요하다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1;
process.env.CHAT_TRACING = 'false'; process.env.LANGSMITH_TRACING = 'false';

const variant = process.env.V === 'before' ? 'before' : 'after';
const { GOOGLE_SOURCE_CHIP_RULE } = await import('../../server/agent/search-provider.js');
const ruleInJson = JSON.stringify(`\n${GOOGLE_SOURCE_CHIP_RULE}`).slice(1, -1);
let ruleSeen = 0;
const origFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
    if (typeof init?.body === 'string' && init.body.includes(ruleInJson)) {
        ruleSeen++;
        if (variant === 'before') init = { ...init, body: init.body.replace(ruleInJson, '') };
    }
    return origFetch(input, init);
}) as typeof fetch;

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');
const say = console.log; console.log = () => {};

const CASES = ['오늘 주요 뉴스 5개를 출처와 함께 요약해줘', '최근 한국은행 기준금리 결정 내용을 출처와 함께 정리해줘', '요즘 전고체 배터리 상용화 상황 출처 밝혀서 알려줘'];
const WORDING = /\((?:출처|자료|참고|Source)s?\s*[::]\s*[^)\n]{2,120}\)|^\s*(?:\*\*|#+\s*)?(?:출처|참고 자료|참고자료)\s*[::]?(?:\*\*)?\s*:?\s*(?:$|\S)/gm;
const runs = Number(process.env.RUNS || 2);
let hit = 0, total = 0;
await Promise.all(CASES.map(async q => {
    for (let r = 0; r < runs; r++) {
        const at = Date.now();
        const dispatch = createStreamDispatch(() => {}, { timeZone: 'Asia/Seoul', lang: 'ko' });
        try {
            const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
            for await (const e of await graph.streamEvents({
                messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null,
                sessionId: '', model: process.env.MODEL ?? 'gemini-helium', timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false, lastTurnSourceLabels: [],
            } as any, { version: 'v2' })) dispatch.handle(e);
            const text = dispatch.state.fullAiResponse; const found = text.match(WORDING) ?? [];
            total++; if (found.length) hit++;
            say(`${variant} | ${q.slice(0, 14)} | 출처 글 ${found.length} · 본문 인용 ${(text.match(/\[\d+\]\(http/g) ?? []).length} · 출처 ${dispatch.state.allSources.length} · ${text.length}자 · ${Date.now() - at}ms${process.env.SHOW ? ` | ${found.slice(0, 2).join(' / ')}` : ''}`);
        } catch (err: any) { say(`${variant} | ${q.slice(0, 14)} | 오류 ${String(err?.message ?? err).slice(0, 120)}`); }
    }
}));
say(`${variant}: 출처를 글로 또 적은 답 ${hit}/${total} · 규칙이 든 요청 ${ruleSeen}`);
process.exit(0);
