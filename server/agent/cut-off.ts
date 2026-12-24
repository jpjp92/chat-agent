/**
 * 답이 끝까지 오지 않고 끊긴 까닭 — 두 공급자의 종료 표시를 한 이름으로.
 * 끊긴 글도 답으로 보여 주고 저장하지만(다시 부르면 같은 글이 두 번 찍힌다), 완성된 답과 구분은 되어야 한다.
 */
export const CUT_OFF_REASONS = ['length', 'filter', 'stream'] as const;
export type CutOff = (typeof CUT_OFF_REASONS)[number];

/** Gemini `finishReason` (SDK·LangChain 같은 값) */
export const geminiCutOff = (finishReason: unknown): CutOff | undefined =>
    finishReason === 'MAX_TOKENS' ? 'length'
        : typeof finishReason === 'string' && /^(SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII)$/.test(finishReason) ? 'filter' : undefined;

/** OpenAI Responses — 스트림이 끊겨 우리가 만든 `partial`, 또는 `status: incomplete` */
export const openAICutOff = (json: { partial?: unknown; status?: unknown; incomplete_details?: { reason?: unknown } | null }): CutOff | undefined => {
    if (json.partial) return 'stream';
    if (json.status !== 'incomplete') return undefined;
    return json.incomplete_details?.reason === 'max_output_tokens' ? 'length' : json.incomplete_details?.reason === 'content_filter' ? 'filter' : 'stream';
};
