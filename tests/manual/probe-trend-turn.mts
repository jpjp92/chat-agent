/**
 * 최신 연구 동향 턴 종단 실측 — `TIER1=1 npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-trend-turn.mts <outDir> <모델>`
 * 계획: docs/plans/search/PLAN_PAPER_SYNTH_MODEL_261224.md 2단계. 실제 그래프 그대로(고정 없음) — 수정 전은 기준 worktree 에서 같은 파일로.
 * 보는 것: 첫 글자·전체 시간, 카드 논문 중 최근 24개월 연도 비율, 검색어, 웹 출처 수, 본문의 논문 번호·웹 링크 수, 짝 없는 번호.
 * 호출: 문항 × 1(라우터 1 + 생성 2 + 웹 검색 1), 유료 키. CASES=id,id · RUN=1(파일 이름 뒤에 — 되풀이할 때). 모델마다 프로세스를 따로 띄우면 나란히 돌릴 수 있다.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
for (const line of existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n') : []) {
    if (!line.includes('=') || line.trim().startsWith('#')) continue;
    const i = line.indexOf('='); const k = line.slice(0, i).trim();
    if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
}
if (process.env.TIER1 !== '1' || !process.env.API_KEY_TIER1) { console.error('TIER1=1 과 API_KEY_TIER1 이 필요하다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1; process.env.GEMINI_PAID_FIRST = 'true';
if (process.env.OPENAI_API_KEY_TIER1) process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY_TIER1;
process.env.CHAT_TRACING = 'false'; process.env.LANGSMITH_TRACING = 'false';
const [outDir = 'probe-out', model = 'gemini-helium'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const CASES = [
    { id: 'ipsc', q: 'ipsc 최신 연구 트렌드 조사해줘' }, { id: 'trial', q: '2026년 iPSC 임상시험 연구 조사해줘' },
    { id: 'glp1', q: '비만 치료제 최근 연구 동향 알려줘 논문 기준으로' }, { id: 'rl', q: '최근 강화학습 연구 동향 정리해줘' },
    { id: 'organoid', q: '최근 오가노이드 연구 알려줘' }, { id: 'arxiv', q: '트랜스포머 어텐션 관련 최신 arXiv 논문 찾아줘' }, { id: 'classic', q: 'iPSC 관련 대표적인 논문 찾아줘' },
    // 일반 웹 답 — "최신" 이 든 동향·소식·제품 질문(recency-hint.ts)
    { id: 'orgweb', q: '오가노이드 최신동향 조사해서 정리해줘' }, { id: 'chip', q: '반도체 최신동향 정리해줘' }, { id: 'airule', q: '최신 AI 규제 소식 알려줘' },
    { id: 'iphone', q: '최신 아이폰 모델 알려줘' }, { id: 'fold', q: '갤럭시 Z 폴드 최신 모델 가격 알려줘' }, { id: 'macbook', q: '최신 맥북 프로 칩 성능 비교해줘' },
    // 날짜·숫자가 든 웹 답(PLAN_WEB_EVIDENCE §3) — 정답은 부르기 전에 1차 출처에서 적어 둔다
    { id: 'jp', q: '일본에서 승인된 iPSC 치료제와 승인 날짜 알려줘' }, { id: 'rmat', q: 'XS411 RMAT 지정은 언제 받았어?' }, { id: 'wage', q: '2027년 최저임금 얼마야? 언제 결정됐어?' },
    { id: 'rate', q: '한국은행 기준금리 최근에 언제 얼마로 바뀌었어?' }, { id: 'fda', q: '올해 FDA 가 승인한 알츠하이머 치료제 알려줘' }, { id: 'news', q: '오늘 주요 뉴스 3개 출처와 함께 알려줘' },
].filter(c => (process.env.CASES ?? 'ipsc,trial,glp1,arxiv,classic').split(',').includes(c.id));
const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');
// GPT 원 응답 — 번호가 틀렸을 때 모델이 쓴 것인지 우리가 바꾼 것인지 가른다(글이 있는 응답만: 웹 확인 → 종합 순)
let raw: any[] = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (...a: Parameters<typeof fetch>) => {
    const res = await realFetch(...a);
    if (!String((a[0] as any)?.url ?? a[0]).includes('api.openai.com')) return res;
    void res.clone().text().then(t => {
        const done = t.startsWith('{') ? JSON.parse(t) : t.split('\n').filter(l => /^data: .*"type":"response\.(completed|incomplete)"/.test(l)).map(l => JSON.parse(l.slice(6)).response).at(-1);
        const parts = (done?.output ?? []).filter((o: any) => o.type === 'message').flatMap((o: any) => o.content ?? []);
        if (parts.length) raw.push({ text: parts.map((x: any) => x.text), annotations: parts.flatMap((x: any) => x.annotations ?? []), searched: done.output.filter((o: any) => o.type === 'web_search_call').map((o: any) => ({ q: o.action?.query ?? o.action?.queries, sources: o.action?.sources?.map((s: any) => s.url) })), usage: done.usage });
    }).catch(() => { /* 기록만 — 실패해도 답은 그대로 */ });
    return res;
};
const say = console.log; console.log = (...a) => { if (String(a[0]).startsWith('[trend-web]')) say('   ', ...a); };
const thisYear = new Date().getFullYear();
for (const c of CASES) {
    const t0 = Date.now(); let ttft = 0, err = '', goal = ''; raw = [];
    const mark = (d: any) => { if (!ttft && (d?.text || d?.replaceText)) ttft = Date.now() - t0; };
    const d = createStreamDispatch(mark, { timeZone: 'Asia/Seoul', lang: 'ko' });
    try {
        const graph = compileAgentGraph(getSystemInstruction('Korean'), false, d.trackingEvent, 'Korean');
        for await (const e of await graph.streamEvents({ messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false, lastTurnSourceLabels: [] } as any, { version: 'v2' }) as any) { if (e.event === 'on_chain_end' && e.name === 'router') goal = e.data?.output?.researchGoal ?? ''; d.handle(e); }
    } catch (e: any) { err = String(e?.status ?? '') + String(e?.message ?? e).slice(0, 160); }
    const st: any = d.state; const text: string = st.fullAiResponse;
    let card: any = {}; try { card = JSON.parse(text.match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}'); } catch { /* 카드 깨짐 → 빈 카드로 보인다 */ }
    const prose = text.replace(/```json:[\s\S]*?```/g, '').trim(); const years: string[] = (card.papers ?? []).map((p: any) => p.year);
    const links = [...prose.matchAll(/\[(\d+)\]\((https?:[^)\s]+)\)/g)]; const bare = [...prose.matchAll(/\[(\d+(?:, ?\d+)*)\](?!\()/g)].flatMap(m => m[1].split(',').map(Number));
    const orphan = bare.filter(n => n > years.length).length + links.filter(l => !st.allSources.some((s: any) => s.uri === l[2])).length;
    writeFileSync(join(outDir, `${c.id}-${model}${process.env.RUN ? `-${process.env.RUN}` : ''}.md`), `${prose}\n\n---\n${JSON.stringify({ query: card.query, total: card.total, recentMonths: card.recentMonths, olderCount: card.olderCount, papers: (card.papers ?? []).map((p: any) => `${p.pmid ?? p.arxivId ?? ''} ${p.year} ${p.title}`), sources: st.allSources, raw }, null, 1)}`);
    say(`${c.id.padEnd(8)}${model.padEnd(15)} ${st.detectedIntent}/${goal} used=${st.turn.model} 첫글자 ${ttft} 전체 ${Date.now() - t0}ms | "${card.query}" ${card.total}건 연도 ${years.join(',')} 최근 ${years.filter(y => Number(y) >= thisYear - 2).length}/${years.length}${card.olderCount ? ` 이전 ${card.olderCount}` : ''} | 웹 ${st.allSources.length} · 논문번호 ${bare.length} 웹링크 ${links.length} 짝없음 ${orphan} | ${prose.length}자${err ? ` ERR ${err}` : ''}`);
}
