import { openAICutOff, type CutOff } from '../agent/cut-off';
import { isOpenAIChatModel, openAIModelCapabilities } from './models';
import { withSearchProviderInstruction } from '../agent/search-provider';
import { repairOpenAIText } from './text-repair';
import { repairDrugCardUrls } from '../agent/drug-card-urls';
import type { LocalFunctionTool } from '../agent/local-tool-registry';
import { assertSafeFastPassOutput, cardHasResults, linkWebMarkers, pinCardToProse, shiftWebCitations } from '../agent/card-tool-output';
import { buildEmptyCardRules } from '../agent/card-followup';
import { toOpenAIFilePart } from './media';
import { llmSpan } from '../agent/tracing';
import { trackUsage, type UsagePurpose } from '../model-usage';
import type { RetryReason } from '../agent/turn-log';
import { OPENAI_QUOTA_ERROR_CODES } from '../chat-error-policy';
import { isTurnAborted, withTurnAbort } from '../turn-abort';

const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
/**
 * OpenAI Responses 호출 **1회당** 상한 — 120s.
 *
 * luna + hosted web_search 일반 검색 턴은 ~15s 지만, 조사형 질문은 web_search 가 검색→읽기→재검색을
 * 여러 바퀴 돌아 60s 를 넘긴다(측정 61.6s). 그래서 60s 로는 끊긴다 → DEV_260928
 *
 * Gemini 와 같은 90 이 아닌 이유: 90 은 **재시도 예산**에서 나온 값이다(90×2=180 < 300).
 * 이 경로에는 키 로테이션도 모델 강등도 폴백도 없어 단발 호출이 300s 예산을 혼자 쓴다.
 * 꼬리가 어디서 끝나는지 모르므로 여유를 크게 둔다.
 *
 * 주의: 이 값도 추정이다. 아래 elapsed 로그가 쌓이면 측정값으로 다시 정한다.
 */
const OPENAI_CHAT_TIMEOUT_MS = 120_000;
// 일시 오류(429·5xx·네트워크 끊김)는 같은 요청을 다시 보낸다 — 키가 하나라 Gemini 처럼 키를 바꿀 수는 없고 잠깐 기다린다.
// 타임아웃(120s)은 다시 보내지 않는다: 두 번이면 함수 상한(300s)에 닿는다. 할당량 소진·400·401 도 다시 보내도 같다.
const OPENAI_RETRY_DELAYS_MS: readonly number[] = [600, 1800];

/** 다시 보낼 만한 오류면 사유를, 아니면 null */
const openAIRetryReason = (error: any): RetryReason | null => {
    if (error?.name === 'AbortError') return null;
    if (!(error instanceof OpenAIChatError)) return 'unavailable'; // fetch 자체가 던진 것 — 네트워크 끊김
    if (OPENAI_QUOTA_ERROR_CODES.has(String(error.code ?? '')) || error.type === 'insufficient_quota') return null;
    if (error.status === 429) return 'rate_limit';
    if (error.status === 500 || error.status === 502 || error.status === 503) return 'unavailable';
    return null;
};

type JsonObject = Record<string, any>;

export type OpenAIChatSource = {
    title: string;
    uri: string;
    citationNumber?: number;
    cited?: boolean;
};

export type OpenAIChatResult = {
    text: string;
    sources: OpenAIChatSource[];
    usage?: unknown;
    /** 답이 중간에 끊긴 까닭 — 끝까지 왔으면 없다 */
    cutOff?: CutOff;
};

export type OpenAIChatOptions = {
    /** 사용량 집계의 용도 — 답이 아닌 보조 검색이 부를 때만 적는다 */
    usagePurpose?: UsagePurpose;
    model: string;
    messages: any[];
    instructions: string;
    useWebSearch: boolean;
    /** 검색할 도메인(하위 도메인 포함). 없으면 제한 없음 */
    webSearchDomains?: string[];
    maxOutputTokens: number;
    apiKey?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    /** 다시 보낼 때 사유를 알린다 — [turn].retryReasons */
    onRetry?: (reason: RetryReason) => void;
    /** 재시도 전 대기(ms) 목록 — 길이가 최대 재시도 횟수. 하니스가 0 으로 줄인다 */
    retryDelaysMs?: readonly number[];
    functionTool?: LocalFunctionTool;
    /** 수학 의도의 답 — 모델에 mathReasoningEffort 가 있으면 그 effort 로 푼다 */
    mathAnswer?: boolean;
    /**
     * 답 글을 쓰는 호출(함수 도구가 없으면 initial, 있으면 followup)을 스트리밍으로 받아 조각마다 부른다.
     * 없으면 지금처럼 완성본만 — 날씨 보충·약 웹 검색 같은 내부 호출은 넘기지 않는다(PLAN_STREAMING_ANSWER_261221).
     */
    onTextDelta?: (delta: string) => void;
};

