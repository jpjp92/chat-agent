/**
 * 끊긴 답 표시 — 공급자 종료 표시 → [turn]·화면·저장(server/agent/cut-off.ts, DEV_261224 §20). 네트워크 없음.
 * 실행: npx tsx tests/test-cut-off.mts
 */
import { readFileSync } from 'node:fs';
import { HumanMessage } from '@langchain/core/messages';
import { geminiCutOff, openAICutOff } from '../server/agent/cut-off';
import { generateOpenAIChat } from '../server/openai/chat';
import { createStreamDispatch } from '../server/agent/stream-dispatch';
import { buildTurnLog } from '../server/agent/turn-log';
import { withOptionalColumns } from '../server/chat-message-save';
import { deriveLastTurnCutOff } from '../server/agent/history';
import { assemblePrompt } from '../server/agent/prompt-assembly';
import { buildCutOffRules } from '../server/agent/cut-off-rules';
import { buildReformatRules } from '../server/agent/reformat-rules';

let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` → ${JSON.stringify(detail)}`}`); if (!ok) fail++; };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

check('Gemini 길이·정책', geminiCutOff('MAX_TOKENS') === 'length' && geminiCutOff('SAFETY') === 'filter' && geminiCutOff('RECITATION') === 'filter');
check('Gemini 정상 종료·값 없음은 끊김이 아니다', [undefined, 'STOP', 'MALFORMED_FUNCTION_CALL', 1].every(v => geminiCutOff(v) === undefined));
check('OpenAI 길이·정책·까닭 모름', openAICutOff({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }) === 'length'
    && openAICutOff({ status: 'incomplete', incomplete_details: { reason: 'content_filter' } }) === 'filter' && openAICutOff({ status: 'incomplete' }) === 'stream');
check('OpenAI 완성은 끊김이 아니다', openAICutOff({ status: 'completed' }) === undefined && openAICutOff({}) === undefined);

// 실제 GPT 호출 함수로 — 응답만 가짜
const sse = (...events: object[]) => events.map(e => `data: ${JSON.stringify(e)}\n\n`).join('');
const message = (text: string) => [{ type: 'message', content: [{ type: 'output_text', text }] }];
const ask = (body: string) => generateOpenAIChat({
    model: 'gpt-6-luna', apiKey: 'k', instructions: 't', messages: [new HumanMessage('질문')], useWebSearch: false, maxOutputTokens: 64, onTextDelta: () => {},
    fetchImpl: (async () => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })) as typeof fetch,
});
const delta = { type: 'response.output_text.delta', delta: '앞부분' };
const long = await ask(sse(delta, { type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: message('앞부분') } }));
check('길이 한도로 잘린 GPT 답 — 글은 남고 표시가 붙는다', long.text === '앞부분' && long.cutOff === 'length', long);
const dropped = await ask(sse(delta));
check('스트림이 끊긴 GPT 답', dropped.text === '앞부분' && dropped.cutOff === 'stream', dropped);
const whole = await ask(sse(delta, { type: 'response.completed', response: { status: 'completed', output: message('앞부분') } }));
check('끝까지 온 GPT 답에는 표시가 없다', whole.cutOff === undefined, whole);

// 디스패치 — 화면으로 바로 새지 않고 상태에만, 뒤 값이 앞 값을 지운다
const frames: unknown[] = [];
const d = createStreamDispatch(f => { frames.push(f); });
d.trackingEvent({ turnMeta: { cutOff: 'length' } });
check('턴 정보에만 담긴다', d.state.turn.cutOff === 'length' && frames.length === 0);
d.trackingEvent({ turnMeta: { cutOff: undefined } });
check('다시 불러 끝까지 오면 지워진다', d.state.turn.cutOff === undefined);

const log = (i: object) => JSON.parse(buildTurnLog(i).slice('[turn] '.length));
check('[turn] outcome 과 까닭', log({ outcome: 'cut_off', cutOff: 'length' }).outcome === 'cut_off' && log({ outcome: 'cut_off', cutOff: 'length' }).cutOff === 'length');
check('[turn] 밖의 값은 other, 정상 턴엔 칸이 없다', log({ outcome: 'cut_off', cutOff: 'x\n[turn]' }).cutOff === 'other' && !('cutOff' in log({ outcome: 'ok', cutOff: 'length' })));

// 저장 — 열이 아직 없는 DB
const run = async (row: Record<string, unknown>, codes: (string | null)[]) => {
    const sent: Record<string, unknown>[] = [];
    const res = await withOptionalColumns(async r => { sent.push(r); const code = codes[sent.length - 1]; return { error: code ? { code } : null }; })(row);
    return { sent, ok: !res.error };
};
const missing = await run({ content: '답', end_state: 'length' }, ['PGRST204', null]);
check('🔴 end_state 열이 없어도 답은 저장된다', missing.ok && missing.sent.length === 2 && !('end_state' in missing.sent[1]) && missing.sent[1].content === '답', missing);
const present = await run({ content: '답', end_state: 'length' }, [null]);
check('열이 있으면 한 번에', present.ok && present.sent.length === 1);
check('다른 오류는 다시 보내지 않는다(두 번 저장 방지)', (await run({ content: '답', end_state: 'length' }, ['23505', null])).sent.length === 1 && (await run({ content: '답' }, ['PGRST204', null])).sent.length === 1);

// 배선
const route = read('../app/api/chat/route.ts');
check('글을 다 보낸 뒤, done 앞에 알린다', route.indexOf('sendEvent({ cutOff })') > route.indexOf('for await (const event of streamEvents)') && route.indexOf('sendEvent({ cutOff })') < route.indexOf('sendEvent({ done: true });\n\n        // Gemini'));
check('🔴 조회는 end_state 열이 없어도 열린다', /\.select\('\*'\)\s*\.eq\('session_id', session_id\)/.test(read('../app/api/sessions/route.ts')));
check('다시 연 대화에도 표시', /isCutOff: message\.end_state \? true/.test(read('../src/hooks/useChatSessions.ts')));
const chat = read('../components/ChatMessage.tsx');
check('안내는 네 언어', (chat.match(/cutOff: '/g) ?? []).length === 4 && chat.includes('{t.cutOff}'));
const gen = read('../server/agent/nodes/generator.ts');
check('Gemini 호출은 모두 종료 사유를 남긴다', (gen.match(/await traceGemini\(/g) ?? []).length === 1 && !/sendEvent\(\{ cutOff/.test(gen));

// "이어서" — 멈춘 답이라는 사실이 모델까지 간다(DEV_261226 §31)
const user = { role: 'user', content: '질문' };
check('■ 로 멈춘 답·다시 연 끊긴 답', deriveLastTurnCutOff([user, { role: 'model', content: '반쪽', isStopped: true }]) && deriveLastTurnCutOff([user, { role: 'model', content: '반쪽', isCutOff: true }]));
check('끝난 답·그 앞의 멈춘 답·글 없이 멈춘 답은 아니다', !deriveLastTurnCutOff([]) && !deriveLastTurnCutOff([user, { role: 'model', content: '끝' }])
    && !deriveLastTurnCutOff([{ role: 'model', content: '반쪽', isStopped: true }, user, { role: 'model', content: '끝' }]) && !deriveLastTurnCutOff([user, { role: 'model', content: '', isStopped: true }]));
const assembled = (lastTurnCutOff: boolean) => assemblePrompt({
    base: '', langName: 'Korean', latestUserText: '이어서', now: new Date('2026-12-26T14:20:00Z'), tz: 'Asia/Seoul', currentDateStr: '', cardEntity: null as never, hospitalStatus: null,
    state: {
        intent: 'general', messages: [new HumanMessage('이어서')], webContent: '', contextInfo: '', needsSearch: false, cardFollowup: '', cardContexts: {}, paperFollowup: false, reformatTurn: true,
        movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false, lastTurnSearched: false, lastTurnSourceLabels: [], lastTurnCutOff,
    },
});
check('🔴 재구성 규칙 뒤에 이어 쓰기 규칙이 붙는다', assembled(true).indexOf(buildCutOffRules()) > assembled(true).indexOf(buildReformatRules()) && assembled(true).includes(buildReformatRules()));
check('끝난 답 뒤엔 붙지 않는다', !assembled(false).includes(buildCutOffRules()));
check('요청 처리에서 값을 넘긴다', /lastTurnCutOff: deriveLastTurnCutOff\(history\)/.test(route));
check('앱이 표시를 히스토리에 실어 보낸다', /return \{\s*\.\.\.msg,/.test(read('../services/geminiService.ts')));

console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과');
process.exit(fail ? 1 : 0);
