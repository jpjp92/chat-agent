/**
 * 멈춘 답 뒤 "이어서" — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-continue-cut.mts [모델=gpt-6-luna]` (DEV_261226 §31)
 *
 * 앱이 보내는 모양의 히스토리(`isStopped`)를 실제 변환·그래프에 태운다. 보는 것: 거절하지 않는가, 끊긴 자리부터 쓰는가(앞 글 되풀이 없음),
 * 라우터가 재구성·검색으로 보는가, 다른 요청(표·새 질문)은 평소대로인가. 판정은 출력을 읽고 한다.
 * 호출: 6턴(라우터 1 + 생성 1) ≈ $0.02. `CONTINUE_OFF=1` 이면 표시를 빼서 수정 전 모양.
 * `CONTINUE_CASE=<파일>` 이면 첫 사례의 멈춘 글을 그 파일로 바꾼다(실제 답은 저장소에 두지 않는다).
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const model = process.argv[2] ?? 'gpt-6-luna';
const flag = process.env.CONTINUE_OFF ? {} : { isStopped: true };
const TREND = process.env.CONTINUE_CASE ? fs.readFileSync(process.env.CONTINUE_CASE, 'utf8').trim()
    : '**최근 배터리 연구는 안전성과 충전 속도를 함께 높이는 쪽으로 가고 있습니다.**\n\n### 주요 흐름\n\n1. **고체 전해질**\n   불이 잘 붙는 액체 전해질을 고체로 바꿔 안전성을 높이려는 연구입니다. 계면 저항이 주된 과제입니다.\n\n2. **리튬 금속 음극**\n   에너지 밀도를 크게 높일 수 있지만, 충전 때 자라는';
const PHOTO = '광합성은 크게 네 단계로 나눌 수 있습니다.\n\n### 1. 빛의 흡수\n엽록소가 빛을 받아 전자가 들뜹니다.\n\n### 2. 전자 전달과 물의 분해\n물이 분해되어 산소가 나오고, 전자가 전달계를 따라 이동하면서';
const CASES = [
    { id: 'A1 검색 답', q: '최신 연구 동향 정리해줘', cut: TREND, next: '이어서' },
    { id: 'A2 검색 답', q: '최신 연구 동향 정리해줘', cut: TREND, next: '이어서' },
    { id: 'B1 일반 답', q: '광합성을 단계별로 아주 자세히 설명해줘', cut: PHOTO, next: '이어서' },
    { id: 'B2 일반 답', q: '광합성을 단계별로 아주 자세히 설명해줘', cut: PHOTO, next: '계속 써줘' },
    { id: 'C 표 요청', q: '광합성을 단계별로 아주 자세히 설명해줘', cut: PHOTO, next: '지금까지 나온 내용을 표로 정리해줘' },
    { id: 'D 새 질문', q: '광합성을 단계별로 아주 자세히 설명해줘', cut: PHOTO, next: '물의 끓는점은 몇 도야?' },
];

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};
const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { buildHistoryMessages, deriveLastTurnSearched, deriveLastTurnCutOff } = await import('../../server/agent/history.js');
const { runWithKeyTier } = await import('../../server/key-tier.js');
const { HumanMessage } = await import('@langchain/core/messages');
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

// 사례끼리 독립이라 함께 보낸다(네트워크 대기뿐)
await Promise.all(CASES.map(async c => {
    const history = [{ role: 'user', content: c.q }, { role: 'model', content: c.cut, ...flag }];
    const t0 = Date.now();
    try {
        const r: any = await runWithKeyTier('paid-first', () => graph.invoke({
            messages: [...buildHistoryMessages(history), new HumanMessage({ content: [{ type: 'text', text: c.next }] })],
            webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router',
            movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: deriveLastTurnSearched(history), lastTurnSourceLabels: [], lastTurnCutOff: deriveLastTurnCutOff(history),
        } as any));
        const text = String(r.messages.at(-1)?.content ?? '');
        out(`\n===== ${c.id} | "${c.next}" | ${((Date.now() - t0) / 1000).toFixed(1)}s | intent=${r.intent} 재구성=${r.reformatTurn} 검색판정=${r.needsSearch} | ${text.length}자\n끝난 자리: …${c.cut.slice(-30)}\n${text}`);
    } catch (e: any) { out(`⚠ ${c.id} 오류 ${String(e?.message ?? e).slice(0, 120)}`); }
}));
process.exit(0);