type OpenAIRequestState = {
    input?: JsonObject[];
    functionPhase?: 'initial' | 'followup';
    /**
     * 이번 요청에만 얹는 지시. 조회가 빈손일 때 "카드만 남기지 말고 답하라" 를 붙인다 —
     * 이 경로는 그래프 tool 노드를 거치지 않아 generator 의 주입이 닿지 않는다(DEV_260902 §6.29).
     */
    extraInstructions?: string;
    followupWebSearch?: boolean;
};

export class OpenAIChatError extends Error {
    status?: number;
    code?: string;
    type?: string;

    constructor(message: string, details: { status?: number; code?: string; type?: string } = {}) {
        super(message);
        this.name = 'OpenAIChatError';
        Object.assign(this, details);
    }
}

const messageRole = (message: any): 'user' | 'assistant' =>
    message?._getType?.() === 'ai' ? 'assistant' : 'user';

const toInputContent = (message: any, role: 'user' | 'assistant'): string | JsonObject[] => {
    const value = message?.content;
    if (typeof value === 'string') return value;
    if (!Array.isArray(value)) return String(value ?? '');

    const content: JsonObject[] = [];
    for (const part of value) {
        if (part?.type === 'text' || part?.type === 'input_text' || part?.type === 'output_text') {
            content.push({ type: 'input_text', text: String(part.text ?? '') });
        } else if (role === 'user' && toOpenAIFilePart(part)) {
            // PDF(업로드·링크·인라인) → input_file. image_url 분기보다 **먼저** 본다 —
            //   인라인 PDF 도 history 에선 `image_url: data:application/pdf…` 모양이다(media.ts).
            content.push(toOpenAIFilePart(part)!);
        } else if (role === 'user' && part?.type === 'image_url' && typeof part.image_url?.url === 'string') {
            content.push({ type: 'input_image', image_url: part.image_url.url, detail: 'auto' });
        }
    }

    // Responses API의 수동 멀티턴 공식 형식은 이전 assistant 메시지를
    // `{ role: 'assistant', content: '...' }`로 다시 전달한다. assistant에
    // input_text content part 배열을 붙이면 첫 턴은 성공해도 후속 턴이 400으로 실패할 수 있다.
    // user도 텍스트뿐이면 같은 easy-input 문자열 형식을 쓰고, 이미지·PDF를 동반할 때만 배열을 쓴다.
    const hasMedia = content.some(part => part.type === 'input_image' || part.type === 'input_file');
    if (role === 'assistant' || !hasMedia) {
        return content
            .filter(part => part.type === 'input_text')
            .map(part => String(part.text ?? ''))
            .join('\n');
    }
    return content;
};

