/**
 * arXiv 논문 조회의 OpenAlex 경로 — `npx tsx tests/test-openalex.mts` (네트워크 없음, fetch 를 바꿔 끼운다)
 * 응답 → 카드 자료(번호·처음 올린 때·게재·초록), 검색어 변환, OpenAlex → arXiv 로 내려가는 갈래.
 */
import { arxivIdOf, parseOpenAlex, postedMonth, restoreAbstract, toOpenAlexQuery } from '../server/agent/openalex';
import { arxivTool } from '../server/agent/arxiv-tool';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` — ${detail}`}`); if (!ok) failed++; };

console.log('§1 번호·연월·초록');
check('주소·PDF·DOI·옛 번호에서 번호를 뽑고 버전을 뗀다',
    arxivIdOf('http://arxiv.org/abs/2401.12345v2') === '2401.12345' && arxivIdOf('https://arxiv.org/pdf/2401.12345') === '2401.12345'
    && arxivIdOf('https://doi.org/10.48550/arxiv.1706.03762') === '1706.03762' && arxivIdOf('http://arxiv.org/abs/quant-ph/9802018') === 'quant-ph/9802018'
    && arxivIdOf('http://arxiv.org/abs/math.GT/0309136') === 'math.GT/0309136');
check('arXiv 주소가 아니면 빈 값', arxivIdOf('https://doi.org/10.1038/s41586-026-1') === '' && arxivIdOf(null) === '');
check('처음 올린 연월 — 1990년대도', postedMonth('2202.07082') === '202202' && postedMonth('quant-ph/9802018') === '199802' && postedMonth('') === '');
check('초록을 자리 순서로 되돌리고 머리말을 뗀다', restoreAbstract({ Abstract: [0], We: [1], 'study&amp;test': [2], it: [3, 4] }) === 'We study&test it it', restoreAbstract({ Abstract: [0], We: [1], 'study&amp;test': [2], it: [3, 4] }));

console.log('\n§2 검색어');
for (const [q, want] of [['graph neural network', 'graph neural network'], ['cat:cs.CV AND ti:attention', 'attention'], ['ti:"reward shaping" ANDNOT all:robot', '"reward shaping" NOT robot'],
    ['reward, shaping: a|b', 'reward shaping a b'], ['"broken quote', 'broken quote'], ['cat:cs.LG', '']] as const)
    check(`${q} → ${want || '(빈 값)'}`, toOpenAlexQuery(q) === want, toOpenAlexQuery(q));

console.log('\n§3 응답 → 카드 자료');
const work = (id: string, over: object = {}) => ({ title: `Paper <i>${id}</i>`, doi: `https://doi.org/10.48550/arxiv.${id}`, abstract_inverted_index: { 'First.': [0], 'Second.': [1], 'Third.': [2] },
    authorships: [{ author: { display_name: 'A. Kim' } }], primary_location: { source: { display_name: 'arXiv', type: 'repository' } }, locations: [{ landing_page_url: `http://arxiv.org/abs/${id}` }], ...over });
const journal = { doi: 'https://doi.org/10.1038/x', primary_location: { source: { display_name: 'Nature', type: 'journal' } } };
const { total, papers } = parseOpenAlex({ meta: { count: 7 }, results: [work('2501.00001'), work('2202.07082', journal), work('2501.00001'), work('2503.00003', { abstract_inverted_index: null }),
    { title: 'no id', locations: [] }, work('2504.00004', { doi: 'https://doi.org/10.21203/rs.3.rs-1/v1', primary_location: { source: { display_name: 'Research Square', type: 'repository' } } })] });
check('번호 없는 것·겹친 것은 뺀다', total === 7 && papers.map(p => p.arxivId).join() === '2501.00001,2202.07082,2503.00003,2504.00004', papers.map(p => p.arxivId).join());
check('저장소뿐이면 프리프린트이고 DOI 도 비운다', [papers[0], papers[3]].every(p => !p.published && p.doi === null && p.journal === ''));
check('저널이면 게재됨 + 저널 이름 + DOI', papers[1].published && papers[1].journal === 'Nature' && papers[1].doi === '10.1038/x');
check('연도는 처음 올린 해, 링크는 arXiv, 제목의 태그는 뺀다', papers[1].year === '2022' && papers[1].url === 'https://arxiv.org/abs/2202.07082' && papers[1].title === 'Paper 2202.07082');
check('요약은 앞 두 문장, 초록이 없으면 그렇다고 표시', papers[0].summary === 'First. Second.' && !papers[0].abstractMissing && papers[2].abstractMissing === true);
check('처음 올린 때로 거른다 — 게재일이 최근이어도', parseOpenAlex({ results: [work('2202.07082', journal), work('2501.00001')] }, '202412').papers.map(p => p.arxivId).join() === '2501.00001');
let threw = false; try { parseOpenAlex({ error: 'x' }); } catch { threw = true; }
check('모양이 다르면 0건이 아니라 실패다', threw);

