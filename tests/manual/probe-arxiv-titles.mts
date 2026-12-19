/**
 * arXiv 제목 검색 실측 — `npx tsx tests/manual/probe-arxiv-titles.mts [model ...]` (PLAN_ARXIV_TITLES_261219 §3)
 *
 * 모델이 arXiv 논문을 가리킬 때 `titles` 에 원문 제목을 넣는지, 못 찾은 제목을 1문단에서 밝히는지 본다.
 * 라우트는 로그인이 필요해 route.ts 와 같은 초기 상태로 그래프를 직접 돌린다(회원 키, 스트림 디스패치로 최종 답 + 카드).
 * 사례 4 × 모델 4 = 16턴, 합계 약 $0.08(유료 — 돌리기 전 승인). `npm test` 에 넣지 않는다.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

if (!process.env.__ARXIV_PROBE_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname, ...process.argv.slice(2)], {
        stdio: 'inherit', env: { ...process.env, __ARXIV_PROBE_CHILD: '1' },
    });
    process.exit(r.status ?? 1);
}

for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('=');
        const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { runWithKeyTier } = await import('../../server/key-tier.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');

type Case = { id: string; q: string; want: 'requested' | 'notFound' | 'none'; arxivId?: string };
const CASES: Case[] = [
    { id: 'A 제목 직접', q: '"Attention Is All You Need" 논문 요약해줘', want: 'requested', arxivId: '1706.03762' },
    { id: 'B 문장 속 제목', q: '어텐션 메커니즘을 처음 제안한 Attention Is All You Need 논문 핵심만 설명해줘', want: 'requested', arxivId: '1706.03762' },
    { id: 'C 없는 제목', q: '"A Holographic Theory of Sleeping Octopus Ribosomes" 논문 요약해줘', want: 'notFound' },
    { id: 'D 주제 검색', q: '그래프 신경망 최근 논문 찾아줘', want: 'none' },
];
// ONLY=C 처럼 사례 머리 글자로 골라 돌린다(재확인용)
const ONLY = process.env.ONLY;
const models = process.argv.slice(2).length ? process.argv.slice(2) : ['gemini-3.8-flash', 'gemini-3.6-flash', 'gpt-6-luna', 'gpt-5.6-luna'];

const rows: string[] = [];
let pass = 0, total = 0;
for (const model of models) for (const c of CASES.filter(x => !ONLY || x.id.startsWith(ONLY))) {
    total++;
    let verdict = '', note = '';
    try {
        await runWithKeyTier('paid-first', async () => {
            const dispatch = createStreamDispatch(() => {}, { timeZone: 'Asia/Seoul', lang: 'ko' });
            const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
            const events = await graph.streamEvents({
                messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })],
                webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
                model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {},
                lastTurnSearched: false, lastTurnSourceLabels: [],
            } as never, { version: 'v2' });
            for await (const ev of events) dispatch.handle(ev);
            const text = dispatch.state.fullAiResponse;
            const block = text.match(/```json:paper\n([\s\S]*?)\n```/)?.[1];
            const card = block ? JSON.parse(block) : null;
            const prose = text.replace(/```json:paper[\s\S]*?```/, '').trim();
            const p1 = prose.split(/\n\s*\n/)[0] ?? '';
            console.log(`  [${model} ${c.id}] 1문단: ${p1.slice(0, 160).replace(/\s+/g, ' ')}`);
            const req = (card?.papers ?? []).filter((p: any) => p.requested).map((p: any) => p.arxivId);
            const nf: string[] = card?.notFound ?? [];
            const intent = dispatch.state.detectedIntent;
            if (c.want === 'requested') verdict = req.includes(c.arxivId) && card?.source === 'arxiv' ? '✅' : '❌';
            // 0건 카드는 화면에 안 붙는다(pinCardToProse — "없다" 는 산문이 말한다). 관련 논문이 있으면 카드 + notFound.
            // 그래서 판정은 1문단이 못 찾았다고 밝히는가, 카드가 있으면 notFound 가 실렸는가
            if (c.want === 'notFound') verdict = /찾지 못|찾을 수 없|확인되지 않|검색되지 않|없습니다|없었/.test(p1) && (!card || nf.length > 0) ? '✅' : '❌';
            if (c.want === 'none') verdict = card && !req.length && !nf.length ? '✅' : '❌';
            note = `intent=${intent} src=${card?.source ?? '-'} req=[${req}] notFound=${nf.length} | ${p1.slice(0, 70).replace(/\s+/g, ' ')}`;
        });
    } catch (e: any) { verdict = '⚠️'; note = String(e?.message ?? e).slice(0, 100); }
    if (verdict === '✅') pass++;
    const row = `| ${model} | ${c.id} | ${verdict} | ${note.replace(/\|/g, '/')} |`;
    rows.push(row); console.log(row);
}
console.log(`\n| 모델 | 사례 | 판정 | 관측 |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n\n통과 ${pass}/${total}`);
process.exit(0);