export const buildOpenAIChatRequest = (options: Pick<OpenAIChatOptions,
    'model' | 'messages' | 'instructions' | 'useWebSearch' | 'webSearchDomains' | 'maxOutputTokens' | 'functionTool' | 'mathAnswer'>,
    requestState: OpenAIRequestState = {},
): JsonObject => {
    const capabilities = openAIModelCapabilities(options.model);
    if (!isOpenAIChatModel(options.model) || !capabilities.chatReasoningEffort) {
        throw new OpenAIChatError(`Unsupported OpenAI chat model: ${options.model}`);
    }

    const hostedWebSearch = capabilities.webSearch
        && (options.useWebSearch || requestState.followupWebSearch === true);
    // 함수 도구가 있는 턴은 추론을 켜면 도구 호출이 사라질 수 있어 그대로 둔다(models.ts)
    const effort = (hostedWebSearch && capabilities.webSearchReasoningEffort)
        || (options.mathAnswer && !options.functionTool && capabilities.mathReasoningEffort)
        || capabilities.chatReasoningEffort;
    const body: JsonObject = {
        model: options.model,
        store: false,
        instructions: withSearchProviderInstruction(
            requestState.extraInstructions
                ? `${options.instructions}\n\n${requestState.extraInstructions}`
                : options.instructions,
            hostedWebSearch ? 'openai' : 'none',
        ),
        input: requestState.input ?? options.messages.map(message => {
            const role = messageRole(message);
            return { role, content: toInputContent(message, role) };
        }),
        max_output_tokens: options.maxOutputTokens,
        reasoning: { effort },
    };

    if (hostedWebSearch) {
        if (options.functionTool && requestState.functionPhase !== 'followup') {
            throw new OpenAIChatError('Hosted web search and a forced local function cannot share the same request', {
                status: 500,
                code: 'tool_policy_conflict',
            });
        }
        body.tools = [options.webSearchDomains?.length
            ? { type: 'web_search', filters: { allowed_domains: options.webSearchDomains } }
            : { type: 'web_search' }];
        // 함수 결과를 정리하는 단계는 검색을 강제하지 않는다 — 이전 턴이 있으면 모델이 검색을 부르지 않고
        // 메시지만 반복하다 incomplete(max_messages)로 빈 답이 됐다(DEV_261024 §6). 근거는 이미 함수 결과에 있다.
        body.tool_choice = requestState.functionPhase === 'followup' ? 'auto' : 'required';
        body.include = ['web_search_call.action.sources'];
    } else if (options.functionTool && requestState.functionPhase !== 'followup') {
        body.tools = [{
            type: 'function',
            name: options.functionTool.name,
            description: options.functionTool.description,
            parameters: options.functionTool.parameters,
            strict: true,
        }];
        body.tool_choice = { type: 'function', name: options.functionTool.name };
        body.parallel_tool_calls = false;
    }
    return body;
};

const extractText = (json: JsonObject): string => {
    if (typeof json.output_text === 'string') return json.output_text.trim();
    return (Array.isArray(json.output) ? json.output : [])
        .filter((item: any) => item?.type === 'message')
        .flatMap((item: any) => Array.isArray(item.content) ? item.content : [])
        .filter((part: any) => part?.type === 'output_text')
        .map((part: any) => typeof part.text === 'string' ? part.text : '')
        .join('\n')
        .trim();
};

const normalizeSourceUrl = (value: string): string => {
    try {
        const url = new URL(value);
        for (const key of [...url.searchParams.keys()]) {
            if (key.toLowerCase().startsWith('utm_')) url.searchParams.delete(key);
        }
        url.hash = '';
        return url.toString();
    } catch {
        return value;
    }
};

type UrlCitation = OpenAIChatSource & { startIndex?: number; endIndex?: number };

const extractUrlCitations = (json: JsonObject): UrlCitation[] => {
    const citations: UrlCitation[] = [];
    for (const item of Array.isArray(json.output) ? json.output : []) {
        if (item?.type !== 'message') continue;
        for (const part of Array.isArray(item.content) ? item.content : []) {
            for (const rawAnnotation of Array.isArray(part?.annotations) ? part.annotations : []) {
                // Responses API는 url/title을 annotation 최상위에 둔다. 일부 호환 응답의
                // `{ url_citation: {...} }` 형식도 함께 받되, 화면에는 원시 annotation을 노출하지 않는다.
                const annotation = rawAnnotation?.url_citation ?? rawAnnotation;
                const rawUrl = annotation?.url;
                if (typeof rawUrl !== 'string' || !rawUrl.startsWith('http')) continue;
                const uri = normalizeSourceUrl(rawUrl);
                let fallbackTitle = uri;
                try { fallbackTitle = new URL(uri).hostname; } catch {}
                citations.push({
                    title: typeof annotation?.title === 'string' && annotation.title ? annotation.title : fallbackTitle,
                    uri,
                    cited: true,
                    startIndex: Number.isInteger(annotation?.start_index) ? annotation.start_index : undefined,
                    endIndex: Number.isInteger(annotation?.end_index) ? annotation.end_index : undefined,
                });
            }
        }
    }
    return citations;
};

