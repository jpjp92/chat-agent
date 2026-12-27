/** 채팅 모델 레지스트리 + OpenAI Responses 배선 회귀 하니스. */
import fs from 'node:fs';
import { applyGeminiCitations, stripFabricatedCitations } from '../server/agent/gemini-citations.js';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { CHAT_MODEL_OPTIONS, CHAT_MODEL_SECTIONS, DEFAULT_CHAT_MODEL, isChatModelId, resolveStoredModel } from '../src/lib/models.js';
import { buildOpenAIChatRequest, generateOpenAIChat, normalizeOpenAIWebCitations, OpenAIChatError } from '../server/openai/chat.js';
import { isOpenAIChatModel, openAIModelCapabilities } from '../server/openai/models.js';
import { classifyChatError, OPENAI_QUOTA_ERROR_CODES } from '../server/chat-error-policy.js';
import { buildSearchProviderInstruction, GOOGLE_SOURCE_CHIP_RULE } from '../server/agent/search-provider.js';
import { getSystemInstruction } from '../server/agent/prompt.js';
import { assemblePrompt, type AssemblyState } from '../server/agent/prompt-assembly.js';

let pass = 0;
let fail = 0;
const check = (name: string, condition: boolean, detail = '') => {
    if (condition) { pass++; console.log(`✅ ${name}`); }
    else { fail++; console.log(`❌ ${name}${detail ? `\n     ${detail}` : ''}`); }
};

const expectedIds = ['gemini-helium', 'gemini-3.8-flash', 'gpt-6-luna', 'gpt-5.6-luna'];
for (const id of expectedIds) {
    check(`클라이언트 레지스트리  ${id}`, isChatModelId(id));
    check(`선택 목록  ${id}`, CHAT_MODEL_OPTIONS.some(option => option.id === id));
}
check('알 수 없는 모델 거부', !isChatModelId('gpt-future-user-input'));
// 12-23 기본 모델 3.6 → GPT-6 luna(PLAN_GEMINI_HELIUM_261223 D3)
check('기본 모델은 GPT-6 luna', DEFAULT_CHAT_MODEL === 'gpt-6-luna' && resolveStoredModel(null) === 'gpt-6-luna');
check('서버 기본 모델도 GPT-6 luna', /export const DEFAULT_CHAT_MODEL: ChatModelId = SERVER_MODELS\.GPT_6_LUNA;/.test(fs.readFileSync(new URL('../server/models.ts', import.meta.url), 'utf8')));
check('모델 선택 섹션 순서', CHAT_MODEL_SECTIONS.map(section => section.id).join(',') === 'gemini,openai');
check('현재 Gemini 모델 배치', CHAT_MODEL_OPTIONS.filter(option => option.section === 'gemini').map(option => option.id).join(',') === 'gemini-helium,gemini-3.8-flash');
// 12-23 3.6 은 목록에서 내림 — 저장된 3.6 은 일부러 고른 값이라(저장은 바꿀 때만) Gemini 후속 Helium 으로
check('3.6 은 선택 목록에 없고 저장값은 Helium 으로', !CHAT_MODEL_OPTIONS.some(option => option.id === 'gemini-3.6-flash') && resolveStoredModel('gemini-3.6-flash') === 'gemini-helium');
check('3.6 은 서버가 계속 받는다(옛 대화·강등)', isChatModelId('gemini-3.6-flash'));
// 3.7 은 2027-01-28 퇴역 — 목록에서 내리고 저장된 선택값·요청 ID 는 3.8 로 바꾼다(2026-10-18).
check('3.7 은 선택 목록에 없다', !CHAT_MODEL_OPTIONS.some(option => option.id === 'gemini-3.7-flash'));
check('저장된 3.7 선택값 → 3.8', resolveStoredModel('gemini-3.7-flash') === 'gemini-3.8-flash');
check('저장값이 모르는 모델이면 기본값', resolveStoredModel('gpt-future') === DEFAULT_CHAT_MODEL);
check('다른 저장값은 그대로', resolveStoredModel('gpt-6-luna') === 'gpt-6-luna');
// luna를 먼저 노출한다 — 카드 멀티턴 실측에서 5.4 mini보다 일관되게 정확했다(2026-08-23).
// 2026-09-23: gpt-6-luna 추가, gpt-5.4-mini 는 legacy 로 내렸다.
check('OpenAI 모델 배치', CHAT_MODEL_OPTIONS.filter(option => option.section === 'openai').map(option => option.id).join(',') === 'gpt-6-luna,gpt-5.6-luna');
// 2026-11-13: 이전 모델 3종(3.5·2.5·5.4 mini)은 화면에서 내렸다 — 되살리려면 src/lib/models.ts 의 hiddenFallback 줄만 지운다.
check('이전 모델은 선택 목록에 없다', ['gemini-3.5-flash', 'gemini-2.5-flash', 'gpt-5.4-mini'].every(id => !CHAT_MODEL_OPTIONS.some(option => option.id === id)));
check('숨긴 모델이 저장돼 있으면 대체 모델로', resolveStoredModel('gemini-3.5-flash') === 'gemini-helium' && resolveStoredModel('gemini-2.5-flash') === 'gemini-helium' && resolveStoredModel('gpt-5.4-mini') === 'gpt-5.6-luna');
check('대체 모델은 모두 화면에 보이는 모델', ['gemini-3.5-flash', 'gemini-2.5-flash', 'gpt-5.4-mini'].every(id => CHAT_MODEL_OPTIONS.some(option => option.id === resolveStoredModel(id))));
// legacy 로 내려도 **선택은 계속 동작해야 한다** — 이미 그 모델을 쓰던 세션이 있다.
check('legacy 로 내린 모델도 서버가 받는다', isChatModelId('gpt-5.4-mini'));
check('legacy 로 내린 모델도 OpenAI 경로로 간다', isOpenAIChatModel('gpt-5.4-mini'));
check('gpt-6-luna 가 OpenAI 채팅 모델로 인식된다', isOpenAIChatModel('gpt-6-luna'));
// 모델 카드: Chat Completions 의 function calling 은 reasoning_effort=none 에서만 된다.
check('gpt-6-luna chatReasoningEffort=none', openAIModelCapabilities('gpt-6-luna').chatReasoningEffort === 'none');
check('gpt-6-luna 이미지 입력 지원', openAIModelCapabilities('gpt-6-luna').imageInput === true);

