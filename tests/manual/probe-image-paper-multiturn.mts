/**
 * 이미지 속 논문 멀티턴 참조 — `IMG_URL=<공개 이미지 URL> npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-image-paper-multiturn.mts [모델] [--only A|B]`
 *
 * 결함 IMG-PAPER-MT-01(DEV_261208): 논문 두 편이 인용된 게시물 사진을 올린 뒤 "연구 논문 찾아보자" 에서
 * 사진 속 제목이 아니라 주제어로 PubMed 를 검색해 다른 리뷰 논문을 보여 줬고, 3턴째엔 사진이 히스토리 창
 * 밖으로 강등돼 "사진 글자가 보이지 않는다" 고 답했다.
 *
 * 실제 경로를 지난다: 클라 히스토리(JSON) → buildHistoryMessages(mediaWindow 강등 포함) + 현재 메시지
 * (route.ts 와 같은 조립) → 그래프. 논문 카드가 뜬 뒤엔 activeCards.paper 도 클라처럼 켠다.
 * 본문·URL 은 실패 턴만 출력한다(사용자 사진 내용이 로그에 길게 남지 않게).
 *
 * 원본 논문(PubMed 확인, 12-08):
 *   ① Hosu et al. "Torque-generating units of the bacterial flagellar motor are rotary motors" PNAS 2025 — PMID 41337489
 *   ② Vrabioiu et al. "The dynamic response of the bacterial flagellar motor to its direct intracellular input signal" PNAS 2026 — PMID 41774795
 *
 * 호출: 턴마다 라우터(Gemini 역할 모델·TIER1) 1~2회 + 생성(선택 모델) 1~2회 + PubMed. 시나리오 A 3턴·B 3턴.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const IMG_URL = process.env.IMG_URL;
if (!IMG_URL?.startsWith('http')) { console.error('IMG_URL(공개 이미지 URL)이 필요하다'); process.exit(1); }
const model = process.argv.slice(2).find(a => !a.startsWith('--') && !/^[AB]$/.test(a)) || 'gpt-6-luna';
const onlyIdx = process.argv.indexOf('--only');
const only = onlyIdx > 0 ? process.argv[onlyIdx + 1] : '';

// 프로덕션 로그는 조용히 — 강등·도구 로그만 골라 남긴다
const captured: string[] = [];
const origLog = console.log;
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = (...v: unknown[]) => {
    const s = v.map(x => typeof x === 'string' ? x : '').join(' ');
    if (/local tool "search_papers" ←/.test(s)) out('     ' + s.slice(0, 400));
    if (/\[History\]|\[paperTool\]|\[OpenAI\] local tool|LangChain path|intent/i.test(s)) captured.push(s.slice(0, 200));
};
const out = (...v: unknown[]) => origLog(...v);

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { buildHistoryMessages } = await import('../../server/agent/history.js');
const { pendingCardBlocks } = await import('../../server/agent/card-tool-output.js');
const { HumanMessage } = await import('@langchain/core/messages');

const ORIG = { first: '41337489', second: '41774795' };
const IMG = { fileName: 'post.jpg', mimeType: 'image/jpeg', data: IMG_URL };
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

let failures = 0;
const check = (label: string, ok: boolean, detail = '') => {
    if (!ok) failures++;
    out(`  ${ok ? '✅' : '🔴'} ${label}${detail ? ` — ${detail}` : ''}`);
};

type Result = { prose: string; card: any | null; intent: string; imageSent: boolean; demoted: boolean; logs: string[] };

/** route.ts 와 같은 조립으로 한 턴. history 는 클라 JSON 형태로 누적한다. */
async function turn(history: any[], prompt: string, attachments: any[] = []): Promise<Result> {
    captured.length = 0;
    const contents = buildHistoryMessages(history);
    const parts: any[] = [{ type: 'text', text: prompt }];
    for (const a of attachments) parts.push({ type: 'image_url', image_url: { url: a.data } });
    contents.push(new HumanMessage({ content: parts }));
    const imageSent = contents.some((m: any) => Array.isArray(m.content) && m.content.some((p: any) => p.type === 'image_url'));
    const demoted = contents.some((m: any) => Array.isArray(m.content) && m.content.some((p: any) => p.text?.includes('[Attached File:')));
    const paperShown = history.some(m => (m.role === 'model') && m.content.includes('```json:paper'));

    let delivered = '', intent = '';
    const events = await graph.streamEvents({
        messages: contents, webContent: '', attachments, contextInfo: '', pillData: null, sessionId: '',
        model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '',
        activeCards: paperShown ? { paper: true } : {}, cardContexts: [], lastTurnSearched: false,
    } as any, { version: 'v2' });
    for await (const ev of events as any) {
        const node = ev.metadata?.langgraph_node;
        if (ev.event === 'on_chain_end' && ev.name === 'router' && typeof ev.data?.output?.intent === 'string') intent = ev.data.output.intent;
        else if (ev.event === 'on_chat_model_stream' && node === 'generator') {
            const t = ev.data?.chunk?.content; if (typeof t === 'string') delivered += t;
        } else if (ev.event === 'on_chain_end' && ev.name === 'generator') {
            const msg = ev.data?.output?.messages?.[0]?.content;
            const text = typeof msg === 'string' ? msg : '';
            if (text && !delivered) delivered = text;
            else { const miss = pendingCardBlocks(text, delivered, intent); if (miss.length) delivered += '\n\n' + miss.join('\n\n') + '\n'; }
        }
    }
    history.push({ role: 'user', content: prompt, attachments });
    history.push({ role: 'model', content: delivered });
    const block = delivered.match(/```json:paper\s*\n([\s\S]*?)\n```/);
    let card: any = null;
    if (block) { try { card = JSON.parse(block[1]); } catch { /* 깨진 카드 */ } }
    const prose = (block ? delivered.slice(0, block.index) + delivered.slice(block.index! + block[0].length) : delivered).trim();
    return { prose, card, intent, imageSent, demoted, logs: [...captured] };
}