/** OpenAI의 도메인형 Markdown 인용을 짧은 클릭 가능 번호로 바꾼다. */
export const normalizeOpenAIWebCitations = (
    json: JsonObject,
    rawText: string,
): { text: string; sources: OpenAIChatSource[] } => {
    const citations = extractUrlCitations(json);
    const uniqueCitations = [...new Map(citations.map(source => [source.uri, source])).values()]
        .map((source, index) => ({ ...source, citationNumber: index + 1 }));

    if (uniqueCitations.length > 0) {
        const byUri = new Map(uniqueCitations.map(source => [source.uri, source]));
        const markdownLinkedUris = new Set<string>();
        const markdownLinkPattern = /\(?\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)\)?/g;
        let text = rawText.replace(markdownLinkPattern, (full, _label: string, href: string) => {
            const normalizedHref = normalizeSourceUrl(href);
            const citation = byUri.get(normalizedHref);
            if (!citation?.citationNumber) return full;
            markdownLinkedUris.add(normalizedHref);
            return `[${citation.citationNumber}](${citation.uri})`;
        });

        // 일부 Responses 응답은 링크 문자열 대신 annotation 범위만 제공한다.
        // 그런 경우에만 원문의 범위 끝에 번호 링크를 삽입한다. 기존 Markdown 링크는 위에서
        // 이미 교체했으므로 중복 번호를 만들지 않는다.
        const insertions = citations
            .filter(citation => !markdownLinkedUris.has(citation.uri) && Number.isInteger(citation.endIndex))
            .map(citation => ({
                index: citation.endIndex as number,
                source: byUri.get(citation.uri),
            }))
            .filter((item): item is { index: number; source: OpenAIChatSource & { citationNumber: number } } =>
                !!item.source?.citationNumber && item.index >= 0 && item.index <= rawText.length)
            .sort((a, b) => b.index - a.index);

        // 인덱스는 rawText 기준이다. Markdown 치환으로 길이가 바뀐 응답에는 별도 삽입을 하지
        // 않고, annotation-only 응답에서만 안전하게 사용한다.
        if (markdownLinkedUris.size === 0) {
            for (const insertion of insertions) {
                const marker = `[${insertion.source.citationNumber}](${insertion.source.uri})`;
                text = `${text.slice(0, insertion.index)} ${marker}${text.slice(insertion.index)}`;
            }
        }

        return {
            text,
            sources: uniqueCitations.map(({ startIndex: _startIndex, endIndex: _endIndex, ...source }) => source),
        };
    }

    // 검색 결과를 모델이 실제로 인용하지 않은 예외 응답에서도 검색 수행 여부와 하단 출처는
    // 보존한다. 다만 번호를 부여하지 않아 본문 인용처럼 오해시키지 않는다.
    const consulted: OpenAIChatSource[] = [];
    for (const item of Array.isArray(json.output) ? json.output : []) {
        if (item?.type !== 'web_search_call') continue;
        for (const source of Array.isArray(item.action?.sources) ? item.action.sources : []) {
            if (typeof source?.url !== 'string' || !source.url.startsWith('http')) continue;
            const uri = normalizeSourceUrl(source.url);
            let fallbackTitle = uri;
            try { fallbackTitle = new URL(uri).hostname; } catch {}
            consulted.push({
                title: typeof source.title === 'string' && source.title ? source.title : fallbackTitle,
                uri,
                cited: false,
            });
        }
    }
    return { text: rawText, sources: [...new Map(consulted.map(source => [source.uri, source])).values()] };
};

/**
 * Responses API 스트림(SSE)을 읽어 완성 응답을 돌려준다 — 글 조각(`response.output_text.delta`)은 받는 대로 `onTextDelta`.
 * 완성 응답은 `response.completed`(·`incomplete`)의 `response` — 비스트리밍 응답과 같은 모양이라 뒤 처리(인용·카드)가 그대로 돈다.
 * 조각이 나간 뒤 끊기면 **나간 만큼을 답으로** 돌려준다: 다시 보내면 화면에 같은 글이 두 번 찍힌다(응답 중지 ■ 와 같은 처리).
 */