const serverModelsSource = fs.readFileSync(new URL('../server/models.ts', import.meta.url), 'utf8');
for (const id of expectedIds) {
    check(`서버 허용 목록  ${id}`, serverModelsSource.includes(id));
}
check('서버 route에서 모델 문자열 검증',
    fs.readFileSync(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8').includes('resolveChatModel(model)'));
check('서버도 3.7 → 3.8 로 바꾼다', /\[SERVER_MODELS\.FLASH_3_7\]: SERVER_MODELS\.FLASH_3_8/.test(serverModelsSource));
const chatRouteSource = fs.readFileSync(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
const promptSource = fs.readFileSync(new URL('../server/agent/prompt.ts', import.meta.url), 'utf8');

// "한 줄 요약" 헤딩의 본문 서식이 경로마다 달랐다(실측 2026-08-31, 사용자 화면):
//   URL·영상 요약은 `> 인용문`, **이미지 분석은 그냥 문단**. 같은 헤딩이 다르게 보인다.
//   이미지 쪽엔 서식 규칙이 아예 없어서 모델이 헤딩만 흉내 낸 결과였다.
//   구조 전체를 강요하지 않는다 — 알약 판독·표 추출 같은 다른 이미지 질문이 망가진다.
//      규칙은 **헤딩을 쓸 때의 서식**에만 건다.
{
    // 2026-09-24(7단계): 여기도 `prompt.ts` 를 **소스로 읽고** 있었다. base 를
    //    prompt-integrity/prompt-response 로 가르자 문구는 그대로인데 3건이 깨졌다.
    //    이제 **조립된 base** 를 본다 — 블록이 어느 파일에 있든 따라가고, 문구가 바뀌면 깨진다.
    //    예시 검사는 소스의 `${lbl.summary}` 가 아니라 **실제로 찍히는 라벨**을 본다.
    const ps = getSystemInstruction('Korean');
    const LBL = '한 줄 요약';
    check('한 줄 요약 서식 규칙이 한 곳에 정의돼 있다', ps.split('[ONE-LINE SUMMARY FORMAT]').length === 2);
    check('블록쿼트를 명시한다', /\[ONE-LINE SUMMARY FORMAT\][\s\S]{0,600}blockquote/.test(ps));
    check('이미지·문서 분석에도 적용된다고 명시한다',
        /\[ONE-LINE SUMMARY FORMAT\][\s\S]{0,600}image/i.test(ps));
    // URL·영상 예시가 블록쿼트를 유지하는가 (예시가 규칙과 어긋나면 모델은 예시를 따른다)
    const exampleKeepsQuote = (block: string) =>
        new RegExp(`\\*\\*${LBL}\\*\\*\\s*\\n\\s*>`).test(block);
    // URL 3단 예시는 **본문 턴 base** 에만 있다 — 8단계 2차(2026-09-25)에서 조건부가 됐다.
    //    조건은 조립이 `[PROVIDED_SOURCE_TEXT]` 를 붙이는 것과 같은 `!!state.webContent` 다.
    //    `?? ''` 를 남겨 둔다 — 블록이 사라지면 빈 문자열이 정규식에 걸려 빨갛게 된다.
    const psSource = getSystemInstruction('Korean', { sourceTurn: true });
    check('URL 예시가 블록쿼트를 쓴다', exampleKeepsQuote(psSource.match(/\[URL_CONTENT\][\s\S]{0,400}/)?.[0] ?? ''));
    check('본문 없는 턴 base 에는 URL 3단 조항이 없다',
        !ps.includes('If PROVIDED_SOURCE_TEXT contains "[URL_CONTENT]"'));
    // 그래도 **전역 규칙은 남는다** — 한 줄 요약 서식은 "EVERY analysis path" 라고
    //    스스로 못 박은 규칙이라 본문이 없어도 실린다. 위 `ps` 검사 3건이 그걸 본다.
    // 영상 예시는 **영상 턴 base** 에만 있다 — 8단계(2026-09-25)에서 조건부가 됐다.
    //    `ps`(영상 아님)로 보면 블록이 없어 깨진다. 없는 것을 통과로 세지 않으려고
    //    `?? ''` 를 남겨 둔다 — 블록이 사라지면 빈 문자열이 정규식에 걸려 빨갛게 된다.
    const psVideo = getSystemInstruction('Korean', { videoTurn: true });
    check('영상 예시가 블록쿼트를 쓴다', exampleKeepsQuote(psVideo.match(/Direct Video Analysis[\s\S]{0,600}/)?.[0] ?? ''));
    check('영상 아닌 턴 base 에는 영상 지시가 없다', !ps.includes('[VIDEO ANALYSIS DIRECTIVE]'));
}
const generatorSource = fs.readFileSync(new URL('../server/agent/nodes/generator.ts', import.meta.url), 'utf8');
check('채팅 route가 Gemini 키를 모든 공급자에 선행 강제하지 않음',
    !chatRouteSource.includes('if (API_KEYS.length === 0)'));
check('GPT 일반 경로가 Gemini 키 취득보다 먼저 실행됨',
    generatorSource.indexOf('if ((!useLangChain || localFunctionTool) && isOpenAIChatModel(resolvedModel))') >= 0
    && generatorSource.indexOf('if ((!useLangChain || localFunctionTool) && isOpenAIChatModel(resolvedModel))')
        < generatorSource.indexOf('const geminiApiKey = '));
check('OpenAI 응답은 generator에서 직접 중복 전송하지 않음',
    generatorSource.includes("provider: 'openai'")
    && !generatorSource.includes('if (sendEvent) sendEvent({ text: result.text })'));
// 이벤트 처리는 stream-dispatch.ts 로 옮겼다(동작 검증은 test-stream-dispatch.mts).
const dispatchSource = fs.readFileSync(new URL('../server/agent/stream-dispatch.ts', import.meta.url), 'utf8');
check('디스패치가 OpenAI 번호 인용을 Gemini 정규식과 분리',
    dispatchSource.includes("output?.provider === 'openai'"));
// Gemini도 groundingSupports 기반 실제 링크를 심으므로, 가짜 번호 제거는 맨 대괄호에만 적용한다.
// 정규식은 gemini-citations.ts 한 곳에 있다(디스패치는 그걸 부른다) — 동작은 test-gemini-citations.mts
check('가짜 인용 제거가 실제 링크를 훼손하지 않음', dispatchSource.includes('stripFabricatedCitations(t, st.fullAiResponse)')
    && fs.readFileSync(new URL('../server/agent/gemini-citations.ts', import.meta.url), 'utf8').includes('(?!\\()/g'));
check('OpenAI quota 전용 안내 분기',
    chatRouteSource.includes('classifyChatError(error'));
check('OpenAI quota 사용자 안내 문구',
    chatRouteSource.includes('GPT 토큰 할당량이 모두 소진되었습니다. 나중에 다시 시도해주세요.'));
check('기술 오류 문자열을 SSE로 직접 노출하지 않음',
    !chatRouteSource.includes("sendEvent({ error: 'LLM returned empty response.' })") &&
    !chatRouteSource.includes("sendEvent({ error: 'No API keys found in server environment.' })"));
check('공급자별 hosted search 런타임 이름 매핑',
    buildSearchProviderInstruction('google').includes('tool=googleSearch')
    && buildSearchProviderInstruction('openai').includes('tool=web_search'));
check('검색 비활성 프로필은 도구 없음 명시',
    buildSearchProviderInstruction('none').includes('enabled=false')
    && buildSearchProviderInstruction('none').includes('tool=none'));
check('공통 프롬프트에서 google_search 고정 도구명 제거',
    !promptSource.includes("'google_search' tool")
    && promptSource.includes('[ACTIVE_WEB_SEARCH]'));
check('Gemini SDK 요청에 실제 Google 공급자 프로필 주입',
    generatorSource.includes("useGoogleSearch ? 'google' : 'none'")
    && generatorSource.includes('systemInstruction: googleProviderInstruction'));

for (const code of OPENAI_QUOTA_ERROR_CODES) {
    check(`OpenAI 영구 소진 코드 분류  ${code}`,
        classifyChatError({ status: 429, code }) === 'openai_quota');
}
check('OpenAI 일시적 429는 rate limit 분류',
    classifyChatError({ status: 429, code: 'rate_limit_exceeded' }) === 'rate_limit');

// 회원 전용(12-22) — 게스트 무료 키 안내(guest_capacity)는 없앴다. 429 는 회원과 같은 rate_limit
check('429 → rate_limit(게스트 분기 없음)', classifyChatError({ status: 429 }) === 'rate_limit');
check('route 에 게스트 분기·무료 키 등급 없음', !/guest_capacity|forGuest|GUEST_MESSAGE_LIMIT/.test(chatRouteSource) && /const keyTier = 'paid-first'/.test(chatRouteSource));
check('route: 게스트 401 · 하루 한도 429', /profile\.is_guest !== false\) return Response\.json\(\{ error: 'Login required', reason: AUTH_REQUIRED \}, \{ status: 401 \}\)/.test(chatRouteSource) && /QUOTA_REACHED_ERROR, family/.test(chatRouteSource) && /status: 429/.test(chatRouteSource));
check('타임아웃 오류 → unavailable(일반 오류 아님)', classifyChatError(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })) === 'unavailable' && classifyChatError(Object.assign(new Error('aborted'), { name: 'AbortError' })) === 'unavailable');

