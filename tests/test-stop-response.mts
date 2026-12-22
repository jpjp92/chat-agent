/**
 * 응답 중지(■) — PLAN_STOP_RESPONSE_261218. `npx tsx tests/test-stop-response.mts`
 *
 * 지키는 계약:
 *   1. 턴 중지 신호는 감싼 요청 안에서만 호출 신호에 합쳐진다(밖은 지금과 같다)
 *   2. 중지되면 OpenAI 요청이 바로 끊기고 다시 보내지 않는다(시간 초과로 오인해 재시도하면 다시 생성된다)
 *   3. 배선 — 서버(route·generator·langchain·openai)와 화면(요청 함수·훅·입력창·말풍선)이 이어져 있다
 *
 * server/ 는 `server-only` 라 react-server 조건으로 자기 자신을 다시 띄운다. 네트워크 호출 없음(fetch 는 가짜).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

if (!process.env.__STOP_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname], {
        stdio: 'inherit', env: { ...process.env, __STOP_CHILD: '1' },
    });
    process.exit(r.status ?? 1);
}

const { runWithTurnSignal, withTurnAbort, isTurnAborted } = await import('../server/turn-abort.js');
const { generateOpenAIChat } = await import('../server/openai/chat.js');
const { HumanMessage } = await import('@langchain/core/messages');

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `  — ${detail}` : ''}`);
    if (!ok) fail++;
};

// 1. 신호 합치기
const plain = new AbortController().signal;
check('턴 밖: 호출 신호 그대로', withTurnAbort(plain) === plain && isTurnAborted() === false);
{
    const stop = new AbortController();
    const call = new AbortController();
    const merged = runWithTurnSignal(stop.signal, () => withTurnAbort(call.signal));
    const before = merged.aborted;
    stop.abort();
    check('턴 안: 중지하면 합친 신호도 끊김', !before && merged.aborted);
    check('턴 안: isTurnAborted 는 await 를 건너도 보인다', await runWithTurnSignal(stop.signal, async () => {
        await new Promise(r => setTimeout(r, 1));
        return isTurnAborted();
    }));
    const timeoutOnly = new AbortController();
    const merged2 = runWithTurnSignal(new AbortController().signal, () => withTurnAbort(timeoutOnly.signal));
    timeoutOnly.abort();
    check('턴 안: 시간 상한도 그대로 끊는다', merged2.aborted);
}

// 2. OpenAI 요청 — 중지 뒤 재시도 없음
{
    let calls = 0;
    const hangingFetch = ((_url: any, init: any) => {
        calls++;
        return new Promise((_res, rej) => {
            // 끊긴 연결은 AbortError 가 아니라 네트워크 오류 모양으로 올 수 있다 — 그래도 다시 보내면 안 된다
            if (init.signal.aborted) return rej(new TypeError('fetch failed'));
            init.signal.addEventListener('abort', () => rej(new TypeError('fetch failed')), { once: true });
        });
    }) as typeof fetch;
    const stop = new AbortController();
    const started = Date.now();
    setTimeout(() => stop.abort(), 30);
    let threw = false;
    try {
        await runWithTurnSignal(stop.signal, () => generateOpenAIChat({
            model: 'gpt-6-luna', messages: [new HumanMessage('hi')], instructions: '', useWebSearch: false,
            maxOutputTokens: 16, apiKey: 'sk-test', timeoutMs: 10_000, fetchImpl: hangingFetch, retryDelaysMs: [0, 0, 0],
        }));
    } catch (e: any) { threw = true; if (calls === 0) console.log("   (요청 전 오류)", e?.message); }
    const ms = Date.now() - started;
    check('OpenAI: 중지하면 바로 끊김(시간 상한 10 s 를 기다리지 않음)', threw && ms < 2_000, `${ms}ms`);
    check('OpenAI: 중지 뒤 다시 보내지 않음', calls === 1, `요청 ${calls}회`);
}

// 3. 배선(소스)
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const route = src('../app/api/chat/route.ts');
check('route: 요청을 턴 신호로 감싸고 끊김·cancel 에서 중지', /runWithTurnSignal\(stop\.signal/.test(route)
    && /req\.signal\.addEventListener\('abort'/.test(route) && /cancel\(\)\s*\{\s*stop\.abort\(\)/.test(route));
check('route: 그래프에 신호, 중지면 루프를 빠져나와 나간 본문만 저장', /signal: stop\.signal/.test(route)
    && /if \(stop\.signal\.aborted\) break;/.test(route) && /saveStopped\(st\.fullAiResponse/.test(route) && /turnOutcome = 'stopped'/.test(route));
const gen = src('../server/agent/nodes/generator.ts');
check('generator: 시도 데드라인에 중지 합침·중지면 재시도/폴백 안 함',
    /attemptSignal = withTurnAbort\(AbortSignal\.timeout/.test(gen) && /if \(isTurnAborted\(\)\) throw err;/.test(gen) && /&& !isTurnAborted\(\)\) \{/.test(gen));
check('langchain: 호출 신호에 중지 합침', /signal: withTurnAbort\(AbortSignal\.timeout\(LC_CALL_TIMEOUT_MS\)\)/.test(src('../server/agent/nodes/langchain-path.ts')));
const svc = src('../services/geminiService.ts');
check('요청 함수: 사용자 중지는 무활동 중단보다 먼저 — 던지지 않고 끝냄', /if \(stoppedByUser\) return;\s*if \(error\.name === 'AbortError'\)/.test(svc));
const hook = src('../src/hooks/useChatStream.ts');
check('훅: 중지면 재시도 안 함·중지 표시·오류 안내 안 함', /if \(stop\.signal\.aborted\) throw firstError;/.test(hook)
    && /isStopped: true/.test(hook) && /if \(stop\.signal\.aborted\) markStopped\(\);\s*\/\/[^\n]*\n\s*else if \(error instanceof QuotaReachedError \|\| error instanceof AuthRequiredError\)/.test(hook) && /stopStreaming,/.test(hook));
const input = src('../components/ChatInput.tsx');
check('입력창: 응답 중엔 같은 자리에 중지 버튼(type=button)', /isResponding && onStop \?/.test(input) && /type="button"\s*onClick=\{onStop\}/.test(input) && /fa-stop/.test(input));
check('App: 입력창 두 곳 모두 중지 연결', (src('../App.tsx').match(/onStop=\{stopStreaming\}/g) ?? []).length === 2);
check('말풍선: 중지 표시 4개 언어', /message\.isStopped/.test(src('../components/ChatMessage.tsx'))
    && ['응답을 중지했습니다', 'Response stopped', 'Respuesta detenida', 'Réponse arrêtée'].every(t => src('../components/ChatMessage.tsx').includes(t)));

console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 응답 중지 — 실패 0');
if (fail) process.exit(1);