console.log('\n§4 도구 — OpenAlex 먼저, 실패·0건이면 arXiv');
const FEED = `<feed><opensearch:totalResults>1</opensearch:totalResults><entry><id>http://arxiv.org/abs/2410.01458v2</id><published>2024-10-02T00:00:00Z</published><title>From arXiv</title><summary>One. Two. Three.</summary></entry></feed>`;
const realFetch = globalThis.fetch, realNow = Date.now, realWarn = console.warn, realError = console.error;
let skew = 0; Date.now = () => realNow() + skew;   // arXiv 3초 간격을 기다리지 않게 시계를 민다
console.warn = console.error = () => {};
async function run(args: Record<string, unknown>, openAlex: (url: URL) => Response, arxiv: () => Response) {
    skew += 60_000;
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input)); calls.push(url.hostname);
        return url.hostname === 'api.openalex.org' ? openAlex(url) : arxiv();
    }) as typeof fetch;
    const out = String(await arxivTool.invoke(args as { query: string }));
    return { card: JSON.parse(out.match(/```json:paper\s*\n([\s\S]*?)\n```/)![1]), calls };
}
const json = (results: object[], status = 200) => new Response(JSON.stringify({ meta: { count: results.length }, results }), { status });
const down = () => new Response('Rate exceeded.', { status: 429 });
try {
    const seen: URL[] = [];
    let r = await run({ query: 'reward shaping' }, u => { seen.push(u); return json([work('2503.00003', { abstract_inverted_index: null }), work('2501.00001')]); }, down);
    check('OpenAlex 가 찾으면 arXiv 를 부르지 않는다', r.card.papers.length === 1 && r.calls.every(h => h === 'api.openalex.org'), r.calls.join());
    check('제목·초록에서만, arXiv 논문만, 철회 빼고 찾는다', /locations\.source\.id:S4306400194,is_retracted:false,title_and_abstract\.search:reward shaping/.test(seen[0].searchParams.get('filter') ?? ''));
    check('초록 없는 논문은 주제 결과에 넣지 않는다', r.card.papers[0].arxivId === '2501.00001');
    r = await run({ query: 'reward shaping' }, down, () => new Response(FEED));
    check('OpenAlex 가 실패하면 arXiv 결과를 쓴다', r.card.papers[0]?.arxivId === '2410.01458' && !r.card.error);
    r = await run({ query: 'reward shaping' }, () => json([]), () => new Response(FEED));
    check('OpenAlex 0건이면 arXiv 에 되묻는다', r.card.papers[0]?.arxivId === '2410.01458');
    r = await run({ query: 'reward shaping' }, () => json([]), down);
    check('OpenAlex 0건 + arXiv 실패 = 0건(조회 실패가 아니다)', r.card.papers.length === 0 && !r.card.error, JSON.stringify(r.card));
    r = await run({ query: 'reward shaping' }, down, down);
    check('둘 다 실패하면 조회 실패', /429/.test(r.card.error ?? ''), JSON.stringify(r.card));
    r = await run({ query: 'x', titles: ['Paper 2501.00001', 'Ghost Paper Nobody Wrote'] }, u => json(/ghost/.test(u.search) ? [] : [work('2501.00001'), work('2502.00002')]), down);
    check('가리킨 논문이 앞 번호, 못 찾은 제목은 notFound, 겹치지 않는다', r.card.papers[0].requested === true && r.card.papers.map((p: { arxivId: string }) => p.arxivId).join() === '2501.00001,2502.00002'
        && r.card.notFound.join() === 'Ghost Paper Nobody Wrote', JSON.stringify(r.card));
    const yymm = new Date(realNow()).toISOString().slice(2, 7).replace('-', '');
    r = await run({ query: 'x', recent_months: 24 }, () => json([work('1801.00001', journal), work(`${yymm}.00001`)]), down);
    check('최신 동향: 예전에 올린 논문은 빼고 olderCount 0', r.card.papers.length === 1 && r.card.olderCount === 0 && r.card.recentMonths === 24);
    r = await run({ query: 'x', recent_months: 24 }, u => json(/from_publication_date/.test(u.search) ? [] : [work('1801.00001')]), down);
    check('최신 동향인데 최근 것이 없으면 기간을 풀고 편수를 알린다', r.card.papers.length === 1 && r.card.olderCount === 1);
} finally { globalThis.fetch = realFetch; Date.now = realNow; console.warn = realWarn; console.error = realError; }

console.log(failed ? `\n❌ 실패 ${failed}` : '\n✅ 실패 0');
process.exit(failed ? 1 : 0);