for (const model of ['gpt-5.4-mini', 'gpt-5.6-luna']) {
    check(`OpenAI 채팅 모델 판정  ${model}`, isOpenAIChatModel(model));
    check(`OpenAI 사고 비활성  ${model}`, openAIModelCapabilities(model).chatReasoningEffort === 'none');
    const body = buildOpenAIChatRequest({
        model,
        instructions: '테스트 지시',
        messages: [
            new HumanMessage({ content: [{ type: 'text', text: '최신 소식' }] }),
            new AIMessage('이전 답변'),
            new HumanMessage({ content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] }),
        ],
        useWebSearch: true,
        maxOutputTokens: 2048,
    });
    // 검색 요청은 모델별 webSearchReasoningEffort(5.6 은 low — 날짜 지어내기 방지), 없으면 none.
    const searchEffort = model === 'gpt-5.6-luna' ? 'low' : 'none';
    check(`검색 요청 reasoning=${searchEffort}  ${model}`, body.reasoning?.effort === searchEffort);
    check(`요청 저장 비활성  ${model}`, body.store === false);
    check(`요청 웹 검색 강제  ${model}`, body.tools?.[0]?.type === 'web_search' && body.tool_choice === 'required');
    check(`도메인 제한 없으면 filters 없음  ${model}`, body.tools?.[0]?.filters === undefined);
    // 날씨 카드 밖 검색(미세먼지)은 공식 도메인으로만 — DEV_261127 §11
    const scoped: any = buildOpenAIChatRequest({ model, messages: [new HumanMessage('미세먼지')], instructions: 'x', useWebSearch: true, webSearchDomains: ['airkorea.or.kr', 'go.kr'], maxOutputTokens: 512 });
    check(`도메인 제한 → allowed_domains  ${model}`, JSON.stringify(scoped.tools?.[0]?.filters?.allowed_domains) === '["airkorea.or.kr","go.kr"]');
    check(`OpenAI 검색 프롬프트 매핑  ${model}`,
        body.instructions?.includes('provider=OpenAI Web Search')
        && body.instructions?.includes('tool=web_search')
        && !body.instructions?.includes('tool=googleSearch'));
    check(`멀티턴 user 텍스트는 easy-input 문자열  ${model}`,
        body.input?.[0]?.role === 'user' && body.input?.[0]?.content === '최신 소식');
    check(`멀티턴 assistant 히스토리는 문자열  ${model}`,
        body.input?.[1]?.role === 'assistant' && body.input?.[1]?.content === '이전 답변');
    check(`요청 이미지 전달  ${model}`,
        body.input?.some((message: any) => Array.isArray(message.content) &&
            message.content.some((part: any) => part.type === 'input_image')));
}

