/**
 * arXiv 조회 시간 — 응답 시간과 3초 간격 대기를 나눠 잰다. 유료 호출 0(arXiv 공개 API, 간격 3초 준수).
 * `npx tsx tests/manual/probe-arxiv-latency.mts <결과 json 경로>`  — 질의 10개 × 조회 종류 + 되풀이, 3분 안팎
 *
 * 도구를 부르지 않고 조회문만 운영 함수로 만든다 — 도구 안에서는 대기와 응답이 섞여 나온다.
 */
import fs from 'node:fs';
import { arxivTitleQueries, buildArxivQueryPlan, withArxivRecency } from '../../server/agent/arxiv-tool';

const OUT = process.argv[2];
if (!OUT) throw new Error('결과 경로가 필요하다');
const GAP = 3_100;
const TOPICS = ['reinforcement learning reward shaping', 'graph neural network', 'quantum error correction', 'diffusion models',
    'monetary policy', 'transformer', 'large language model agents', 'perovskite solar cells', 'seismic design', 'dark matter detection'];
const TITLES = ['Attention Is All You Need', 'Deep Residual Learning for Image Recognition', 'A Study That Does Not Exist On Purple Tensor Whales'];

const jobs: { kind: string; q: string }[] = [
    ...TOPICS.flatMap(t => { const q = buildArxivQueryPlan(t).at(-1)!; return [{ kind: '주제', q }, { kind: '주제+24개월', q: withArxivRecency(q, 24) }]; }),
    ...TITLES.flatMap(t => arxivTitleQueries(t).map((q, i) => ({ kind: i ? '제목 단어' : '제목 구절', q }))),
    ...TOPICS.slice(0, 6).map(t => ({ kind: '주제 되풀이', q: buildArxivQueryPlan(t).at(-1)! })),
];
const rows: Record<string, unknown>[] = [];
let last = 0;
for (const { kind, q } of jobs) {
    await new Promise(r => setTimeout(r, Math.max(0, last + GAP - Date.now())));
    last = Date.now();
    const t0 = performance.now();
    let status = '', n = 0, cache = '';
    try {
        const res = await fetch(`https://export.arxiv.org/api/query?${new URLSearchParams({ search_query: q, start: '0', max_results: '5', sortBy: 'relevance', sortOrder: 'descending' })}`, { signal: AbortSignal.timeout(20_000) });
        status = String(res.status); cache = `${res.headers.get('x-cache') ?? ''}/${res.headers.get('age') ?? ''}`;
        n = ((await res.text()).match(/<entry>/g) ?? []).length;
    } catch (e) { status = e instanceof Error ? e.name : 'error'; }
    rows.push({ kind, q, ms: Math.round(performance.now() - t0), status, n, cache });
    fs.writeFileSync(OUT, JSON.stringify(rows, null, 1));
}
const pct = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * p) - 1)];
for (const kind of [...new Set(rows.map(r => r.kind as string))]) {
    const rs = rows.filter(r => r.kind === kind), ok = rs.filter(r => r.status === '200').map(r => r.ms as number);
    console.log(`${kind}\t${rs.length}회 · 성공 ${ok.length} · p50 ${ok.length ? pct(ok, .5) : '-'}ms · 최대 ${ok.length ? Math.max(...ok) : '-'}ms · 빈 결과 ${rs.filter(r => r.status === '200' && !r.n).length}`);
}