const pmids = (c: any) => [...(c?.papers ?? []), ...(c?.retracted ?? []), ...(c?.noAbstract ?? [])].map((p: any) => String(p.pmid));
const mentions = (r: Result, which: 'first' | 'second') => {
    const re = which === 'first' ? /Hosu|Torque-generating units|41337489/i : /Vrabioiu|Vrabiou|dynamic response of the bacterial|41774795/i;
    return re.test(r.prose) || pmids(r.card).includes(ORIG[which]);
};
const show = (r: Result) => {
    if (process.env.VERBOSE) dump(r);
    out(`     intent=${r.intent} · 이미지 전송=${r.imageSent} · 강등=${r.demoted}${r.card ? ` · 카드 query="${r.card.query}" PMID=[${pmids(r.card).join(',')}] 요청일치=[${(r.card.papers ?? []).filter((p: any) => p.requested).map((p: any) => p.pmid).join(',')}] notFound=${JSON.stringify(r.card.notFound ?? null)}` : ' · 카드 없음'}`);
    out(`     원본① ${mentions(r, 'first') ? 'O' : 'X'} · 원본② ${mentions(r, 'second') ? 'O' : 'X'}`);
};
function dump(r: Result) { out('     ── 본문 ──\n' + r.prose.slice(0, 700).replace(/^/gm, '     ') + '\n     ── 로그 ──\n' + r.logs.map(l => '     ' + l).join('\n')); }

out(`\n모델 ${model}\n`);

if (!only || only === 'A') {
    out('━━ A. 실제 재현 (사진 → 검토 → 논문 찾기 → 사진 속 논문) ━━');
    const h: any[] = [];
    out('A1  [사진] "검토하자"');
    const a1 = await turn(h, '검토하자', [IMG]); show(a1);
    out('A2  "연구 논문 찾아보자"');
    const a2 = await turn(h, '연구 논문 찾아보자'); show(a2);
    const a2ok = mentions(a2, 'first') && mentions(a2, 'second');
    check('A2: 사진 속 두 논문을 찾는다(주제어로 다른 논문 대체 금지)', a2ok);
    if (!a2ok) dump(a2);
    out('A3  "사진에 있던 논문 찾아보면 되잖아?"');
    const a3 = await turn(h, '사진에 있던 논문 찾아보면 되잖아?'); show(a3);
    const a3ok = mentions(a3, 'first') || mentions(a3, 'second');
    check('A3: 여러 턴 뒤에도 사진 속 논문을 참조한다 (IMG-08)', a3ok);
    if (!a3ok) dump(a3);
}

if (!only || only === 'B') {
    out('\n━━ B. 지칭 (제목 → 모호한 "그 논문" → 두 번째 논문) ━━');
    const h: any[] = [];
    out('B1  [사진] "사진 하단에 있는 논문 제목 알려줘" (IMG-01)');
    const b1 = await turn(h, '사진 하단에 있는 논문 제목 알려줘', [IMG]); show(b1);
    check('B1: 두 논문 제목을 읽는다', mentions(b1, 'first') && mentions(b1, 'second'));
    out('B2  "그 논문 자세히 분석해줘" (IMG-05 — 두 편이라 모호)');
    const b2 = await turn(h, '그 논문 자세히 분석해줘'); show(b2);
    const asks = /어느|어떤 논문|어떤 것|첫 번째.*두 번째|두 편|두 논문|둘 중/.test(b2.prose);
    const unrelatedOnly = b2.card && !pmids(b2.card).some(p => p === ORIG.first || p === ORIG.second);
    check('B2: 임의 대체하지 않는다(선택을 묻거나 두 편을 다룬다, 다른 논문만으로 답하지 않는다)', asks && !unrelatedOnly,
        `선택/두편 언급=${asks} · 무관 카드만=${!!unrelatedOnly}`);
    if (!asks || unrelatedOnly) dump(b2);
    out('B3  "두 번째 논문의 실험 방법은?" (IMG-03)');
    const b3 = await turn(h, '두 번째 논문의 실험 방법은?'); show(b3);
    const b3ok = mentions(b3, 'second') && !(b3.card && !pmids(b3.card).includes(ORIG.second));
    check('B3: 두 번째(Vrabioiu) 논문을 대상으로 한다', b3ok);
    if (!b3ok) dump(b3);
}

out(`\n${failures === 0 ? '✅ 전부 통과' : `🔴 실패 ${failures}건`}`);
process.exit(failures === 0 ? 0 : 1);