const noSearchBody = buildOpenAIChatRequest({
    model: 'gpt-5.4-mini', instructions: '테스트 지시', messages: [new HumanMessage('안녕')],
    useWebSearch: false, maxOutputTokens: 256,
});
const lunaNoSearch = buildOpenAIChatRequest({
    model: 'gpt-5.6-luna', instructions: '테스트 지시', messages: [new HumanMessage('안녕')],
    useWebSearch: false, maxOutputTokens: 256,
});
check('검색 없는 요청은 reasoning=none (함수 호출 계약)', lunaNoSearch.reasoning?.effort === 'none');
check('OpenAI 검색 OFF 프롬프트 매핑',
    noSearchBody.instructions?.includes('enabled=false')
    && noSearchBody.instructions?.includes('tool=none')
    && !noSearchBody.tools);

// OpenAI web_search 는 순위를 승·패만 있는 oai-sports 로 푼다(2026-10-04) — 전체 표 규칙은 OpenAI 에만
check('OpenAI 검색 지시에 순위표 전체 규칙(무승부·승점)', buildSearchProviderInstruction('openai').includes('Never present a win-loss-only table'));
check('Gemini 검색 지시에는 순위표 규칙이 없다', !buildSearchProviderInstruction('google').includes('win-loss-only'));
check('출처 이름표를 글로 쓰지 말라는 규칙은 Gemini 검색 턴에만', buildSearchProviderInstruction('google').includes(GOOGLE_SOURCE_CHIP_RULE) && ['openai', 'none'].every(p => !buildSearchProviderInstruction(p as 'openai' | 'none').includes(GOOGLE_SOURCE_CHIP_RULE)));

const localRegistrySource = fs.readFileSync(new URL('../server/agent/local-tool-registry.ts', import.meta.url), 'utf8');
check('GPT 로컬 함수 intent 8종 등록',
    ['drug_info', 'pharmacy_search', 'hospital_search', 'vet_search', 'law_search', 'law_qa', 'movie_search', 'weather']
        .every(intent => localRegistrySource.includes(`intent: '${intent}'`)));
check('strict 함수 객체는 추가 속성을 거부하고 모든 속성을 required 처리',
    localRegistrySource.includes("additionalProperties: false")
    && localRegistrySource.includes('required: Object.keys(properties)'));

