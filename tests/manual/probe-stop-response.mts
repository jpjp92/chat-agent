/**
 * 응답 중지 실측 — `npx tsx tests/manual/probe-stop-response.mts [model ...]` (PLAN_STOP_RESPONSE_261218 §3)
 *
 * route.ts 처럼 요청을 턴 중지 신호·회원 키 등급으로 감싸고, 실제 그래프를 `streamEvents` 로 돌리다
 * 첫 글자가 나오고 1.5 s 뒤(글이 한 번에 오는 GPT 는 시작 8 s 뒤) 중지한다. 글은 route 처럼 stream-dispatch 로 받는다. 보는 것:
 *   - 중지 → 그래프가 멈추기까지 걸린 시간(짧아야 한다)
 *   - 중지 뒤에도 글이 더 오는지(중지 시점 글자 수 vs 끝난 뒤 글자 수)
 *   - 중지 뒤 재시도·폴백 로그가 없는지(콘솔의 [LangGraph]·[OpenAI] retry 줄)
 * 회원(유료) 키를 쓰는 수동 실측이라 `npm test` 에 넣지 않는다. 모델당 호출 1~2회(중간에 끊김), 합계 < $0.01.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

if (!process.env.__STOP_PROBE_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname, ...process.argv.slice(2)], {
        stdio: 'inherit', env: { ...process.env, __STOP_PROBE_CHILD: '1' },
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
const { runWithTurnSignal } = await import('../../server/turn-abort.js');
const { HumanMessage } = await import('@langchain/core/messages');
const { createStreamDispatch } = await import('../../server/agent/stream-dispatch.js');

const QUESTION = '조선 시대 과거 제도의 변천을 시기별로 아주 자세히, 적어도 3000자 이상 설명해줘.';
const models = process.argv.slice(2).length ? process.argv.slice(2) : ['gemini-3.6-flash', 'gpt-6-luna'];
const STOP_AFTER_FIRST_TEXT_MS = 1500;
const STOP_AT_LATEST_MS = Number(process.env.STOP_AT_LATEST_MS ?? 8000);

const rows: string[] = [];
for (const model of models) {
    const stop = new AbortController();
    let text = '';
    let firstAt = 0, stoppedAt = 0, textAtStop = 0;
    const started = Date.now();
    const doStop = () => { if (stop.signal.aborted) return; textAtStop = text.length; stoppedAt = Date.now(); stop.abort(); };
    const latest = setTimeout(doStop, STOP_AT_LATEST_MS);
    const sendEvent = (d: any) => {
        if (!d?.text) return;
        text += d.text;
        if (!firstAt) { firstAt = Date.now(); setTimeout(doStop, STOP_AFTER_FIRST_TEXT_MS); }
    };
    let outcome = 'done';
    await runWithKeyTier('paid-first', () => runWithTurnSignal(stop.signal, async () => {
        try {
            const dispatch = createStreamDispatch(sendEvent, { timeZone: 'Asia/Seoul', lang: 'ko' });
            const graph = compileAgentGraph(getSystemInstruction('Korean'), false, dispatch.trackingEvent, 'Korean');
            const events = await graph.streamEvents({
                messages: [new HumanMessage({ content: [{ type: 'text', text: QUESTION }] })],
                webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
                model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: {},
                lastTurnSearched: false, lastTurnSourceLabels: [],
            } as any, { version: 'v2', signal: stop.signal });
            for await (const ev of events) { if (stop.signal.aborted) { outcome = 'break'; break; } dispatch.handle(ev); }
        } catch (e: any) {
            outcome = stop.signal.aborted ? `throw(${e?.name})` : `error: ${e?.message?.slice(0, 80)}`;
        }
    }));
    const endedAt = Date.now();
    clearTimeout(latest);
    // 중지 뒤 늦게 오는 조각이 있는지 잠깐 더 본다
    await new Promise(r => setTimeout(r, 3000));
    const row = `| ${model} | ${firstAt ? firstAt - started : '-'} ms | ${stoppedAt ? endedAt - stoppedAt : '-'} ms | ${textAtStop} → ${text.length} | ${outcome} |`;
    rows.push(row);
    console.log(row);
}
console.log('\n| 모델 | 첫 글자 | 중지→멈춤 | 글자 수(중지 때→3 s 뒤) | 끝 |\n| --- | --- | --- | --- | --- |\n' + rows.join('\n'));
process.exit(0);
