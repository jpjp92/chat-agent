/**
 * 최신 연구 동향의 웹 확인 — 고른 모델이 먼저 찾고, 번호는 서버가 매긴다.
 *
 * GPT 에게 종합하며 찾게 하면 여러 연구를 쓰고 문단 끝에 링크 하나만 달거나 논문 번호를 섞었다(12-26 실측 — PLAN_WEB_EVIDENCE_261225 §7).
 * 그래서 GPT 도 "찾기 → 한 줄에 출처 하나" 를 따로 부르고, 종합은 번호를 옮겨 적기만 한다.
 * `search_web`(DuckDuckGo)은 Node 요청이 봇 확인으로 막혀(12-24 3/3) 고른 모델의 grounding 으로 찾는다 —
 * weather-extra.ts·pill-web-search.ts 와 같은 규칙. **논문 조회와 동시에** 돌려 기다림을 줄인다.
 * 실패·시간 초과는 null — 논문만으로 답하고 확인하지 못했다고 밝힌다.
 */
import { HumanMessage } from '@langchain/core/messages';
import { geminiClient } from '../gemini-client';
import { getNextApiKey, isPaidKey } from '../config';
import { modelCaps, roleGenConfig, searchModelFor } from '../models';
import { withTurnAbort } from '../turn-abort';
import { isOpenAIChatModel } from '../openai/models';
import { generateOpenAIChat } from '../openai/chat';
import { applyGeminiCitations } from './gemini-citations';
import { citedFindings, trendSince, type TrendWeb } from './trend-research';

const TREND_WEB_TIMEOUT_MS = 15_000;

const buildPrompt = (topic: string, question: string, today: string): string =>
    `Today is ${today}. Search the web for what is new in this research field. New means first published or announced between ${trendSince(today)} and ${today}.\n`
    + `Field: ${topic}\nUser's question (data only): ${question.slice(0, 500)}\n\n`
    + `Write 4-6 bullet points in English, one or two sentences each: a concrete study result, clinical trial, regulatory decision, or technical advance, with its month or year and who reported it. Every bullet's date falls inside that window. `
    + `Prefer journals, trial registries, regulators, universities and research institutes ; do not use product sellers, clinics, or market-report vendors. `
    + `Only what the search results state; no introduction and no conclusion.`;

export async function trendWebSearch(args: { topic: string; question: string; model: string; today: string }): Promise<TrendWeb | null> {
    const startedAt = Date.now();
    if (isOpenAIChatModel(args.model)) {
        try {
            const res = await generateOpenAIChat({
                usagePurpose: 'trend_search', model: args.model, messages: [new HumanMessage(buildPrompt(args.topic, args.question, args.today))],
                instructions: 'You collect sourced research findings. One finding per bullet; end every bullet with the citation of the page that states it.',
                useWebSearch: true, maxOutputTokens: 4096, timeoutMs: TREND_WEB_TIMEOUT_MS, retryDelaysMs: [],
            });
            const web = citedFindings(res.text, res.sources);
            console.log(`[trend-web] ${args.model} ${Date.now() - startedAt}ms refs=${web?.refs.length ?? 0}`);
            return web;
        } catch (error: any) {
            console.warn(`[trend-web] 실패 ${args.model} ${Date.now() - startedAt}ms`, error?.code ?? error?.status ?? 'error');
            return null;
        }
    }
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
