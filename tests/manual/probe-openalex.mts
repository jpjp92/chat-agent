/**
 * OpenAlex 로 arXiv 논문 찾기 — 구현 전 확인(PLAN_PAPER_SYNTH_MODEL_261224 §8). LLM 호출 0.
 * `npx tsx tests/manual/probe-openalex.mts <결과 json 경로>` — 검색 36번(키 없이 하루 100번 한도 안). `OPENALEX_API_KEY` 가 있으면 쓴다.
 *
 * 주제 10개 × (전체 · 최근 24개월 · 24개월 + 처음 올린 때) + 실제 제목 3개 + 지어낸 제목 3개.
 * OpenAlex 의 날짜는 저널 게재일일 수 있다 — 처음 올린 때는 arXiv 번호 앞 네 자리(YYMM)로 본다. 관련성은 제목을 읽고 판정한다.
 */
import fs from 'node:fs';
import { titleMatches } from '../../server/agent/paper-title';
import { trendSince } from '../../server/agent/trend-research';

const OUT = process.argv[2];
if (!OUT) throw new Error('결과 경로가 필요하다');
const ARXIV_SOURCE = 'S4306400194';
const TOPICS = ['reinforcement learning reward shaping', 'graph neural network', 'quantum error correction', 'diffusion models',
    'monetary policy', 'transformer', 'large language model agents', 'perovskite solar cells', 'seismic design', 'dark matter detection'];
const REAL = ['Attention Is All You Need', 'Deep Residual Learning for Image Recognition', 'Adam: A Method for Stochastic Optimization'];
const FAKE = ['A Study That Does Not Exist On Purple Tensor Whales', 'Sparse Banana Networks for Lunar Traffic Prediction', 'Attention Is Not What Penguins Need in Winter'];

type Work = { title: string | null; publication_date: string; type: string; doi: string | null; is_retracted: boolean; abstract_inverted_index: object | null;
    primary_location: { source: { display_name: string; type: string } | null } | null; primary_topic: { display_name: string } | null;
    locations: { landing_page_url: string | null; source: { id: string } | null }[] };
const arxivId = (w: Work) => w.locations.map(l => l.landing_page_url?.match(/arxiv\.org\/abs\/([^v\s]+)|arxiv\.([0-9]{4}\.[0-9]{4,5})/i)).find(Boolean);
const rows: Record<string, unknown>[] = [];
async function search(kind: string, q: string, filter: string, firstPosted?: string) {
    const params = new URLSearchParams({ filter: `locations.source.id:${ARXIV_SOURCE}${filter}`, 'per-page': firstPosted ? '20' : '5',
        select: 'title,publication_date,type,doi,is_retracted,abstract_inverted_index,primary_location,primary_topic,locations' });
    if (!kind.startsWith('제목')) params.set('search', q);
    if (process.env.OPENALEX_API_KEY) params.set('api_key', process.env.OPENALEX_API_KEY);
    const t0 = performance.now();
    let status = '', works: Work[] = [], total = 0;
    try {
        const res = await fetch(`https://api.openalex.org/works?${params}`, { signal: AbortSignal.timeout(15_000) });
        status = String(res.status);
        const body = await res.json(); works = body.results ?? []; total = body.meta?.count ?? 0;
        if (!res.ok) status += ` ${JSON.stringify(body).slice(0, 200)}`;
    } catch (e) { status = e instanceof Error ? e.name : 'error'; }
    const fetched = works.length;
    if (firstPosted) works = works.filter(w => (arxivId(w)?.slice(1).find(Boolean) ?? '') >= firstPosted && /^\d{4}\./.test(arxivId(w)?.slice(1).find(Boolean) ?? ''));
    const passed = works.length; works = works.slice(0, 5);
    const ms = Math.round(performance.now() - t0);
    rows.push({ kind, q, ms, status, total, works });
    console.log(`\n# ${kind} | ${q} | ${status} ${ms}ms ${total}건${firstPosted ? ` | 20편 중 처음 올린 때 통과 ${passed}/${fetched}` : ''}${kind.startsWith('제목') ? ` | 제목 일치 ${works.some(w => titleMatches(q, w.title ?? ''))}` : ''}`);
    for (const w of works) console.log(`   ${w.publication_date} ${w.title?.slice(0, 100)} | arXiv ${arxivId(w)?.slice(1).find(Boolean) ?? '없음'} | ${w.primary_location?.source?.type ?? '-'}:${w.primary_location?.source?.display_name?.slice(0, 30) ?? '-'} | ${w.abstract_inverted_index ? '초록○' : '초록×'}${w.is_retracted ? ' 철회' : ''}`);
    fs.writeFileSync(OUT!, JSON.stringify(rows, null, 1));
    await new Promise(r => setTimeout(r, 300));
}
const onlyNew = process.env.ONLY_NEW === '1';
const since = trendSince(new Date().toISOString().slice(0, 10));
for (const t of TOPICS) { if (!onlyNew) await search('주제', t, ''); if (!onlyNew) await search('주제+24개월', t, `,from_publication_date:${since}`); await search('주제+처음 올린 때', t, `,from_publication_date:${since}`, since.slice(2, 4) + since.slice(5, 7)); }
if (!onlyNew) for (const t of REAL) await search('제목(실제)', t, `,title.search:${t.replace(/[,:|]/g, ' ')}`);
if (!onlyNew) for (const t of FAKE) await search('제목(지어냄)', t, `,title.search:${t.replace(/[,:|]/g, ' ')}`);
const ms = rows.map(r => r.ms as number).sort((a, b) => a - b);
console.log(`\n성공 ${rows.filter(r => r.status === '200').length}/${rows.length} · p50 ${ms[Math.ceil(ms.length * .5) - 1]}ms · p95 ${ms[Math.ceil(ms.length * .95) - 1]}ms · 최대 ${ms.at(-1)}ms`);
