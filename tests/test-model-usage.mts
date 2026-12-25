/**
 * 모델 사용량 집계(PLAN_MODEL_USAGE_261225) — `npx tsx tests/test-model-usage.mts`
 * 실제 SDK 에 가짜 fetch 를 물린다(API 호출·비용 없음). 집계는 빠지거나 틀려도 화면에 티가 나지 않아 여기서 본다.
 * config.ts 는 `server-only` 라 react-server 조건으로 자기 자신을 다시 띄운다.
 */
import { spawnSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

if (!process.env.__USAGE_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname], { stdio: 'inherit', env: {
        ...process.env, __USAGE_CHILD: '1', CHAT_TRACING: 'false', API_KEY: 'free-1', API_KEY_TIER1: 'paid-1', VERCEL_ENV: 'preview', GOOGLE_API_KEY: '', GEMINI_API_KEY: '',
        SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 'k', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:1', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k' } });
    process.exit(r.status ?? 1);
}
const { usageOf, searchCountOf } = await import('../server/token-usage.js');
const { createUsageBag, runWithUsage, trackUsage } = await import('../server/model-usage.js');
const { geminiClient } = await import('../server/gemini-client.js');
const { saveUsage } = await import('../server/model-usage-store.js');
const { generateOpenAIChat } = await import('../server/openai/chat.js');
const { HumanMessage } = await import('@langchain/core/messages');
type Row = import('../server/model-usage').UsageRow;
type Bag = import('../server/model-usage').UsageBag;

let fail = 0;
const check = (name: string, ok: boolean, got: unknown = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  — ${typeof got === 'string' ? got : JSON.stringify(got)}`}`); if (!ok) fail++; };
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const rows = (bag: Bag): Row[] => [...bag.rows.values()];
const pick = (r: Row | undefined, ...k: (keyof Row)[]) => r && k.map(x => r[x]);

console.log('── 1. 토큰 읽기 ──');
const G = { promptTokenCount: 100, toolUsePromptTokenCount: 40, candidatesTokenCount: 20, thoughtsTokenCount: 300, cachedContentTokenCount: 60, totalTokenCount: 460 };
same('🔴 Gemini — 생각은 출력에, 검색 결과로 다시 넣은 토큰은 입력에', usageOf({ usageMetadata: G }), { input_tokens: 140, output_tokens: 320, total_tokens: 460, input_token_details: { cache_read: 60 }, output_token_details: { reasoning: 300 } });
same('GPT — reasoning 은 이미 출력 안에 있다', usageOf({ usage: { input_tokens: 10, output_tokens: 50, total_tokens: 60, output_tokens_details: { reasoning_tokens: 30 } } }), { input_tokens: 10, output_tokens: 50, total_tokens: 60, output_token_details: { reasoning: 30 } });
same('🔴 GPT — 캐시에 새로 쓴 입력(단가가 다르다)', usageOf({ usage: { input_tokens: 5136, output_tokens: 26, total_tokens: 5162, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 5133 } } })?.input_token_details, { cache_creation: 5133 });
same('LangChain — 캐시 읽기를 잃지 않는다', usageOf({ usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15, input_token_details: { cache_read: 8 } } })?.input_token_details, { cache_read: 8 });
same('LangChain — 합계에서 생각을 되찾는다', usageOf({ usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 45 } }), { input_tokens: 10, output_tokens: 35, total_tokens: 45, output_token_details: { reasoning: 30 } });
check('토큰이 없으면 null', usageOf({ text: 'x' }) === null);
check('검색 횟수 — Gemini 검색어 수', searchCountOf({ candidates: [{ groundingMetadata: { webSearchQueries: ['a', 'b'] } }] }) === 2);
check('검색 횟수 — GPT 는 검색만(페이지 열기는 아님)', searchCountOf({ output: [{ type: 'web_search_call', action: { type: 'search' } }, { type: 'web_search_call', action: { type: 'open_page' } }, { type: 'message' }] }) === 1);
check('검색을 켰어도 안 돌았으면 0', searchCountOf({ candidates: [{ groundingMetadata: {} }] }) === 0);