export const readResponseStream = async (
    stream: ReadableStream<Uint8Array>,
    onTextDelta: (delta: string) => void,
): Promise<JsonObject> => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let emitted = '';
    let final: JsonObject | null = null;
    const handle = (raw: string) => {
        const data = raw.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data || data === '[DONE]') return;
        let ev: JsonObject;
        try { ev = JSON.parse(data); } catch { return; }
        if (ev.type === 'response.output_text.delta' && typeof ev.delta === 'string' && ev.delta) {
            emitted += ev.delta;
            onTextDelta(ev.delta);
        } else if ((ev.type === 'response.completed' || ev.type === 'response.incomplete') && ev.response) {
            final = ev.response;
        } else if (ev.type === 'response.failed' || ev.type === 'error') {
            const detail = ev.response?.error ?? ev.error ?? ev;
            // 스트림 안 오류는 대부분 공급자 쪽 — 조각이 아직 없으면 재시도 대상(unavailable)
            throw new OpenAIChatError(detail?.message || 'OpenAI stream failed', { status: 500, code: detail?.code ?? undefined, type: detail?.type ?? undefined });
        }
    };
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let cut: number;
            while ((cut = buffer.search(/\r?\n\r?\n/)) >= 0) {
                handle(buffer.slice(0, cut));
                buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, '');
            }
        }
        if (buffer.trim()) handle(buffer);
    } catch (error) {
        if (!emitted || isTurnAborted()) throw error;
        console.warn('[OpenAI] stream broke after text — keeping partial', (error as Error)?.message);
        return { output: [], output_text: emitted, partial: true };
    } finally {
        reader.releaseLock?.();
    }
    if (final) return final;
    if (emitted) return { output: [], output_text: emitted, partial: true };
    throw new OpenAIChatError('OpenAI stream ended without a response', { status: 502, code: 'stream_ended' });
};

