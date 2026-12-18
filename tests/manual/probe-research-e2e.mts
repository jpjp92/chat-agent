/**
 * 연구 질문 목적 분류·검색 경로 2차 종단(E2E) 실측
 * 실행: `TIER1=1 ./node_modules/.bin/tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-research-e2e.mts [모델목록]`
 *
 * - 호출 수 공식: 5건 × 2모델(gpt-6-luna, gemini-3.8-flash) × 1회 = 10턴 (약 $0.075)
 * - 실제 앱과 동일한 compileAgentGraph()로 라우터 → 웹 검색/arXiv 도구 → 최종 답변·출처·카드까지 검증한다.
 */
import fs from 'node:fs';

for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('=');
        const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}

if (process.env.TIER1 !== '1') {
    console.error('❌ TIER1=1 로 실행해야 합니다(회원 키 전용)');
    process.exit(1);
}
const gemKey = process.env.API_KEY_TIER1;
const oaiKey = process.env.OPENAI_API_KEY_TIER1;
if (!gemKey || !oaiKey) {
    console.error('❌ API_KEY_TIER1 또는 OPENAI_API_KEY_TIER1 이 없습니다');
    process.exit(1);
}
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = gemKey;
process.env.OPENAI_API_KEY = oaiKey;
process.env.CHAT_TRACING = 'false';

const { HumanMessage } = await import('@langchain/core/messages');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { getSystemInstruction } = await import('../../server/agent/prompt.js');

const MODELS = (process.argv[2] || 'gpt-6-luna,gemini-3.8-flash').split(',').map(s => s.trim()).filter(Boolean);
const SHOW = process.env.E2E_SHOW === '1';

type E2ECase = {
    id: string;
    q: string;
    wantIntent: string;
    wantGoal: string;
    wantSources: boolean;
    wantPaperCard: boolean;
};

const CASES: E2ECase[] = [
    { id: 'G1-1', q: '국내 연구팀이 발표한 카고민 설명해줘', wantIntent: 'general', wantGoal: 'identify', wantSources: true, wantPaperCard: false },
    { id: 'G2-2', q: '최근 네이처에 실린 국내 연구팀 암 치료 신물질이 뭐야?', wantIntent: 'general', wantGoal: 'identify', wantSources: true, wantPaperCard: false },
    { id: 'G4-1', q: '카고민으로 상온 양자컴퓨터가 가능해졌다는 게 맞아?', wantIntent: 'general', wantGoal: 'verify', wantSources: true, wantPaperCard: false },
    { id: 'G5-1', q: '카고민 관련 주요 논문과 연구 경향 찾아줘', wantIntent: 'arxiv_search', wantGoal: 'literature', wantSources: false, wantPaperCard: true },
    { id: 'G6-1', q: '카고메 격자의 원리를 설명해줘', wantIntent: 'general', wantGoal: 'concept', wantSources: false, wantPaperCard: false },
];

// 운영(route.ts)처럼 기본 지시를 넘긴다 — 인자 없이 만들면 생성기가 기본 지시 없이 돈다
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, undefined, 'Korean');
console.log(`\n연구 검색 2차 종단 실측 · 모델=${MODELS.join(', ')} · ${CASES.length}건 × ${MODELS.length}모델 = ${CASES.length * MODELS.length}턴\n`);

const extractText = (content: unknown): string => {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).join('');
    return '';
};

const domainsOf = (sources: any[]): string[] => {
    const out: string[] = [];
    for (const s of sources ?? []) {
        try {
            const h = new URL(s.uri).hostname;
            out.push(h.endsWith('vertexaisearch.cloud.google.com') && s.title ? s.title : h);
        } catch {
            if (s?.title) out.push(String(s.title));
        }
    }
    return [...new Set(out)].slice(0, 4);
};

let pass = 0, fail = 0, errs = 0;

for (const model of MODELS) {
    console.log(`── 모델: ${model} ──`);
    for (const c of CASES) {
        const t0 = Date.now();
        try {
            const result: any = await graph.invoke({
                messages: [new HumanMessage(c.q)],
                model,
                language: 'ko',
                userTier: 'member',
                timeZone: 'Asia/Seoul',
            } as any);
            const ms = Date.now() - t0;
            const lastMsg = result.messages?.[result.messages.length - 1];
            const text = extractText(lastMsg?.content);
            const sources: any[] = Array.isArray(result.groundingSources) ? result.groundingSources : [];
            const hasPaperCard = /```json\s*:\s*paper/i.test(text);
            const intentOk = result.intent === c.wantIntent;
            const goalOk = result.researchGoal === c.wantGoal;
            const srcOk = c.wantSources ? sources.length > 0 : (c.id === 'G6-1' ? sources.length === 0 : true);
            const cardOk = hasPaperCard === c.wantPaperCard;
            const ok = intentOk && goalOk && srcOk && cardOk && text.length >= 40;
            ok ? pass++ : fail++;
            const doms = domainsOf(sources).join(', ') || '-';
            console.log(
                `  ${ok ? '✅' : '❌'} ${c.id} | intent=${result.intent}(${result.intentFrom}) goal=${result.researchGoal} search=${result.needsSearch} | src=${sources.length}[${doms}] paperCard=${hasPaperCard} | len=${text.length} | ${ms}ms`,
            );
            if (!ok || SHOW) {
                console.log(`     요약: ${text.replace(/\s+/g, ' ').slice(0, 180)}`);
            }
        } catch (e: any) {
            errs++;
            console.log(`  💥 ${c.id} ERR(${e?.name || 'Error'}) · ${Date.now() - t0}ms`);
        }
    }
}

console.log(`\n결과: 통과 ${pass} · 실패 ${fail} · 오류 ${errs} (총 ${CASES.length * MODELS.length}턴)`);
