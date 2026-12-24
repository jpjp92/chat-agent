/**
 * GPT 답 스트리밍 — `npx tsx tests/test-openai-stream.mts`
 *
 * ① SSE 읽기(`readResponseStream`): 조각 순서·조각 경계에 걸린 이벤트·CRLF·완성 응답·오류·조각 뒤 끊김은 나간 만큼
 * ② `generateOpenAIChat`: onTextDelta 가 있을 때만 stream, 함수 도구가 있으면 followup 만 stream, 완성본은 인용 정리 그대로
 * ③ 디스패치: 조각은 미리보기로, generator 끝 완성본이 다를 때만 replaceText, 같으면 안 보냄, 미리보기 뒤 상태 표시 안 함
 * ④ 배선: generator·route(중지 때 미리보기 저장)·클라이언트(replaceText = 바꿔 끼우기)
 * (docs/plans/models/PLAN_STREAMING_ANSWER_261221.md)
 */
import fs from 'node:fs';
import path from 'node:path';
import { HumanMessage } from '@langchain/core/messages';
import { generateOpenAIChat, readResponseStream, OpenAIChatError } from '../server/openai/chat.js';
import { createStreamDispatch } from '../server/agent/stream-dispatch.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
    if (ok) pass++; else fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${ok || got === undefined ? '' : `  → ${JSON.stringify(got)}`}`);
};

const enc = new TextEncoder();
const sse = (ev: object) => `event: ${(ev as any).type}\ndata: ${JSON.stringify(ev)}\n\n`;
const delta = (d: string) => sse({ type: 'response.output_text.delta', delta: d });
const completed = (text: string, extra: object = {}) => sse({ type: 'response.completed', response: {
    status: 'completed', usage: { input_tokens: 1, output_tokens: 2 },
    output: [{ type: 'message', content: [{ type: 'output_text', text, annotations: [] }] }], ...extra } });
/** 문자열 조각들을 그대로 바이트 스트림으로(조각 경계를 일부러 이벤트 한가운데에 둘 수 있다) */
const streamOf = (chunks: string[], failAfter = false) => {
    let i = 0;
    // 읽을 때마다 한 조각 — 다 준 뒤에 끊는다(start 에서 error 를 걸면 쌓인 조각이 버려진다)
    return new ReadableStream<Uint8Array>({
        pull(c) {
            if (i < chunks.length) c.enqueue(enc.encode(chunks[i++]));
            else if (failAfter) c.error(new Error('socket hang up'));
            else c.close();
        },
    });
};

// ── ① SSE 읽기 ───────────────────────────────────────────────
{
    const got: string[] = [];
    const whole = delta('안녕') + delta('하세요') + completed('안녕하세요');
    // 이벤트 한가운데를 자른 조각 + CRLF 섞기
    const parts = [whole.slice(0, 17), whole.slice(17, 60).replace(/\n\n/, '\r\n\r\n'), whole.slice(60)];
    const json = await readResponseStream(streamOf(parts), d => got.push(d));
    check('조각 순서 그대로(이벤트가 청크 경계에 걸려도)', got.join('') === '안녕하세요' && got.length === 2, got);
    check('완성 응답 = response.completed 의 response', json.status === 'completed' && Array.isArray(json.output), json);
}
{
    const got: string[] = [];
    const json = await readResponseStream(streamOf([sse({ type: 'response.created' }), 'data: [DONE]\n\n', delta('a'), completed('a')]), d => got.push(d));
    check('모르는 이벤트·[DONE] 은 건너뜀', got.join('') === 'a' && json.status === 'completed');
}
{
    let err: unknown;
    try { await readResponseStream(streamOf([sse({ type: 'response.failed', response: { error: { message: 'boom', code: 'server_error' } } })]), () => {}); }
    catch (e) { err = e; }
    check('조각 전 실패 → OpenAIChatError(500, 재시도 대상)', err instanceof OpenAIChatError && (err as OpenAIChatError).status === 500, String(err));
}
{
    const got: string[] = [];
    const json = await readResponseStream(streamOf([delta('부분 '), delta('답')], true), d => got.push(d));
    check('조각 뒤 끊김 → 나간 만큼을 답으로(다시 보내지 않음)', json.partial === true && json.output_text === '부분 답', json);
}
{
    const json = await readResponseStream(streamOf([delta('끝 이벤트 없음')]), () => {});
    check('완성 이벤트 없이 끝나도 나간 글은 답으로', json.partial === true && json.output_text === '끝 이벤트 없음');
    let err: unknown;
    try { await readResponseStream(streamOf([sse({ type: 'response.created' })]), () => {}); } catch (e) { err = e; }
    check('아무 글 없이 끝나면 오류', err instanceof OpenAIChatError && (err as OpenAIChatError).code === 'stream_ended', String(err));
}

// ── ② generateOpenAIChat ──────────────────────────────────────
const sseResponse = (body: string) => new Response(streamOf([body]), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
{
    const bodies: any[] = []; const got: string[] = [];
    const r = await generateOpenAIChat({
        model: 'gpt-5.4-mini', apiKey: 'k', instructions: 't', messages: [new HumanMessage('질문')], useWebSearch: false, maxOutputTokens: 64,
        onTextDelta: d => got.push(d),
        fetchImpl: (async (_u: RequestInfo | URL, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); return sseResponse(delta('스트') + delta('림') + completed('스트림')); }) as typeof fetch,
    });
    check('onTextDelta 있으면 stream: true 로 보냄', bodies[0]?.stream === true, bodies[0]);
    check('조각을 받는 대로 넘김 · 결과는 완성본', got.join('') === '스트림' && r.text === '스트림', { got, text: r.text });
}
{
    const bodies: any[] = [];
    await generateOpenAIChat({
        model: 'gpt-5.4-mini', apiKey: 'k', instructions: 't', messages: [new HumanMessage('질문')], useWebSearch: false, maxOutputTokens: 64,
        fetchImpl: (async (_u: RequestInfo | URL, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body)));
            return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'x' }] }] }), { status: 200 }); }) as typeof fetch,
    });
    check('onTextDelta 없으면(내부 호출) 지금처럼 비스트리밍', bodies[0]?.stream === undefined, bodies[0]);
}
{
    const bodies: any[] = []; const got: string[] = [];
    const tool = {
        intent: 'drug_info', name: 'search_drug_info', description: '약품 조회',
        parameters: { type: 'object', properties: { drug_name: { type: 'string' } }, required: ['drug_name'], additionalProperties: false },
        resultMode: 'synthesize' as const, execute: async () => '[DRUG_DATA]\n근거',
    };
    const r = await generateOpenAIChat({
        model: 'gpt-5.4-mini', apiKey: 'k', instructions: 't', messages: [new HumanMessage('타이레놀')], useWebSearch: false, maxOutputTokens: 64,
        functionTool: tool as any, onTextDelta: d => got.push(d),
        fetchImpl: (async (_u: RequestInfo | URL, init?: RequestInit) => {
            const b = JSON.parse(String(init?.body)); bodies.push(b);
            if (bodies.length === 1) return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'function_call', name: 'search_drug_info', call_id: 'c1', arguments: '{"drug_name":"타이레놀"}' }] }), { status: 200 });
            return sseResponse(delta('해열') + delta('진통제') + completed('해열진통제'));
        }) as typeof fetch,
    });
    check('함수 도구: initial 은 비스트리밍(도구 호출만), followup 만 stream', bodies[0]?.stream === undefined && bodies[1]?.stream === true, bodies.map(b => b.stream));
    check('함수 도구: followup 조각이 흐르고 결과는 완성본', got.join('') === '해열진통제' && r.text === '해열진통제', { got, text: r.text });
}
{
    let calls = 0;
    const r = await generateOpenAIChat({
        model: 'gpt-5.4-mini', apiKey: 'k', instructions: 't', messages: [new HumanMessage('q')], useWebSearch: false, maxOutputTokens: 64,
        retryDelaysMs: [0, 0], onTextDelta: () => {},
        fetchImpl: (async () => { calls++; return calls === 1
            ? sseResponse(sse({ type: 'error', message: 'overloaded' }))
            : sseResponse(delta('ok') + completed('ok')); }) as typeof fetch,
    });
    check('조각 전 스트림 오류는 다시 보냄', calls === 2 && r.text === 'ok', { calls, text: r.text });
}

// ── ③ 디스패치 ────────────────────────────────────────────────
const genEnd = (text: string) => ({ event: 'on_chain_end', name: 'generator', data: { output: { provider: 'openai', messages: [{ content: text }] } } });
{
    const frames: any[] = [];
    const d = createStreamDispatch(f => frames.push(f));
    d.trackingEvent({ textDelta: '같은 ' }); d.trackingEvent({ textDelta: '답' });
    d.handle(genEnd('같은 답'));
    check('조각은 text 로 바로 나감', frames.filter(f => f.text).map(f => f.text).join('') === '같은 답', frames);
    check('완성본이 같으면 replaceText 안 보냄', !frames.some(f => 'replaceText' in f), frames);
    check('저장할 본문 = 완성본, 미리보기 비움', d.state.fullAiResponse === '같은 답' && d.state.previewText === '');
}
{
    const frames: any[] = [];
    const d = createStreamDispatch(f => frames.push(f));
    d.trackingEvent({ textDelta: '서울은 맑음 ([kma.go.kr](https://kma.go.kr))' });
    d.handle(genEnd('서울은 맑음 [1](https://kma.go.kr)'));
    const rep = frames.find(f => 'replaceText' in f);
    check('완성본이 다르면(인용 번호 정리) replaceText 로 바꿔 끼움', rep?.replaceText === '서울은 맑음 [1](https://kma.go.kr)', frames);
    check('완성본을 text 로 한 번 더 보내지 않음(중복 방지)', frames.filter(f => f.text).length === 1, frames);
}
{
    const frames: any[] = [];
    const d = createStreamDispatch(f => frames.push(f));
    d.trackingEvent({ textDelta: '시작' });
    d.handle({ event: 'on_chain_end', name: 'router', data: { output: { intent: 'drug_info' } } });
    check('미리보기가 나간 뒤엔 진행 상태(lookup) 표시 안 함', !frames.some(f => f.status), frames);
}
{
    const frames: any[] = [];
    const d = createStreamDispatch(f => frames.push(f));
    d.trackingEvent({ textDelta: '```json:smiles\n{"smiles":"CCCCCCCC' });
    d.handle(genEnd(''));
    check('완성본이 비면(깨진 블록 제거 등) 미리보기를 지움', frames.some(f => f.replaceText === '') && d.state.fullAiResponse === '', frames);
}