export async function generateOpenAIChat(options: OpenAIChatOptions): Promise<OpenAIChatResult> {
    const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY_TIER1;
    if (!apiKey) throw new OpenAIChatError('OPENAI_API_KEY_TIER1 is not configured', { status: 401, code: 'key_missing' });

    const timeoutMs = options.timeoutMs ?? OPENAI_CHAT_TIMEOUT_MS;
    try {
        /**
         * 타이머는 **호출마다 새로 건다.** signal 을 initial·followup 이 공유하면 상한이 "호출당" 이 아니라
         * "턴 전체 예산" 이 되어, initial 이 느릴수록 followup 이 받는 잔액이 줄어든다(먼저 끝난 호출이 뒤 호출을 굶김).
         */
        // 호출 1회 = LangSmith llm run 1개(추적이 꺼져 있으면 그대로 호출). 반환 json 의 usage 가 토큰 수가 된다
        const delays = options.retryDelaysMs ?? OPENAI_RETRY_DELAYS_MS;
        const request = async (body: JsonObject, phase: string, stream = false) => {
            let why: RetryReason | undefined;
            for (let attempt = 0; ; attempt++) {
                try {
                    return await llmSpan('openai', {
                        call: phase === 'initial' ? 'openai_initial' : phase === 'followup' ? 'openai_followup' : 'openai_other',
                        model: typeof body.model === 'string' ? body.model : 'other',
                        search: Array.isArray(body.tools) && body.tools.some((t: JsonObject) => t?.type === 'web_search'),
                        attempt, retryReason: why,
                    }, () => trackUsage({ provider: 'openai', model: String(body.model), purpose: options.usagePurpose ?? 'answer', paid: true }, () => requestOnce(body, phase, stream)), () => ({ ...body }));
                } catch (error: any) {
                    // 응답 중지(■)로 끊긴 요청은 다시 보내지 않는다
                    if (isTurnAborted()) throw error;
                    const reason = openAIRetryReason(error);
                    if (!reason || attempt >= delays.length) throw error;
                    why = reason;
                    options.onRetry?.(reason);
                    console.warn(`[OpenAI] ${phase} retry ${attempt + 1}/${delays.length} · ${reason}`);
                    if (delays[attempt] > 0) await new Promise(resolve => setTimeout(resolve, delays[attempt]));
                }
            }
        };
        const requestOnce = async (body: JsonObject, phase: string, stream: boolean) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            const started = Date.now();
            let response: Response;
            try {
                response = await (options.fetchImpl ?? fetch)(OPENAI_RESPONSES_URL, {
                    method: 'POST',
                    signal: withTurnAbort(controller.signal),
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(stream ? { ...body, stream: true } : body),
                });
                // 스트림은 본문을 다 읽을 때까지 같은 상한 안에서 — 머리만 받고 타이머를 풀면 멈춘 스트림을 못 끊는다
                if (stream && response.ok && response.body && options.onTextDelta) {
                    return await readResponseStream(response.body, options.onTextDelta);
                }
            } finally {
                clearTimeout(timer);
                // 소요시간을 남긴다 — 상한(120s)을 측정값으로 다시 정하기 위한 관측점이다.
                console.log(`[OpenAI] ${phase} ${Date.now() - started}ms · websearch=${options.useWebSearch} · stream=${stream} · 상한 ${timeoutMs}ms`);
            }
            const json = await response.json().catch(() => ({})) as JsonObject;
            if (!response.ok) {
                const detail = json?.error ?? {};
                throw new OpenAIChatError(detail.message || `OpenAI request failed (${response.status})`, {
                    status: response.status,
                    code: detail.code,
                    type: detail.type,
                });
            }
            return json;
        };

        let input = options.messages.map(message => {
            const role = messageRole(message);
            return { role, content: toInputContent(message, role) };
        });
        // 함수 도구가 있으면 initial 은 도구 호출만 낸다(tool_choice 강제) — 답 글은 followup 이 쓴다
        let json = await request(buildOpenAIChatRequest(options, {
            input,
            functionPhase: 'initial',
        }), 'initial', !!options.onTextDelta && !options.functionTool);

        let pinnedCardOutput = '';
        /** 이번 턴의 로컬 조회가 빈손이었나 — followup 요청에 규칙을 얹을지 정한다. */
        let emptyCardTurn = false;
        if (options.functionTool) {
            // Responses의 reasoning/function_call 항목도 원형 그대로 다음 input에 되돌려야 한다.
            // parallel_tool_calls=false이지만 응답 방어 차원에서 배열 전체를 처리한다.
            const calls = (Array.isArray(json.output) ? json.output : [])
                .filter((item: any) => item?.type === 'function_call');
            if (calls.length > 0) {
                const outputs: JsonObject[] = [];
                for (const call of calls) {
                    if (call.name !== options.functionTool.name || typeof call.call_id !== 'string') {
                        throw new OpenAIChatError('OpenAI requested an unavailable local function', {
                            status: 502,
                            code: 'unknown_function_call',
                        });
                    }
                    let argumentsValue: Record<string, unknown>;
                    try {
                        argumentsValue = typeof call.arguments === 'string'
                            ? JSON.parse(call.arguments)
                            : call.arguments;
                    } catch {
                        throw new OpenAIChatError('OpenAI returned invalid function arguments', {
                            status: 502,
                            code: 'invalid_function_arguments',
                        });
                    }
                    if (!argumentsValue || typeof argumentsValue !== 'object' || Array.isArray(argumentsValue)) {
                        throw new OpenAIChatError('OpenAI returned invalid function arguments', {
                            status: 502,
                            code: 'invalid_function_arguments',
                        });
                    }
                    let output: string;
                    try {
                        output = await options.functionTool.execute(argumentsValue);
                    } catch (error: any) {
                        throw new OpenAIChatError(error?.message || 'Local function execution failed', {
                            status: 502,
                            code: 'function_execution_error',
                        });
                    }
                    /**
                     * **빈 카드는 fast-pass 하지 않는다.** 카드 펜스만 보고 돌려보내면 산문이 0줄인 막다른 길이 된다
                     * (langchain-path 와 같은 이유). 비면 아래 synthesize 경로로 떨어뜨려 모델이 질문에 답하게 한다.
                     */
                    const hasResults = cardHasResults(output);
                    if (!hasResults) emptyCardTurn = true;
                    // 이 줄은 남겨 둔다 — 카드 경로에서 값이 어디서 사라지는지 볼 수 있는 유일한 관측점이다(§6.30).
                    // (followup 산문 길이는 안 찍는다 — 빈 응답이면 아래에서 예외가 난다.)
                    // **인자도 찍는다.** 카드가 비는 원인은 대부분 도구가 아니라 **모델이 만든 검색어**에 있어서,
                    // 인자가 있어야 조회를 재현할 수 있다.
                    console.log(`[OpenAI] local tool "${options.functionTool.name}" ← ` +
                        `${JSON.stringify(argumentsValue).slice(0, 200)}`);
                    console.log(`[OpenAI] local tool "${options.functionTool.name}" → ` +
                        `${output.length}자 · cardHasResults=${hasResults} · ` +
                        `${options.functionTool.resultMode === 'fast-pass' && hasResults ? 'fast-pass' : 'synthesize(빈 카드 복구)'}`);
                    if (options.functionTool.resultMode === 'fast-pass' && hasResults) {
                        try {
                            assertSafeFastPassOutput(output, options.functionTool.cardType);
                        } catch (error: any) {
                            throw new OpenAIChatError(error?.message || 'Local function returned unsafe output', {
                                status: 502,
                                code: 'invalid_function_output',
                            });
                        }
                        return { text: output, sources: [], usage: json.usage };
                    }
                    pinnedCardOutput = output;
                    outputs.push({ type: 'function_call_output', call_id: call.call_id, output });
                }

                input = [
                    ...input,
                    ...(Array.isArray(json.output) ? json.output : []),
                    ...outputs,
                ];
                // 현재 intent는 정확히 한 로컬 함수를 강제한다. 결과 종합 단계에서는 도구를
                // 다시 노출하지 않아 무한 재호출과 공급자 전환 충돌을 원천 차단한다.
                json = await request(buildOpenAIChatRequest(options, {
                    input,
                    functionPhase: 'followup',
                    extraInstructions: [emptyCardTurn ? buildEmptyCardRules() : '', options.functionTool.webFindings?.().rules ?? ''].filter(Boolean).join('\n\n') || undefined,
                    followupWebSearch: options.functionTool.followupWebSearch,
                }), 'followup', !!options.onTextDelta);
            }
        }

        const rawText = extractText(json);
        if (!rawText) {
            // 미완료(incomplete)도 502 — 503 이면 게스트에게 "무료 이용량" 안내로 바뀌는데 로그인과 무관한 실패다.
            throw new OpenAIChatError('OpenAI returned empty response text', {
                status: 502,
                code: json.incomplete_details?.reason,
            });
        }
        const normalized = normalizeOpenAIWebCitations(json, rawText);
        // 드문 출력 흔들림 보정 — 울타리 없는 약 카드 JSON·사설 영역 인용 표지(text-repair.ts).
        normalized.text = repairOpenAIText(normalized.text);
        // 합성 모드라도 카드가 있는 intent 는 카드를 도구 출력으로 고정한다(모델 재작성 금지).
        // 약 카드는 모델이 쓰므로 URL 만 도구 값으로 되돌린다(긴 퍼센트 인코딩을 베끼다 깨뜨린다 → drug-card-urls.ts).
        if (pinnedCardOutput) normalized.text = repairDrugCardUrls(normalized.text, pinnedCardOutput);
        const found = pinnedCardOutput ? options.functionTool?.webFindings?.() : undefined;
        if (found) {
            // 번호는 서버가 이미 논문 뒤로 매겼다 — 카드 범위 밖 번호를 지우는 pinCardToProse 보다 먼저 링크로
            normalized.text = linkWebMarkers(normalized.text, found.paperCount, found.refs);
            normalized.sources = found.refs.map((r, i) => ({ ...r, citationNumber: found.paperCount + i + 1, cited: true })).filter(r => normalized.text.includes(`](${r.uri})`));
        }
        if (pinnedCardOutput && options.functionTool?.cardType) {
            const isPaper = options.functionTool.cardType === 'paper';
            normalized.text = pinCardToProse(normalized.text, pinnedCardOutput, options.functionTool.cardType, isPaper ? normalized.sources.map(s => s.uri) : []);
            if (isPaper && !found && normalized.sources.length) {
                let papers = 0;
                try { papers = JSON.parse(pinnedCardOutput.match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}')?.papers?.length ?? 0; } catch { /* 카드를 못 읽으면 1부터 */ }
                Object.assign(normalized, shiftWebCitations(normalized.text, normalized.sources, papers));
            }
        }
        return { ...normalized, usage: json.usage, cutOff: openAICutOff(json) };
    } catch (error: any) {
        if (error instanceof OpenAIChatError) throw error;
        if (error?.name === 'AbortError') throw new OpenAIChatError('OpenAI request timed out', { status: 504, code: 'timeout' });
        throw new OpenAIChatError(error?.message || 'OpenAI network request failed', { code: 'network_error' });
    }
}
