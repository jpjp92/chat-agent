/**
 * 제목으로 가리킨 논문을 정리해 달라는 질문 — 초록의 핵심이 답에 들어가는지, 프리프린트와 게재본을 한 연구로 말하는지, 내부 사정이 새는지(DEV_261224 §24).
 * `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-named-paper.mts` — 수정 전후는 기준 커밋 worktree 에서 같은 파일로.
 * 호출: 문항 3 × 모델 2 × RUNS(2) = 12턴(라우터 1 + 생성 2). 유료 키. 고르기: CASES=id,id · MODELS=a,b · RUNS=n · SHOW=1(본문)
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
if (process.env.TIER1 !== '1' || !process.env.API_KEY_TIER1 || !process.env.OPENAI_API_KEY_TIER1) { console.error('TIER1=1 과 유료 키 둘이 필요하다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1;
process.env.CHAT_TRACING = 'false'; process.env.LANGSMITH_TRACING = 'false';

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');
const say = console.log; console.log = () => {}; console.warn = () => {};

const CASES = [
    { id: 'apoe4', q: 'APOE4 promotes cerebrovascular fibrosis and amyloid deposition via a pericyte-to-myofibroblast transition 논문을 PubMed에서 찾아 초록과 TGF-β 관련 연구 결과를 정리해줘.',
        facts: { '단일세포 지도': /단일\s?세포|single-cell/i, '혈관주위세포 감소': /(주위세포|pericyte)[^.]{0,40}(감소|줄)/i, '피브로넥틴': /피브로넥틴|fibronectin/i, 'TGF-β 억제': /억제/ } },
    { id: 'select', q: 'Semaglutide and Cardiovascular Outcomes in Obesity without Diabetes 논문 찾아서 초록 내용 정리해줘',
        facts: { '17,604명': /17,?604/, 'HR 0.80': /0\.80?\b|20\s?%/, '6.5% 대 8.0%': /6\.5[^.]{0,40}8\.0|8\.0[^.]{0,40}6\.5/, '중단 16.6%': /16\.6/ } },
    { id: 'erratum', q: 'Pluripotent stem-cell-derived therapies in clinical trial: A 2025 update 이 논문 찾아서 임상 몇 건인지 알려줘',
        facts: { '임상 건수': /11[56]\s?건/, '제품 83종': /83/, '정정 언급': /정정|수정|Erratum/i, '초록 116 ↔ 게재본 115 구분': /116[\s\S]{0,120}115|115[\s\S]{0,120}116/ } },
].filter(c => !process.env.CASES || process.env.CASES.split(',').includes(c.id));
const SAME_STUDY = /(같은|동일한?|하나의)\s?(연구|논문)|프리프린트[^.]{0,60}(이후|뒤|나중|정식|게재|출판|발표)/;
const LEAK = /발췌|결론\s?(섹션|부분|항목|구역)|도구가|요약본|제공된 (초록|자료)/;
const models = (process.env.MODELS ?? 'gemini-helium,gpt-6-luna').split(','); const runs = Number(process.env.RUNS || 2);

// PubMed 는 동시 호출에 429 를 낸다 — 차례로
for (const c of CASES) for (const model of models) for (let r = 0; r < runs; r++) {
    const at = Date.now(); let first = 0;
    const dispatch = createStreamDispatch(d => { if (!first && d?.text) first = Date.now() - at; }, { timeZone: 'Asia/Seoul', lang: 'ko' });
    try {
        const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
        for await (const e of await graph.streamEvents({
            messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null,
            sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false, lastTurnSourceLabels: [],
        } as any, { version: 'v2' })) dispatch.handle(e);
        const text = dispatch.state.fullAiResponse.replace(/```json:paper[\s\S]*?```/g, '').trim();
        const hit = Object.entries(c.facts).filter(([, re]) => re.test(text)).map(([k]) => k);
        const named = /"requested":true/.test(dispatch.state.fullAiResponse) ? 'O' : 'X'; // 제목으로 찾았나 — 아니면 주제 검색이라 초록 전체가 없다
        say(`${c.id} | ${model} | 제목 전달 ${named} | 핵심 ${hit.length}/4 [${hit.join(', ')}] | 한 연구 ${c.id === 'apoe4' ? (SAME_STUDY.test(text) ? 'O' : 'X') : '-'} | 내부 사정 ${text.match(LEAK)?.[0] ?? '없음'} | ${text.length}자 · 첫 글 ${first}ms · ${Date.now() - at}ms`);
        if (process.env.SHOW) say(text + '\n');
    } catch (err: any) { say(`${c.id} | ${model} | 오류 ${String(err?.message ?? err).slice(0, 140)}`); }
}
process.exit(0);