console.log('\n── 2. Gemini 클라이언트(실제 SDK) ──');
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const gem = { candidates: [{ content: { role: 'model', parts: [{ text: '답' }] }, groundingMetadata: { webSearchQueries: ['q'] } }], usageMetadata: G };
globalThis.fetch = (async () => reply(gem)) as typeof fetch;
let bag = createUsageBag('gpt');
const res = await runWithUsage(bag, async () => { await geminiClient('paid-1', 'router').models.generateContent({ model: 'm1', contents: 'x' }); return geminiClient('free-1', 'law').models.generateContent({ model: 'm1', contents: 'x' }); });
check('응답은 그대로', res.text === '답', res.text);
same('용도·키를 나눠 센다', rows(bag).map(r => [r.purpose, r.key_kind, r.family, r.calls]), [['router', 'paid', 'gpt', 1], ['law', 'free', 'gpt', 1]]);
same('🔴 답과 생각은 겹치지 않는다', pick(rows(bag)[0], 'input_tokens', 'cached_tokens', 'output_tokens', 'thought_tokens', 'search_calls', 'search_queries', 'unmetered'), [140, 60, 20, 300, 1, 1, 0]);
bag = createUsageBag('none');
globalThis.fetch = (async () => reply({ error: { code: 429, message: 'RESOURCE_EXHAUSTED', status: 'RESOURCE_EXHAUSTED' } }, 429)) as typeof fetch;
const err = await runWithUsage(bag, () => geminiClient('paid-1', 'title').models.generateContent({ model: 'm1', contents: 'x' }).then(() => null, e => e));
check('오류도 그대로 던진다', (err as { status?: number })?.status === 429, String(err));
same('429 는 따로, 청구 모름 아님', pick(rows(bag)[0], 'calls', 'rate_limited', 'errors', 'unmetered'), [1, 1, 0, 0]);
bag = createUsageBag('none');
globalThis.fetch = (async () => new Response([{ candidates: gem.candidates }, gem].map(c => `data: ${JSON.stringify(c)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })) as typeof fetch;
let parts = 0;
await runWithUsage(bag, async () => { for await (const c of await geminiClient('paid-1', 'tts').models.generateContentStream({ model: 'tts', contents: 'x' })) { void c; parts++; } });
same('스트림 — 조각은 다 지나가고 마지막 조각의 토큰을 센다', [parts, ...pick(rows(bag)[0], 'purpose', 'calls', 'input_tokens', 'unmetered')!], [2, 'tts', 1, 140, 0]);
bag = createUsageBag('none');
await runWithUsage(bag, async () => { for await (const c of await geminiClient('paid-1', 'tts').models.generateContentStream({ model: 'tts', contents: 'x' })) { void c; break; } });
same('스트림을 도중에 멈추면 토큰 모름', pick(rows(bag)[0], 'calls', 'unmetered'), [1, 1]);
bag = createUsageBag('none');
globalThis.fetch = (async () => { let sentOne = false; return new Response(new ReadableStream({ pull(c) { if (sentOne) return c.error(new TypeError('terminated')); sentOne = true; c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(gem)}\n\n`)); } }), { headers: { 'content-type': 'text/event-stream' } }); }) as typeof fetch;
const broke = await runWithUsage(bag, async () => { for await (const c of await geminiClient('paid-1', 'tts').models.generateContentStream({ model: 'tts', contents: 'x' })) void c; }).then(() => null, e => e);
check('끊긴 스트림의 오류는 그대로 던진다', !!broke);
same('🔴 토큰이 온 뒤 끊기면 오류로 세되 토큰은 남긴다', pick(rows(bag)[0], 'calls', 'errors', 'unmetered', 'input_tokens', 'output_tokens', 'thought_tokens'), [1, 1, 0, 140, 20, 300]);

