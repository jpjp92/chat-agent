/**
 * 사용량 집계가 공급자 숫자와 같은가 — 유료 9회, 약 $0.05 이하(PLAN_MODEL_USAGE_261225 5단계).
 * 실행: set -a; . ./.env.local; set +a; npx tsx --conditions=react-server tests/manual/probe-model-usage.mts [save]
 * 앱 함수를 그대로 부르고, 오간 HTTP 응답의 usage 원본을 옆에서 받아 집계와 비교한다. `save` 면 DB(development)에 더한다. 답 본문은 찍지 않는다.
 */
process.env.CHAT_TRACING = 'false';
const { HumanMessage } = await import('@langchain/core/messages');
const { ChatGoogleGenerativeAI } = await import('@langchain/google-genai');
const { createUsageBag, runWithUsage, trackUsage } = await import('../../server/model-usage.js');
const { saveUsage } = await import('../../server/model-usage-store.js');
const { geminiClient } = await import('../../server/gemini-client.js');
const { generateOpenAIChat } = await import('../../server/openai/chat.js');
const { SERVER_MODELS, ROLE_MODEL, roleGenConfig } = await import('../../server/models.js');
const key = process.env.API_KEY_TIER1!;

let raw: Promise<unknown[]>[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await realFetch(input, init);
    raw.push(res.clone().text().then(t => !t.trim() ? [] : [...t.matchAll(/^(?:data: )?(\{[\s\S]*?\})\s*$/gm)].length > 1 || t.startsWith('data:')
        ? t.split('\n').filter(l => l.startsWith('data: {')).map(l => JSON.parse(l.slice(6))) : [JSON.parse(t)]));
    return res;
}) as typeof fetch;

// 캐시가 걸릴 만큼 긴 고정 앞부분(약 3천 토큰) — 두 번 불러 둘째에서 캐시 읽기를 본다
const LONG = Array.from({ length: 220 }, (_, i) => `규칙 ${i + 1}: 답은 짧게 쓰고 근거가 없으면 모른다고 말한다.`).join('\n');
const gpt = (extra: object) => generateOpenAIChat({ model: SERVER_MODELS.GPT_6_LUNA, instructions: LONG, maxOutputTokens: 400, useWebSearch: false, ...extra } as Parameters<typeof generateOpenAIChat>[0]);
const gem = (contents: string, config: object = {}, model: string = SERVER_MODELS.HELIUM) => geminiClient(key, 'answer').models.generateContent({ model, contents, config });
const cases: [string, () => Promise<unknown>][] = [
    ['GPT 긴 지시 1', () => gpt({ messages: [new HumanMessage('하늘은 왜 파란가? 한 문장.')] })],
    ['GPT 긴 지시 2(캐시)', () => gpt({ messages: [new HumanMessage('바다는 왜 짠가? 한 문장.')] })],
    ['GPT 검색', () => gpt({ instructions: '짧게 답한다.', useWebSearch: true, messages: [new HumanMessage('오늘 서울 주요 뉴스 한 줄')] })],
    ['Gemini 긴 지시 1', () => gem('하늘은 왜 파란가? 한 문장.', { systemInstruction: LONG })],
    ['Gemini 긴 지시 2(캐시)', () => gem('바다는 왜 짠가? 한 문장.', { systemInstruction: LONG })],
    ['Gemini 검색', () => gem('오늘 서울 주요 뉴스 한 줄', { tools: [{ googleSearch: {} }] })],
    ['역할 모델', () => gem('1+1?', roleGenConfig(ROLE_MODEL), ROLE_MODEL)],
    ['LangChain', () => trackUsage({ provider: 'gemini', model: SERVER_MODELS.HELIUM, purpose: 'tool_path', paid: true }, () => new ChatGoogleGenerativeAI({ model: SERVER_MODELS.HELIUM, apiKey: key, maxRetries: 0 }).invoke([['system', LONG], ['human', '달은 왜 모양이 바뀌나? 한 문장.']]))],
    ['음성', async () => { for await (const c of await geminiClient(key, 'tts').models.generateContentStream({ model: SERVER_MODELS.TTS, contents: [{ parts: [{ text: '안녕하세요.' }] }], config: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } })) void c; }],
];
type U = Record<string, unknown>;
for (const [name, call] of cases) {
    raw = [];
    const bag = createUsageBag('none'), at = Date.now();
    const err = await runWithUsage(bag, () => call().then(() => null, e => e as Error & { status?: number }));
    const bodies = (await Promise.all(raw)).flat() as U[];
    const last = [...bodies].reverse().find(b => b.usageMetadata || (b.usage ?? (b.response as U | undefined)?.usage));
    const { provider, model, purpose, key_kind, family, ...counts } = [...bag.rows.values()][0] ?? {} as never;
    void provider; void family;
    console.log(`\n■ ${name} · ${model} · ${purpose} · ${key_kind} · ${Date.now() - at}ms${err ? ` · 오류 ${err.status ?? err.name}` : ''}`);
    console.log('  원본', JSON.stringify(last?.usageMetadata ?? last?.usage ?? (last?.response as U | undefined)?.usage));
    console.log('  집계', JSON.stringify(Object.fromEntries(Object.entries(counts).filter(([, v]) => v))));
    if (process.argv[2] === 'save') await saveUsage(bag);
}
