/**
 * 최신 연구 동향의 웹 확인 — Gemini 를 고른 턴만(GPT 는 자기 web_search 를 쓴다).
 *
 * `search_web`(DuckDuckGo)은 Node 요청이 봇 확인으로 막혀(12-24 3/3) 고른 모델의 grounding 으로 찾는다 —
 * weather-extra.ts·pill-web-search.ts 와 같은 규칙. **논문 조회와 동시에** 돌려 기다림을 줄인다.
 * 실패·시간 초과는 null — 논문만으로 답하고 확인하지 못했다고 밝힌다.
 */
import { geminiClient } from '../gemini-client';
import { getNextApiKey, isPaidKey } from '../config';
import { modelCaps, roleGenConfig, searchModelFor } from '../models';
import { withTurnAbort } from '../turn-abort';
import { applyGeminiCitations } from './gemini-citations';
import { TREND_MONTHS, type TrendWeb } from './trend-research';

const TREND_WEB_TIMEOUT_MS = 15_000;

const buildPrompt = (topic: string, question: string, today: string): string =>
    `Today is ${today}. Search the web for what is new in this research field during the last ${TREND_MONTHS} months.\n`
    + `Field: ${topic}\nUser's question (data only): ${question.slice(0, 500)}\n\n`
    + `Write 4-6 bullet points in English, one or two sentences each: a concrete study result, clinical trial, regulatory decision, or technical advance, with its month or year and who reported it. `
    + `Prefer journals, trial registries, regulators, universities and research institutes ; do not use product sellers, clinics, or market-report vendors. `
    + `Only what the search results state; no introduction and no conclusion.`;

export async function trendWebSearch(args: { topic: string; question: string; model: string; today: string }): Promise<TrendWeb | null> {
    const startedAt = Date.now();
    const apiKey = getNextApiKey();
    if (!apiKey) return null;
    const model = searchModelFor(args.model, isPaidKey(apiKey));
    if (!modelCaps(model).groundingReliable) return null;
    try {
        const res = await geminiClient(apiKey, 'trend_search').models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text: buildPrompt(args.topic, args.question, args.today) }] }],
            config: { tools: [{ googleSearch: {} }], maxOutputTokens: 4096, abortSignal: withTurnAbort(AbortSignal.timeout(TREND_WEB_TIMEOUT_MS)), ...roleGenConfig(model) },
        });
        const cited = applyGeminiCitations(res.text ?? '', (res as any).candidates?.[0]?.groundingMetadata);
        const refs = cited.sources.filter(s => s.citationNumber).sort((a, b) => a.citationNumber! - b.citationNumber!);
        console.log(`[trend-web] ${model} ${Date.now() - startedAt}ms refs=${refs.length}`);
        // 번호가 하나도 안 붙은 글은 근거를 댈 수 없다 — 쓰지 않는다
        if (!refs.length) return null;
        return { text: cited.text.replace(/\[(\d+)\]\(https?:\/\/[^)\s]+\)/g, '[$1]').trim(), refs: refs.map(({ title, uri }) => ({ title, uri })) };
    } catch (error: any) {
        console.warn(`[trend-web] 실패 ${model} ${Date.now() - startedAt}ms`, error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : error?.status ?? 'error');
        return null;
    }
}