console.log('\n── 3. GPT ──');
bag = createUsageBag('gpt');
const oa = { status: 'completed', output: [{ type: 'web_search_call', status: 'completed', action: { type: 'search' } }, { type: 'message', content: [{ type: 'output_text', text: '안녕', annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 50, output_tokens_details: { reasoning_tokens: 30 } } };
let n = 0;
const chat = (extra: object, impl: typeof fetch) => generateOpenAIChat({ model: 'gpt-6-luna', messages: [new HumanMessage('hi')], instructions: 'x', useWebSearch: true, apiKey: 'k', maxOutputTokens: 100, retryDelaysMs: [0], fetchImpl: impl, ...extra } as Parameters<typeof generateOpenAIChat>[0]);
await runWithUsage(bag, () => chat({}, (async () => (n++ ? reply(oa) : reply({ error: { message: 'busy' } }, 503))) as typeof fetch));
same('추적이 꺼져도 세고, 재시도도 각각 한 번', rows(bag).map(r => pick(r, 'provider', 'purpose', 'key_kind', 'calls', 'errors', 'unmetered', 'output_tokens', 'thought_tokens', 'search_queries')), [['openai', 'answer', 'paid', 2, 1, 0, 20, 30, 1]]);
bag = createUsageBag('gpt');
await runWithUsage(bag, () => chat({ usagePurpose: 'pill_search' }, (async () => reply(oa)) as typeof fetch));
same('보조 검색은 용도를 따로', rows(bag).map(r => r.purpose), ['pill_search']);

console.log('\n── 4. 안전 ──');
const meta = { provider: 'gemini', model: 'm', purpose: 'law', paid: true } as const;
check('통이 없으면(프로브) 그대로 지나간다', await trackUsage(meta, async () => 7) === 7);
const bags = [createUsageBag('gpt'), createUsageBag('gemini')];
await Promise.all(bags.map((b, i) => runWithUsage(b, async () => { for (let k = 0; k <= i; k++) { await new Promise(r => setTimeout(r, 3)); await trackUsage(meta, async () => ({ usageMetadata: G })); } })));
same('🔴 동시 요청이 섞이지 않는다', bags.map(b => rows(b).map(r => [r.family, r.calls])), [[['gpt', 1]], [['gemini', 2]]]);
bag = createUsageBag('gpt');
await runWithUsage(bag, () => trackUsage(meta, async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }).catch(() => {}));
same('중지한 답은 0 이 아니라 토큰 모름', pick(rows(bag)[0], 'calls', 'errors', 'unmetered'), [1, 1, 1]);
let sent: { p_env?: string; p_rows?: Row[] } = {};
globalThis.fetch = (async (_u: unknown, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response(null, { status: 204 }); }) as typeof fetch;
await saveUsage(bag);
check('환경과 숫자만 보낸다', sent.p_env === 'preview' && sent.p_rows?.length === 1 && Object.entries(sent.p_rows[0]).every(([k, v]) => typeof v === 'number' || ['provider', 'model', 'purpose', 'key_kind', 'family'].includes(k)), sent);
// 음성을 도중에 멈춤 — 응답이 먼저 닫혀 저장이 스트림보다 앞선다
bag = createUsageBag('none'); sent = {};
const stop = new AbortController();
globalThis.fetch = (async (u: unknown, init: RequestInit) => {
    if (String(u).includes('record_model_usage')) { sent = JSON.parse(String(init.body)); return new Response(null, { status: 204 }); }
    return new Response(new ReadableStream({ start(c) {
        c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ candidates: gem.candidates })}\n\n`));
        init.signal?.addEventListener('abort', () => setTimeout(() => c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })), 20));
    } }), { headers: { 'content-type': 'text/event-stream' } });
}) as typeof fetch;
const speaking = runWithUsage(bag, async () => { for await (const c of await geminiClient('paid-1', 'tts').models.generateContentStream({ model: 'tts', contents: 'x', config: { abortSignal: stop.signal } })) void c; }).catch(() => {});
await new Promise(r => setTimeout(r, 30)); stop.abort();
await saveUsage(bag); await speaking;
same('🔴 음성을 멈춘 직후 저장해도 그 호출이 남는다', sent.p_rows?.map(r => pick(r, 'purpose', 'calls', 'unmetered')), [['tts', 1, 1]]);
check('끝난 스트림은 기다리는 목록에서 빠진다', bag.inflight.size === 0);
sent = {}; await saveUsage(createUsageBag('gpt')); check('부른 게 없으면 저장하지 않는다', !sent.p_env);
globalThis.fetch = (async () => reply({ code: 'PGRST202', message: 'no function' }, 404)) as typeof fetch;
const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
let threw = false; try { await saveUsage(bag); globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch; await saveUsage(bag); } catch { threw = true; }
console.warn = warn;
check('🔴 저장 실패(SQL 전 배포·연결 끊김)는 로그만', !threw && warned === 2, { threw, warned });

console.log('\n── 5. 빠진 자리가 없다 ──');
const src = (f: string) => readFileSync(f, 'utf8');
const files = execSync('git ls-files -co --exclude-standard app server lib', { encoding: 'utf8' }).split('\n').filter(f => /\.tsx?$/.test(f));
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const direct = files.filter(f => f !== 'server/gemini-client.ts' && /new GoogleGenAI\(/.test(src(f)));
check('🔴 GoogleGenAI 를 직접 만드는 곳 없음(geminiClient 만)', direct.length === 0, direct);
const lc = files.filter(f => /new ChatGoogleGenerativeAI\(/.test(src(f)));
const lcMiss = lc.filter(f => count(src(f), /new ChatGoogleGenerativeAI\(/g) !== count(src(f), /trackUsage\(\{ provider: 'gemini'/g));
check(`🔴 LangChain 모델 ${lc.length}곳 모두 trackUsage`, lc.length === 3 && lcMiss.length === 0, { lc, lcMiss });
const oaFiles = files.filter(f => /api\.openai\.com\/v1/.test(src(f)));
check('🔴 OpenAI 를 부르는 파일은 모두 센다', oaFiles.length === 2 && oaFiles.every(f => /trackUsage\(|recordResponse\(/.test(src(f))), oaFiles);
const routes = ['chat', 'summarize-title', 'speech', 'fetch-url'].map(r => src(`app/api/${r}/route.ts`));
check('모델을 부르는 라우트 4개가 감싸고 답 뒤에 저장', routes.every(r => /after\(\(\) => saveUsage\(usage\)\)/.test(r) && /runWithUsage\(usage, /.test(r)));
check('음성의 뒤 조각도 같은 요청으로(문맥 붙잡기)', /AsyncLocalStorage\.snapshot\(\)/.test(src('server/tts/synth.ts')) && /inRequest\(\(\) => new ChunkBuffer/.test(src('server/tts/synth.ts')));

console.log('\n── 6. SQL ──');
const sql = src('docs/guide/db/model-usage.sql');
const cols = Object.keys(rows(bags[0])[0]).filter(k => k !== 'provider' && k !== 'model' && k !== 'purpose' && k !== 'key_kind' && k !== 'family');
check('세는 칸이 표·RPC 와 같다', cols.every(c => new RegExp(`\\b${c} bigint not null`).test(sql) && sql.includes(`${c} = d.${c} + excluded.${c}`) && sql.includes(`sum(coalesce(r.${c}, 0))`)), cols);
check('🔴 실행은 service_role 만', /revoke execute on function public\.record_model_usage\(text, jsonb\) from public, anon, authenticated;/.test(sql) && /to service_role;/.test(sql) && /enable row level security/.test(sql));
check('🔒 사용자·단가가 없다', !/user_id|price|단가 *=|\$\d/.test(sql.replace(/--.*$/gm, '')));

console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