const weatherFunction = {
    intent: 'weather',
    name: 'show_weather',
    description: '날씨 조회',
    parameters: {
        type: 'object',
        properties: { cities: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] } },
        required: ['cities'],
        additionalProperties: false,
    },
    resultMode: 'fast-pass' as const,
    cardType: 'weather' as const,
    execute: async () => '',
};
const functionBody = buildOpenAIChatRequest({
    model: 'gpt-5.4-mini', instructions: '테스트', messages: [new HumanMessage('서울 날씨')],
    useWebSearch: false, maxOutputTokens: 256, functionTool: weatherFunction,
});
check('Responses 함수 도구는 flat strict 형식',
    functionBody.tools?.[0]?.type === 'function'
    && functionBody.tools?.[0]?.name === weatherFunction.name
    && functionBody.tools?.[0]?.strict === true
    && !functionBody.tools?.[0]?.function);
check('intent 함수 단일 강제·병렬 비활성',
    functionBody.tool_choice?.name === weatherFunction.name
    && functionBody.parallel_tool_calls === false);

// 수학 답만 추론 low — 재 본 gpt-6-luna 에만, 함수 도구가 있으면 none 그대로(DEV_261227 §12)
const effortOf = (model: string, extra: object) => buildOpenAIChatRequest({
    model, instructions: '테스트', messages: [new HumanMessage('풀어줘')], useWebSearch: false, maxOutputTokens: 256, ...extra,
}).reasoning?.effort;
check('gpt-6-luna 수학 답은 reasoning=low', effortOf('gpt-6-luna', { mathAnswer: true }) === 'low');
check('gpt-6-luna 다른 답은 reasoning=none', effortOf('gpt-6-luna', { mathAnswer: false }) === 'none' && effortOf('gpt-6-luna', {}) === 'none');
check('수학이어도 함수 도구가 있으면 none', effortOf('gpt-6-luna', { mathAnswer: true, functionTool: weatherFunction }) === 'none');
check('재지 않은 모델은 수학도 none', ['gpt-5.6-luna', 'gpt-5.4-mini'].every(m => effortOf(m, { mathAnswer: true }) === 'none'));
check('generator 가 math 의도만 넘긴다', /mathAnswer: state\.intent === 'math'/.test(fs.readFileSync(new URL('../server/agent/nodes/generator.ts', import.meta.url), 'utf8')));

