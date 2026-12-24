/**
 * 논문 종합 모델 비교 — `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-paper-synth.mts <outDir>`
 * 계획: docs/plans/search/PLAN_PAPER_SYNTH_MODEL_261224.md
 *
 * 실제 그래프를 돌리되 **조회까지는 고정**한다: 라우터·도구 인자(역할 모델) 응답과 PubMed·arXiv 응답을 문항별로 한 번만 받아
 * 되돌려 준다 → 모델마다 다른 논문을 받아 생기는 차이를 없애고 종합 단계만 비교한다(EVAL-01).
 * `gemini-3.5-flash-lite` 를 고르면 바꾸기 전 동작과 같다(종합도 역할 모델·`low`).
 * 출력: 종합 호출 시간·토큰·글자 수·근거 표지(연도·PMID 언급)·search_web 호출 수. 답 원문은 outDir 에(저장소 밖으로).
 * 호출: 문항마다 역할 모델 2 + 문항 × MODELS × RUNS 종합 1(search_web 을 부르면 +1). 유료 키.
 * 고르기: MODELS=a,b · CASES=id,id · RUNS=n
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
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

const outDir = process.argv[2] || 'probe-out';
mkdirSync(outDir, { recursive: true });
const MODELS = (process.env.MODELS ?? 'gemini-3.5-flash-lite,gemini-helium,gemini-3.8-flash').split(',');
const RUNS = Number(process.env.RUNS || 2);
const CASES = [
    { id: 'trend', q: 'ipsc 최신 연구 트렌드 조사해줘' },
    { id: 'classic', q: 'iPSC 관련 대표적인 논문 찾아줘' },
    { id: 'crispr', q: 'CRISPR 유전자 편집 치료 논문 찾아서 핵심 결과 비교해줘' },
    { id: 'coffee', q: '커피 섭취와 심혈관 질환 관련 논문 근거 정리해줘' },
    { id: 'arxiv', q: 'LLM 에이전트 메모리 관련 arXiv 논문 찾아서 흐름 정리해줘' },
].filter(c => !process.env.CASES || process.env.CASES.split(',').includes(c.id));

type Hit = { model: string; ms: number; in: number; out: number; think: number; status: number };
let caseId = ''; let fixedIdx = 0; let synth: Hit[] = [];
const cache = new Map<string, { status: number; type: string; body: string }>();
const origFetch = globalThis.fetch;
const replay = async (key: string, go: () => Promise<Response>): Promise<Response> => {
    if (!cache.has(key)) { const r = await go(); const body = await r.text(); if (!r.ok) return new Response(body, { status: r.status }); cache.set(key, { status: r.status, type: r.headers.get('content-type') ?? '', body }); }
    const c = cache.get(key)!;
    return new Response(c.body, { status: c.status, headers: { 'content-type': c.type } });
};
globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(typeof input === 'string' ? input : input?.url ?? input);
    if (/eutils\.ncbi|export\.arxiv/.test(url)) return replay(`${url} ${typeof init?.body === 'string' ? init.body : ''}`, () => origFetch(input, init));
    const m = url.match(/models\/([^:/?]+):(?:stream)?[gG]enerateContent/);
    if (!m) return origFetch(input, init);
    const isSynth = typeof init?.body === 'string' && init.body.includes('functionResponse');
    if (!isSynth) return replay(`${caseId}#${fixedIdx++}`, () => origFetch(input, init)); // 라우터 → 도구 인자 순서
    const t0 = Date.now();
    const res = await origFetch(input, init);
    const body = await res.text();
    const last = (key: string) => { const all = [...body.matchAll(new RegExp(`"${key}":\\s*(\\d+)`, 'g'))]; return all.length ? Number(all[all.length - 1][1]) : 0; };
    synth.push({ model: m[1], ms: Date.now() - t0, in: last('promptTokenCount'), out: last('candidatesTokenCount'), think: last('thoughtsTokenCount'), status: res.status });
    if (!res.ok) console.log('   synth 오류', m[1], res.status, body.slice(0, 200));
    return new Response(body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? '' } });
}) as typeof fetch;

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');
const say = console.log; console.log = () => {};

const rows: any[] = [];
for (const [ci, c] of CASES.entries()) for (let r = 0; r < RUNS; r++) for (let k = 0; k < MODELS.length; k++) {
    const model = MODELS[(k + ci + r) % MODELS.length];
    caseId = c.id; fixedIdx = 0; synth = [];
    let web = 0, err = '';
    const dispatch = createStreamDispatch(() => {}, { timeZone: 'Asia/Seoul', lang: 'ko' });
    try {
        const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
        for await (const e of await graph.streamEvents({
            messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null,
            sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false, lastTurnSourceLabels: [],
        } as any, { version: 'v2' }) as any) { if (e.event === 'on_tool_start' && e.name === 'search_web') web++; dispatch.handle(e); }
    } catch (e: any) { err = String(e?.status ?? e?.message ?? e).slice(0, 120); }
    const st = dispatch.state; const text = st.fullAiResponse ?? '';
    const prose = text.replace(/```json:[\s\S]*?```/g, '').trim();
    const row = { id: c.id, model, run: r, used: st.turn.model, down: st.turn.downgradeBy, retries: st.turn.retries, intent: st.detectedIntent, web, cards: [...text.matchAll(/```json:(\w+)/g)].length,
        ms: synth.reduce((a, h) => a + h.ms, 0), in: synth.reduce((a, h) => a + h.in, 0), out: synth.reduce((a, h) => a + h.out, 0), think: synth.reduce((a, h) => a + h.think, 0), prose: prose.length, years: new Set(prose.match(/\b(?:19|20)\d{2}\b/g) ?? []).size, ids: (prose.match(/PMID|arXiv:|doi/gi) ?? []).length, err };
    rows.push(row);
    writeFileSync(join(outDir, `${c.id}-${model}-${r}.md`), text);
    say(`${c.id.padEnd(8)} ${model.padEnd(22)} used=${row.used} ${row.intent} synth=${synth.map(h => `${h.model}:${h.ms}ms`).join(' + ')} web=${web} cards=${row.cards} 산문=${row.prose}자 in=${row.in} out=${row.out} think=${row.think}${row.retries?.length ? ` retry=${row.retries}` : ''}${err ? ` ERR ${err}` : ''}`);
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
say('\n모델                   n  종합 ms 중앙값/최대  산문 중앙값  연도  입력/출력 평균  웹 호출 턴');
for (const m of MODELS) { const g = rows.filter(r => r.model === m && !r.err); const avg = (k: string) => Math.round(g.reduce((a, r) => a + r[k], 0) / (g.length || 1)); say(`${m.padEnd(22)} ${g.length}  ${med(g.map(r => r.ms))}/${Math.max(0, ...g.map(r => r.ms))}  ${med(g.map(r => r.prose))}  ${avg('years')}  ${avg('in')}/${avg('out')}  ${g.filter(r => r.web).length}`); }
writeFileSync(join(outDir, 'rows.json'), JSON.stringify(rows, null, 1));