// ── ④ 배선 ────────────────────────────────────────────────────
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
check('generator 가 onTextDelta → textDelta 이벤트', /onTextDelta: sendEvent \? \(delta: string\) => sendEvent\(\{ textDelta: delta \}\)/.test(read('server/agent/nodes/generator.ts')));
const route = read('app/api/chat/route.ts');
check('route: 중지 때 완성본이 없으면 미리보기 저장', /saveStopped\(st\.fullAiResponse \|\| st\.previewText,/.test(route) && /turnState\?\.fullAiResponse \|\| turnState\?\.previewText/.test(route));
check('route: firstTextMs 를 첫 text 프레임에서', /if \(firstTextMs === undefined && typeof data\?\.text === 'string' && data\.text\) firstTextMs = Date\.now\(\) - turnStartedAt;/.test(route));
check('클라이언트: replaceText = 바꿔 끼우기(onChunk reset)', /typeof data\.replaceText === 'string'\) \{ onChunk\(data\.replaceText, true\)/.test(read('services/geminiService.ts')));
check('내부 호출(날씨 보충·약 웹 검색)은 onTextDelta 안 넘김', !/onTextDelta/.test(read('server/agent/weather-extra.ts')) && !/onTextDelta/.test(read('server/agent/pill-web-search.ts')));

console.log(`\n${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
