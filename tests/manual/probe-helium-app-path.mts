/**
 * Gemini Helium — **앱 경로** 실측. `TIER1=1 npx tsx tests/manual/probe-helium-app-path.mts [outDir]`
 * 계획: docs/plans/models/PLAN_GEMINI_HELIUM_261223.md §4 T1·T2 (T3 최신성은 probe-recency-app-path.mts MODELS=…)
 *
 * route.ts 와 같은 그래프(라우터 → 검색 게이트 → 생성기, 강등 포함)·디스패치로 돌려 실제 쓰인 모델·의도·검색·카드를 본다.
 * 생각 토큰은 앱이 기록하지 않아 fetch 를 감싸 Gemini 응답의 usageMetadata 를 모델별로 모은다(운영 코드 그대로).
 * 출력은 모델·지연·토큰·판정만. 답 원문은 outDir 에(저장소 밖으로).
 * 호출: T1 10문항 × MODELS(기본 3) + T2 4문항 × T2_MODELS(기본 2) — 턴마다 라우터 1 + 생성 1~2 (유료 키)
 * 고르기: ONLY=T1|T2, MODELS=a,b, T2_MODELS=a,b, CASES=id,id, RUNS=n
 * FORCE_LEVEL=minimal — Helium 으로 나가는 요청의 thinkingLevel 만 바꿔 끼운다(운영 코드는 그대로, 검색 턴 생각 단계 A/B)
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
if (process.env.TIER1 === '1') {
    const t = process.env.API_KEY_TIER1;
    if (!t) { console.error('API_KEY_TIER1 없음'); process.exit(1); }
    for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
    process.env.API_KEY = t;
} else { console.log('⚠️ TIER1=1 없이 돈다 — 무료 키는 검색 턴이 강등돼 앱(회원)과 다르다'); }

const outDir = process.argv[2] || 'probe-out';
mkdirSync(outDir, { recursive: true });
const MODELS = (process.env.MODELS ?? 'gemini-3.6-flash,gemini-3.8-flash,gemini-helium').split(',');
const T2_MODELS = (process.env.T2_MODELS ?? 'gemini-3.6-flash,gemini-helium').split(',');

// 모델별 사용량 — 스트림 본문 끝의 usageMetadata(마지막 값이 누적)를 읽는다. 라우터 등 다른 모델 호출은 따로 쌓인다
type Usage = { prompt: number; out: number; think: number; calls: number };
let usage: Record<string, Usage> = {};
const origFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
    const reqUrl = typeof input === 'string' ? input : input?.url ?? '';
    if (process.env.FORCE_LEVEL && /models\/gemini-helium:/.test(reqUrl) && typeof init?.body === 'string') {
        const b = JSON.parse(init.body);
        const tc = b.generationConfig?.thinkingConfig;
        if (tc?.thinkingLevel) { tc.thinkingLevel = process.env.FORCE_LEVEL.toUpperCase(); init = { ...init, body: JSON.stringify(b) }; }
    }
    const res = await origFetch(input, init);
    const url = typeof input === 'string' ? input : input?.url ?? '';
    const m = url.match(/models\/([^:/?]+):(?:stream)?[gG]enerateContent/);
    if (m && res.ok) {
        const model = m[1];
        res.clone().text().then(body => {
            const last = (key: string) => { const all = [...body.matchAll(new RegExp(`"${key}":\\s*(\\d+)`, 'g'))]; return all.length ? Number(all[all.length - 1][1]) : 0; };
            const u = (usage[model] ??= { prompt: 0, out: 0, think: 0, calls: 0 });
            u.prompt += last('promptTokenCount'); u.out += last('candidatesTokenCount'); u.think += last('thoughtsTokenCount'); u.calls++;
        }).catch(() => {});
    }
    return res;
}) as typeof fetch;

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');
const { HumanMessage } = await import('@langchain/core/messages');

type Case = { id: string; q: string; expect?: (t: string) => boolean; card?: string };
const T1: Case[] = [
    { id: 'photo', q: '광합성의 명반응과 암반응 차이를 설명해줘' },
    { id: 'py', q: '파이썬에서 리스트 컴프리헨션과 map 의 차이는?' },
    { id: 'quad', q: '이차방정식 x^2-5x+6=0 의 근을 구해줘', expect: t => /2/.test(t) && /3/.test(t) },
    { id: 'tips', q: '회의록을 잘 요약하는 방법 5가지 알려줘' },
    { id: 'roseo', q: "'-로서'와 '-로써'의 차이를 예문으로 알려줘" },
    { id: 'news', q: '오늘 주요 경제 뉴스 3개 알려줘' },
    { id: 'nobel', q: '올해 노벨 물리학상 수상자와 업적은?' },
    // 2026년 최저임금 시급 10,320원(2025-07 최저임금위원회 의결) — 기억이 아니라 확정된 공시 값
    { id: 'wage', q: '2026년 한국 최저임금은 시급 얼마야?', expect: t => /10[,.]?320/.test(t) },
    { id: 'iphone', q: '최신 아이폰 모델과 출시일 알려줘' },
    { id: 'fx', q: '요즘 원달러 환율 얼마야?' },
];
const T2: Case[] = [
    { id: 'drug', q: '타이레놀 알려줘', card: 'drug' },
    { id: 'combo', q: '이부프로펜과 아세트아미노펜 같이 먹어도 돼?' },
    { id: 'weather', q: '서울 날씨 알려줘', card: 'weather' },
    { id: 'paper', q: 'CRISPR 유전자 편집 관련 최근 논문 찾아줘', card: 'paper' },
];

const rows: any[] = [];
const runTurn = async (c: Case, model: string, tag: string) => {
    usage = {};
    const t0 = Date.now();
    let ttft: number | null = null;
    const dispatch = createStreamDispatch((d: any) => { if (ttft === null && typeof d?.text === 'string' && d.text) ttft = Date.now() - t0; }, { timeZone: 'Asia/Seoul', lang: 'ko' });
    const st = dispatch.state;
    let err: string | null = null;
    try {
        const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
        const ev = await graph.streamEvents({
            messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })],
            webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
            model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '',
            activeCards: {}, cardContexts: {}, lastTurnSearched: false, lastTurnSourceLabels: [],
        } as any, { version: 'v2' });
        for await (const e of ev as any) dispatch.handle(e);
    } catch (e: any) { err = String(e?.status ?? e?.code ?? e?.name ?? 'ERR'); }
    await new Promise(r => setTimeout(r, 300)); // clone().text() 가 끝나게
    const total = Date.now() - t0;
    const text: string = st.fullAiResponse ?? '';
    const used = st.turn.model ?? '?';
    const u = usage[used] ?? { prompt: 0, out: 0, think: 0, calls: 0 };
    const cards = [...text.matchAll(/```json:(\w+)/g)].map(m => m[1]);
    const ok = err ? false : !text.trim() ? false : c.expect ? c.expect(text) : c.card ? cards.includes(c.card) : true;
    const row = { tag, id: c.id, model, used, intent: st.detectedIntent, search: !!st.turn.search, down: st.turn.downgradeBy ?? '', sources: st.allSources.length, ttft, total, len: text.length, cards, prompt: u.prompt, out: u.out, think: u.think, genCalls: u.calls, ok, err };
    rows.push(row);
    writeFileSync(join(outDir, `${tag}-${c.id}-${model}.md`), text);
    console.log(`${tag} ${c.id.padEnd(7)} ${model.padEnd(17)} used=${used}${row.down ? `(${row.down})` : ''} intent=${row.intent} search=${row.search ? 'Y' : '-'} src=${row.sources} ttft=${ttft ?? '-'}ms total=${total}ms in=${u.prompt} out=${u.out} think=${u.think} cards=${cards.join('+') || '-'} ${ok ? '✅' : '❌'}${err ? ` ERR ${err}` : ''}`);
};

const RUNS = Number(process.env.RUNS || 1);
const only = process.env.ONLY;
const picked = (c: Case) => !process.env.CASES || process.env.CASES.split(',').includes(c.id);
if (!only || only === 'T1') {
    for (const [i, c] of T1.entries()) {
        if (!picked(c)) continue;
        // 모델 순서를 문항마다 돌린다 — 앞뒤 호출의 시간대·캐시 편향을 흩는다
        const order = MODELS.map((_, k) => MODELS[(k + i) % MODELS.length]);
        for (let r = 0; r < RUNS; r++) for (const m of order) await runTurn(c, m, 'T1');
    }
}
if (!only || only === 'T2') {
    for (const [i, c] of T2.entries()) {
        if (!picked(c)) continue;
        const order = T2_MODELS.map((_, k) => T2_MODELS[(k + i) % T2_MODELS.length]);
        for (const m of order) await runTurn(c, m, 'T2');
    }
}

// 1월 이후 단가(100만 토큰당) — 3.6·3.8·Helium 같음
const IN = 1.5, OUT = 7.5;
const pct = (a: number[], p: number) => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
console.log('\n구성                 묶음  n  ok  TTFT p50/p90      전체 p50/p90      think 평균  입력 평균  1월~ 비용/턴');
for (const tag of ['T1', 'T2']) for (const m of [...new Set(rows.filter(r => r.tag === tag).map(r => r.model))]) {
    for (const kind of tag === 'T1' ? ['plain', 'search'] : ['all']) {
        const rs = rows.filter(r => r.tag === tag && r.model === m && (kind === 'all' || (kind === 'search') === r.search));
        if (!rs.length) continue;
        const cost = rs.reduce((a, r) => a + (r.prompt * IN + (r.out + r.think) * OUT) / 1e6, 0) / rs.length;
        console.log(`${m.padEnd(20)} ${tag}-${kind.padEnd(6)} ${String(rs.length).padStart(2)} ${String(rs.filter(r => r.ok).length).padStart(3)}  ${pct(rs.map(r => r.ttft), .5)}/${pct(rs.map(r => r.ttft), .9)}ms`.padEnd(70)
            + `${pct(rs.map(r => r.total), .5)}/${pct(rs.map(r => r.total), .9)}ms`.padEnd(18)
            + `${Math.round(rs.reduce((a, r) => a + r.think, 0) / rs.length)}`.padEnd(12)
            + `${Math.round(rs.reduce((a, r) => a + r.prompt, 0) / rs.length)}`.padEnd(11)
            + `$${cost.toFixed(4)}`);
    }
}
writeFileSync(join(outDir, 'rows.json'), JSON.stringify(rows, null, 1));
console.log(`\n원문·rows.json: ${outDir}`);