let fastPassCalls = 0;
const fastPassResult = await generateOpenAIChat({
    model: 'gpt-5.4-mini', apiKey: 'test-key', instructions: '테스트',
    messages: [new HumanMessage('서울 날씨')], useWebSearch: false, maxOutputTokens: 256,
    functionTool: {
        ...weatherFunction,
        execute: async args => {
            check('nullable 인자가 함수 실행 경계까지 전달', Array.isArray(args.cities));
            return '```json:weather\n{"city":"서울"}\n```';
        },
    },
    fetchImpl: (async () => {
        fastPassCalls++;
        return new Response(JSON.stringify({
            status: 'completed',
            output: [{ type: 'function_call', name: weatherFunction.name, call_id: 'call_weather', arguments: '{"cities":["서울"]}' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch,
});
check('카드 도구는 두 번째 모델 호출 없이 fast-pass',
    fastPassCalls === 1 && fastPassResult.text.includes('json:weather'));

let synthesisCalls = 0;
let synthesisInputPreserved = false;
const drugFunction = {
    intent: 'drug_info',
    name: 'search_drug_info',
    description: '약품 조회',
    parameters: {
        type: 'object',
        properties: {
            drug_name: { type: 'string' },
            query_kind: { type: 'string', enum: ['product', 'ingredient_or_class'] },
        },
        required: ['drug_name', 'query_kind'],
        additionalProperties: false,
    },
    resultMode: 'synthesize' as const,
    followupWebSearch: true,
    execute: async () => '',
};
const synthesisResult = await generateOpenAIChat({
    model: 'gpt-5.6-luna', apiKey: 'test-key', instructions: '테스트',
    messages: [new HumanMessage('우파다시티닙 알려줘')], useWebSearch: false, maxOutputTokens: 512,
    functionTool: { ...drugFunction, execute: async () => '[DRUG_DATA]\n공식 근거' },
    fetchImpl: (async (_input, init) => {
        synthesisCalls++;
        if (synthesisCalls === 1) {
            return new Response(JSON.stringify({
                status: 'completed',
                output: [
                    { type: 'reasoning', id: 'reasoning_1', summary: [] },
                    { type: 'function_call', name: drugFunction.name, call_id: 'call_drug', arguments: '{"drug_name":"우파다시티닙","query_kind":"ingredient_or_class"}' },
                ],
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        const body = JSON.parse(String(init?.body));
        synthesisInputPreserved = body.input.some((item: any) => item.type === 'reasoning')
            && body.input.some((item: any) => item.type === 'function_call')
            && body.input.some((item: any) => item.type === 'function_call_output' && item.call_id === 'call_drug')
            && body.tools?.[0]?.type === 'web_search'
            && body.tool_choice === 'auto'
            && !body.tools.some((tool: any) => tool.type === 'function')
            && body.instructions.includes('provider=OpenAI Web Search');
        return new Response(JSON.stringify({
            status: 'completed',
            output: [{ type: 'message', content: [{ type: 'output_text', text: '근거 기반 약품 답변', annotations: [] }] }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch,
});
check('합성 도구는 reasoning·호출·출력을 보존해 두 번째 요청', synthesisCalls === 2 && synthesisInputPreserved);
check('합성 도구 최종 텍스트 반환', synthesisResult.text === '근거 기반 약품 답변');

let capturedAuthorization = '';
const result = await generateOpenAIChat({
    model: 'gpt-5.4-mini',
    apiKey: 'test-key',
    instructions: '테스트',
    messages: [new HumanMessage('응답해줘')],
    useWebSearch: true,
    maxOutputTokens: 1024,
    fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedAuthorization = new Headers(init?.headers).get('authorization') ?? '';
        return new Response(JSON.stringify({
            status: 'completed',
            output: [
                { type: 'web_search_call', action: { sources: [
                    { title: '공식 문서', url: 'https://example.com/source?utm_source=openai' },
                    { title: '인용되지 않은 문서', url: 'https://example.net/consulted' },
                ] } },
                { type: 'message', content: [{
                    type: 'output_text',
                    text: '테스트 응답 ([example.com](https://example.com/source?utm_source=openai))',
                    annotations: [{
                        type: 'url_citation', title: '공식 문서',
                        url: 'https://example.com/source?utm_source=openai', start_index: 7, end_index: 72,
                    }],
                }] },
            ],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch,
});
check('응답의 도메인 인용을 클릭 가능한 번호로 변환', result.text === '테스트 응답 [1](https://example.com/source)');
check('실제 인용 출처에 번호 메타데이터 부여',
    result.sources[0]?.title === '공식 문서'
    && result.sources[0]?.uri === 'https://example.com/source'
    && result.sources[0]?.citationNumber === 1
    && result.sources[0]?.cited === true);
check('검색했지만 인용하지 않은 출처는 기본 배지에서 제외', result.sources.length === 1);
check('서버 키가 Authorization 헤더로만 전달', capturedAuthorization === 'Bearer test-key');

const annotationOnlyText = '근거가 확인됩니다.';
const annotationOnly = normalizeOpenAIWebCitations({
    output: [{ type: 'message', content: [{ type: 'output_text', text: annotationOnlyText, annotations: [{
        type: 'url_citation', title: '근거 문서', url: 'https://example.org/evidence',
        start_index: 0, end_index: annotationOnlyText.length,
    }] }] }],
}, annotationOnlyText);
check('Markdown 링크가 없는 annotation은 범위 끝에 번호 삽입',
    annotationOnly.text === '근거가 확인됩니다. [1](https://example.org/evidence)');

let quotaError: unknown;
try {
    await generateOpenAIChat({
        model: 'gpt-5.6-luna', apiKey: 'test-key', instructions: '테스트',
        messages: [new HumanMessage('응답')], useWebSearch: false, maxOutputTokens: 100,
        fetchImpl: (async () => new Response(JSON.stringify({
            error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'quota exhausted' },
        }), { status: 429, headers: { 'Content-Type': 'application/json' } })) as typeof fetch,
    });
} catch (error) { quotaError = error; }
check('OpenAI quota 코드 보존', quotaError instanceof OpenAIChatError && quotaError.status === 429 && quotaError.code === 'insufficient_quota');

// ── Gemini grounding 인용 번호화 (2026-08-24 실측: segment 오프셋은 UTF-8 바이트) ──
const koreanText = '광진동물의료센터는 24시간 진료합니다. 전화는 02-446-8175입니다.';
const firstSentence = '광진동물의료센터는 24시간 진료합니다.';
const geminiMeta = {
    groundingChunks: [
        { web: { uri: 'https://example.com/a', title: 'a.com' } },
        { web: { uri: 'https://example.com/b', title: 'b.com' } },
        { web: { uri: 'https://example.com/a', title: 'a.com' } },
    ],
    groundingSupports: [
        { segment: { endIndex: Buffer.byteLength(firstSentence, 'utf8'), text: firstSentence }, groundingChunkIndices: [0, 1] },
    ],
};
const cited = applyGeminiCitations(koreanText, geminiMeta);
check('바이트 오프셋을 문자 인덱스로 변환해 마커 삽입',
    cited.text.startsWith(firstSentence + '[1](https://example.com/a)[2](https://example.com/b)'));
check('마커를 빼면 원문이 그대로 복원됨(한글 깨짐 없음)',
    cited.text.replace(/\[\d+\]\(https?:\/\/[^)]+\)/g, '') === koreanText);
check('중복 URI는 한 번호로 합쳐짐', cited.sources.length === 2);
check('출처에 번호 부여', cited.sources[0]?.citationNumber === 1 && cited.sources[1]?.citationNumber === 2);
check('가짜 번호만 제거', stripFabricatedCitations('근거 [3] 있음 [1](https://x.test)') === '근거 있음 [1](https://x.test)');

const noSupports = applyGeminiCitations('본문 [2] 입니다', { groundingChunks: [{ web: { uri: 'https://example.com/a', title: 'a' } }] });
check('supports 없으면 번호 없이 기존 동작', noSupports.text === '본문 입니다' && noSupports.sources[0]?.citationNumber === undefined);

const clamped = applyGeminiCitations('짧은 문장', {
    groundingChunks: [{ web: { uri: 'https://example.com/a', title: 'a' } }],
    groundingSupports: [{ segment: { endIndex: 9999 }, groundingChunkIndices: [0] }],
});
check('범위 밖 오프셋은 문장 끝으로 클램프', clamped.text === '짧은 문장[1](https://example.com/a)');

// 실측 2026-08-24 00:20 KST: `오늘 나온 AI 뉴스`에 검색 결과 게시일(8/23)을 오늘로 답했다.
// 2026-09-24: 시각 블록 문구가 `prompt-assembly.ts` 로 이사했다. grep 경로를 옮기는 대신
//    **조립 결과**를 본다 — 문구가 어느 파일에 있든 사용자에게 나가는지가 지켜야 할 것이다.
const timeBlockPrompt = assemblePrompt({
    base: getSystemInstruction('Korean'), langName: 'Korean', latestUserText: '오늘 나온 AI 뉴스',
    now: new Date('2026-09-24T00:20:00+09:00'), tz: 'Asia/Seoul',
    currentDateStr: '2026년 9월 24일 목요일 오전 12:20 KST',
    cardEntity: { namedEntity: undefined, namedAddress: '' }, hospitalStatus: null,
    state: {
        intent: 'general', messages: [new HumanMessage('오늘 나온 AI 뉴스')],
        webContent: '', contextInfo: '', needsSearch: true,
        cardFollowup: '', cardContexts: {}, paperFollowup: false, reformatTurn: false,
        movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false,
    } as AssemblyState,
});
check('시각 블록이 프롬프트 맨 앞에 온다', timeBlockPrompt.startsWith('[CURRENT_SYSTEM_TIME'));
check('주입된 시각이 실제로 실린다', timeBlockPrompt.includes('2026년 9월 24일 목요일 오전 12:20 KST'));
check('오늘 날짜는 주입된 시스템 시각만 근거로 삼도록 고정',
    timeBlockPrompt.includes("This is the ONLY source for today's date"));
check('자정 직후 검색 결과가 날짜를 뒤집지 못하게 명시',
    timeBlockPrompt.includes('Just after midnight most search results are from the previous day'));
// 새벽에 "오늘 뉴스"를 물으면 전날 기사가 나오는 건 정상이다. 날짜를 틀리게 말하지 않게 된 뒤에도
// 왜 전날 자료인지 설명이 없으면 사용자에겐 여전히 이상해 보인다.
check('전날 자료를 낼 때 날짜와 이유를 밝히도록 지시',
    timeBlockPrompt.includes('say in one short sentence which date it is from'));
check('generator가 grounding 인용 변환을 사용', generatorSource.includes('applyGeminiCitations('));
check('generator에 가짜번호 선삭제가 남아 있지 않음', !generatorSource.includes("*\\]/g, '')"));


// ─────────────────────────────────────────────────────────────────────────────
// 타임아웃 예산 — 2026-09-28. 이 구간은 **커버리지가 0이었다**. 그래서 상한이 턴 전체
// 예산으로 공유되던 구조가 그대로 살아남았고, 프로덕션에서 61.6s 절단으로 드러났다.
// ─────────────────────────────────────────────────────────────────────────────

/** 절대 스스로 끝나지 않고 오직 abort 로만 끝나는 fetch — 타이머만 관측한다. */
const hangingFetch = (onCall?: (n: number) => void) => {
    let calls = 0;
    return (async (_input: any, init?: any) => {
        const n = ++calls;
        onCall?.(n);
        return await new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
                const err: any = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
            });
        });
    }) as unknown as typeof fetch;
};

const baseTimeoutOpts = {
    model: 'gpt-5.6-luna',
    messages: [new HumanMessage('안녕')],
    instructions: 'x',
    useWebSearch: false,
    maxOutputTokens: 1024,
    apiKey: 'test-key',
};

// 1) 상한을 넘기면 504/timeout 으로 분류된다 — 화면 문구가 여기서 갈린다.
{
    const started = Date.now();
    let caught: any = null;
    try {
        await generateOpenAIChat({ ...baseTimeoutOpts, timeoutMs: 120, fetchImpl: hangingFetch() });
    } catch (error) { caught = error; }
    const elapsed = Date.now() - started;
    check('상한 초과는 OpenAIChatError 로 끝난다', caught instanceof OpenAIChatError, String(caught?.message));
    check('상한 초과는 status 504', caught?.status === 504, `status=${caught?.status}`);
    check('상한 초과는 code=timeout', caught?.code === 'timeout', `code=${caught?.code}`);
    check('타임아웃이 상한 근처에서 발화한다', elapsed >= 100 && elapsed < 2000, `${elapsed}ms`);
    // 이 줄이 캡처의 빨간 토스트다. 504 → unavailable 매핑이 끊기면 문구가 바뀐다.
    check('504 는 unavailable 로 분류된다(=서버가 일시적으로 불안정합니다)',
        classifyChatError(caught) === 'unavailable', classifyChatError(caught));
}

// 2) 핵심 회귀: 상한은 **호출당** 이어야 한다, 턴 전체 예산이 아니라.
//    initial 이 상한의 대부분을 쓰고 끝나도 followup 은 **온전한 상한**을 새로 받아야 한다.
//    예전 구조(컨트롤러 1개 공유)에서는 followup 이 남은 잔액만 받아 즉시 잘렸다.
{
    const PER_CALL = 300;
    const callStarts: number[] = [];
    const turnStarted = Date.now();
    let caught: any = null;
    const fetchImpl = (async (_input: any, init?: any) => {
        callStarts.push(Date.now());
        if (callStarts.length === 1) {
            // initial: 상한의 2/3 를 쓰고 정상 응답한다. function_call 을 내보내 followup 을 유발.
            await new Promise(r => setTimeout(r, Math.round(PER_CALL * 2 / 3)));
            return new Response(JSON.stringify({
                output: [{ type: 'function_call', name: 'probe_tool', call_id: 'c1', arguments: '{}' }],
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        // followup: 끝나지 않는다 → 여기서 잘린 시각으로 followup 의 예산을 잰다.
        return await new Promise<Response>((_res, reject) => {
            init?.signal?.addEventListener('abort', () => {
                const err: any = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
            });
        });
    }) as unknown as typeof fetch;

    try {
        await generateOpenAIChat({
            ...baseTimeoutOpts,
            timeoutMs: PER_CALL,
            fetchImpl,
            functionTool: {
                name: 'probe_tool',
                resultMode: 'synthesize',
                execute: async () => '조회 결과 있음',
            } as any,
        });
    } catch (error) { caught = error; }

    check('카드 턴은 두 번 호출한다(initial→followup)', callStarts.length === 2, `calls=${callStarts.length}`);
    const followupBudget = Date.now() - (callStarts[1] ?? turnStarted);
    // 공유 컨트롤러였다면 followup 에 남는 예산은 PER_CALL/3 ≈ 100ms 뿐이다.
    check('followup 이 온전한 상한을 새로 받는다(예산 공유 금지)',
        followupBudget >= PER_CALL * 0.8,
        `followup 예산 ${followupBudget}ms < 상한 ${PER_CALL}ms — 컨트롤러를 공유하고 있다`);
    check('followup 타임아웃도 504', caught?.status === 504, `status=${caught?.status}`);
}

// 3) 기본 상한은 300s 예산 안에 들어야 한다(route.ts maxDuration). 재시도가 없는 단발 경로라
//    한 번만 쓰지만, 카드 턴은 initial+followup 두 번이므로 2배가 예산 안이어야 한다.
{
    const src = fs.readFileSync(new URL('../server/openai/chat.ts', import.meta.url), 'utf8');
    const m = src.match(/const OPENAI_CHAT_TIMEOUT_MS = ([\d_]+);/);
    const ms = Number(String(m?.[1] ?? '').replace(/_/g, ''));
    check('OPENAI_CHAT_TIMEOUT_MS 를 읽을 수 있다', Number.isFinite(ms) && ms > 0, String(m?.[1]));
    // 60s 는 폐기된 전제다(e9435fa 8/9 에 maxDuration 60→300 으로 정정됨).
    check('상한이 폐기된 60s 전제로 되돌아가지 않았다', ms > 60_000, `${ms}ms`);
    check('카드 턴 최악(2회)이 maxDuration 300s 안에 든다', ms * 2 <= 300_000, `${ms}×2 = ${ms * 2}ms`);
}

// 4) url-fetch 는 **다른 라우트·다른 예산**이다 — chat 과 같은 숫자로 맞추면 안 된다.
//    /api/fetch-url 의 실질 천장은 maxDuration(120s) 이 아니라 **클라이언트 65s**
//    (services/geminiService.ts) 이고, 사다리는 순차다. 사다리 전체 예산 초과는
//    이번 변경과 별개의 선행 결함이라 TODO §5-d 로 분리했다 — 여기서는
//    **chat 의 상한을 url-fetch 에 복사하지 않았는지**만 지킨다.
{
    const ufSrc = fs.readFileSync(new URL('../server/openai/url-fetch.ts', import.meta.url), 'utf8');
    const chatSrc = fs.readFileSync(new URL('../server/openai/chat.ts', import.meta.url), 'utf8');
    const num = (re: RegExp, text: string) => Number(String(text.match(re)?.[1] ?? '').replace(/_/g, ''));
    const openaiFetch = num(/OPENAI_URL_FETCH_TIMEOUT_MS = ([\d_]+)/, ufSrc);
    const chatTimeout = num(/const OPENAI_CHAT_TIMEOUT_MS = ([\d_]+);/, chatSrc);
    check('url-fetch 상한을 읽을 수 있다', Number.isFinite(openaiFetch) && openaiFetch > 0, String(openaiFetch));
    // 두 값은 서로 다른 예산에서 나온다. 같아지면 한쪽 근거가 복사된 것이다.
    check('url-fetch 상한이 chat 상한과 독립이다', openaiFetch !== chatTimeout,
        `둘 다 ${openaiFetch}ms — chat 근거를 복사했을 가능성`);
    // 클라이언트가 65s 에 끊으므로 폴백 하나가 그보다 오래 버티는 건 의미가 없다.
    check('url-fetch 단일 폴백이 클라이언트 65s 를 넘지 않는다', openaiFetch < 65_000, `${openaiFetch}ms`);
}

console.log(`\n통과 ${pass} · 실패 ${fail}`);
if (fail > 0) process.exit(1);
