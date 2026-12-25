/**
 * 공급자 응답에서 토큰·검색 횟수만 꺼낸다 — 숫자 외에는 읽지 않는다. LangSmith(tracing.ts)와 사용량 집계(model-usage.ts)가 같이 쓴다.
 *
 * `output_tokens` 는 **청구되는 출력 전부**(생각 포함)이고 생각은 `output_token_details.reasoning` 에 따로 적는다.
 * 🔴 Gemini 의 `candidatesTokenCount` 에는 생각이 들어 있지 않다 — 그것만 읽으면 비용이 실제보다 적게 나온다(12-25).
 */
type Usage = {
    input_tokens: number; output_tokens: number; total_tokens: number;
    input_token_details?: { cache_read?: number; cache_creation?: number }; output_token_details?: { reasoning: number };
};
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === 'object' ? v as Rec : null);

const make = (input: number | null, output: number | null, total: number | null, cached: number | null, thoughts: number | null, written: number | null = null): Usage | null => {
    if (input === null && output === null) return null;
    const u: Usage = { input_tokens: input ?? 0, output_tokens: output ?? 0, total_tokens: total ?? (input ?? 0) + (output ?? 0) };
    if (cached || written) u.input_token_details = { ...(cached ? { cache_read: cached } : {}), ...(written ? { cache_creation: written } : {}) };
    if (thoughts) u.output_token_details = { reasoning: thoughts };
    return u;
};

export const usageOf = (outputs: unknown): Usage | null => {
    const seen = new Set<unknown>();
    const walk = (o: unknown, depth: number): Usage | null => {
        const x = rec(o);
        if (!x || depth > 6 || seen.has(x)) return null;
        seen.add(x);
        // LangChain 메시지 — 답 토큰만 주고 생각은 합계에만 들어 있다
        const um = rec(x.usage_metadata);
        if (um) {
            const i = num(um.input_tokens), out = num(um.output_tokens), total = num(um.total_tokens);
            const thoughts = total !== null ? Math.max(0, total - (i ?? 0) - (out ?? 0)) : 0;
            const u = make(i, out !== null || thoughts ? (out ?? 0) + thoughts : null, total, num(rec(um.input_token_details)?.cache_read), thoughts);
            if (u) return u;
        }
        // Gemini SDK — 검색·도구 결과로 다시 넣은 토큰도 입력이다
        const gm = rec(x.usageMetadata);
        if (gm) {
            const i = num(gm.promptTokenCount), out = num(gm.candidatesTokenCount), thoughts = num(gm.thoughtsTokenCount), tool = num(gm.toolUsePromptTokenCount);
            const u = make(i !== null || tool ? (i ?? 0) + (tool ?? 0) : null, out !== null || thoughts ? (out ?? 0) + (thoughts ?? 0) : null, num(gm.totalTokenCount), num(gm.cachedContentTokenCount), thoughts);
            if (u) return u;
        }
        // OpenAI Responses — reasoning 은 output_tokens 안에, 캐시에 새로 쓴 입력(단가가 다르다)은 input_tokens 안에 들어 있다
        const ou = rec(x.usage);
        if (ou) {
            const u = make(num(ou.input_tokens), num(ou.output_tokens), num(ou.total_tokens), num(rec(ou.input_tokens_details)?.cached_tokens), num(rec(ou.output_tokens_details)?.reasoning_tokens), num(rec(ou.input_tokens_details)?.cache_write_tokens));
            if (u) return u;
        }
        // LangChain `llm_output.tokenUsage`
        const tu = rec(x.tokenUsage);
        if (tu) {
            const u = make(num(tu.promptTokens), num(tu.completionTokens), num(tu.totalTokens), null, null);
            if (u) return u;
        }
        for (const v of Object.values(x)) { const u = walk(v, depth + 1); if (u) return u; }
        return null;
    };
    return walk(outputs, 0);
};

/** 이 응답에서 실제로 돈 웹 검색 횟수 — 검색을 켰어도 모델이 안 쓰면 0. 검색어 자체는 돌려주지 않는다 */
export const searchCountOf = (response: unknown): number => {
    const x = rec(response);
    if (Array.isArray(x?.output)) return x.output.filter(item => {
        const it = rec(item), action = rec(it?.action)?.type;
        // 페이지 열기·찾기는 검색이 아니다
        return it?.type === 'web_search_call' && (action === undefined || action === 'search');
    }).length;
    const gm = Array.isArray(x?.candidates) ? rec(rec(x.candidates[0])?.groundingMetadata) : null;
    if (!gm) return 0;
    if (Array.isArray(gm.webSearchQueries) && gm.webSearchQueries.length) return gm.webSearchQueries.length;
    return Array.isArray(gm.groundingChunks) && gm.groundingChunks.length ? 1 : 0;
};
