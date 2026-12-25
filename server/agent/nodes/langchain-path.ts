import { AgentStateType } from "../state";
import { type LangName, pickByLang } from "../lang";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { getNextApiKey, getRoleApiKey, markKeyInvalid, isPaidKey, API_KEYS } from "../../config";
import { trackUsage } from "../../model-usage";
import { ROLE_MODEL, usesThinkingLevel, lowestThinkingLevel, supportsThinkingLevel } from "../../models";
import { identifyPillTool, searchWebTool } from "../tools";
import { searchDrugInfoTool } from "../drug-info-tool";
import { pharmacyTool } from "../pharmacy-tool";
import { hospitalTool } from "../hospital-tool";
import { vetTool } from "../vet-tool";
import { lawTool } from "../law-tool";
import { movieTool } from "../movie-tool";
import { weatherTool } from "../weather-tool";
import { withQuestionArg } from '../paper-title';
import { paperTool } from "../paper-tool";
import { arxivTool } from "../arxiv-tool";
import { cardHasResults, linkWebMarkers, pinCardToProse } from "../card-tool-output";
import { buildTrendWebBlock, isTrendTurn, withRecencyArg, type TrendWeb, type WebRef } from "../trend-research";
import { trendWebSearch } from "../trend-web-search";
import { emitStatus } from "../status-event";
import { SystemMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { pillNeedsRetake, pillRetakeMessage, pillUnverifiedFace } from "./pill-vision-normalize";
import { pillNoMatchMessage, pillLookupErrorMessage, extractPillMatchType, pillCandidateTableMessage, pillWebCandidateMessage, shouldTryPillWebFallback, buildPillWebQuery } from "./pill-messages";
import { isTimeoutError, isAuthError, markRateLimitKey } from "./retry";
import { isOpenAIChatModel } from "../../openai/models";
import type { DowngradeBy, RetryReason } from "../turn-log";
import { shouldAddWebSearchToPaperFollowup } from "../search-signals";
import { pillWebSearch } from "../pill-web-search";
import { toLangChainSafeMessages } from "./sdk-contents";
import { isTurnAborted, withTurnAbort } from "../../turn-abort";

// LangChain 호출 1회 상한 — 행(fetch 끊김 시 ~5분) 방지. 25s 넘게 무응답이면 끊고 키 로테이션으로 넘긴다.
const LC_CALL_TIMEOUT_MS = 25_000;

/**
 * LangChain 생성 경로.
 *
 * 로컬 도구가 필요한 인텐트(useLangChain=true)이거나, SDK 경로가 완전히 실패한 뒤의
 * 비스트리밍 폴백(sdkSuccess=false)일 때 들어온다. 처리하는 것:
 * SDK 실패 시 YouTube 가드, fast-pass 카드 우회, 약 직접 조회, 도구
 * 바인딩 + 호출, 키 로테이션 재시도.
 *
 * 제어 흐름은 전부 종단이다: 모든 분기가 `{ messages }` 를 반환하거나 throw 하므로
 * 호출부는 `return await runLangChainPath(...)` 로 부른다.
 *
 * `finalInstruction` 은 여기서만 바뀐다(약 직접 조회가 DB 결과를 붙임).
 * 호출부는 이후 읽지 않으므로 따로 반환하지 않는다.
 */
export const runLangChainPath = async (args: {
    state: AgentStateType;
    finalInstruction: string;
    resolvedModel: string;
    apiKey: string;
    systemInstructionBase: string;
    useLangChain: boolean;
    sdkSuccess: boolean;
    isYoutubeRequest: boolean;
    hasVideoData: boolean;
    /** 키를 바꿔 다시 부를 때 사유를 알린다 — [turn].retryReasons */
    onRetry?: (reason: RetryReason) => void;
    /** 이번에 실제로 부르는 모델 — 고른 모델과 다르면 까닭도([turn].model·downgradeBy) */
    onModel?: (model: string, downgradeBy?: DowngradeBy) => void;
    /** 최신 동향 웹 확인 — 논문 조회와 함께 시작해 종합 때 받는다. 두 호출이 같은 턴의 다른 노드 실행이라 호출부가 들고 있는다 */
    trendWeb?: { pending?: Promise<TrendWeb | null> };
    /** 종합에 쓸 웹 출처(번호 = 카드 논문 수 + 순번) — 본문보다 먼저 알려야 번호가 링크로 나간다 */
    onWebRefs?: (refs: (WebRef & { citationNumber: number })[]) => void;
    langName: LangName;
}): Promise<{ messages: any[] }> => {
    const { state, resolvedModel, apiKey, useLangChain, sdkSuccess, isYoutubeRequest, hasVideoData, langName } = args;
    let finalInstruction = args.finalInstruction;

    // LangChain 경로: drug_id·drug_info 인텐트는 커스텀 DB/식별 도구가 필요하다.
    // 참고: 약 외 인텐트에선 SDK 가 완전히 실패했을 때의 비스트리밍 폴백이다.
    if (!useLangChain && !sdkSuccess) {
        console.error('[LangGraph] SDK path failed for intent:', state.intent, '— falling back to LangChain (no streaming)');
        // YouTube 영상 분석은 LangChain 이 지원하지 않는 fileData 를 쓴다.
        // 그대로 내려가면 실제 영상 요약이 아니라 지어낸 내용이 나온다.
        // 잘못된 내용 대신 다시 시도하라는 분명한 오류 문구를 돌려준다.
        if (isYoutubeRequest && hasVideoData) {
            // 언어는 langName 으로 직접 받는다(server/agent/lang.ts) — 시스템 프롬프트 본문에서 역추출하지 않는다.
            const YT_ERR: Record<LangName, string> = {
                Korean:  'YouTube 영상 분석 서비스가 일시적으로 불안정합니다. 잠시 후 다시 시도해주세요.',
                English: 'YouTube video analysis is temporarily unavailable. Please try again in a moment.',
                Spanish: 'El análisis de video de YouTube no está disponible temporalmente. Por favor, inténtelo de nuevo en un momento.',
                French:  'L\'analyse vidéo YouTube est temporairement indisponible. Veuillez réessayer dans un instant.',
            };
            return { messages: [new AIMessage(pickByLang(YT_ERR, langName))] };
        }
    }
    // 도구 의도는 역할 호출(역할 모델) — 게스트도 유료 키부터. SDK 실패 폴백은 사용자 모델이라 종전 로테이션.
    let lcApiKey = (useLangChain ? getRoleApiKey() : getNextApiKey()) ?? apiKey;
    let lcAttempt = 0;
    // 논문 종합을 고른 모델로 부르다 실패했나 — 그 뒤로는 역할 모델이 답한다
    let synthFellBack = false;
    const trend = isTrendTurn(state);
    let webRefs: WebRef[] = [];
    let trendPaperCount = 0;
    let webData = '';
    if (trend && args.trendWeb?.pending) {
        await emitStatus('searching');
        const web = await args.trendWeb.pending;
        const card = [...state.messages].reverse().map((m: any) => String(m.content ?? '').match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1]).find(Boolean);
        try { trendPaperCount = JSON.parse(card ?? '{}')?.papers?.length ?? 0; } catch { /* 카드 없음 — 웹 번호는 1부터 */ }
        const block = buildTrendWebBlock(web, trendPaperCount);
        finalInstruction += block.rules;
        webData = block.data;
        webRefs = web?.refs ?? [];
        if (webRefs.length) args.onWebRefs?.(webRefs.map((r, i) => ({ ...r, citationNumber: trendPaperCount + i + 1 })));
    }

    while (lcAttempt < API_KEYS.length) {
        let onSelectedSynth = false;
        try {
            // 모델 선택 원칙: LangChain 경로 인텐트는 전부 외부 API 도구 기반(MFDS·약국·병원·동물병원·
            // 법령·영화)이라 핵심은 API 데이터지 모델 추론이 아니다 → 빠른 역할 모델(ROLE_MODEL)을 쓴다.
            // (느린 기본 모델로 돌리면 도구 응답 전반이 느려진다 → DEV_260530)
            //   · fast-pass(출력 폐기, 카드=툴 JSON): 그 모델의 최저 thinking — 순수 tool-router.
            //   · 합성(drug_info·drug_id·law_qa·논문): `low` 캡.
            //   · 비-도구 호출(=SDK 완전 실패 폴백)만 resolvedModel 보존.
            //   · 예외 — **논문 종합**(도구 결과를 받은 뒤)은 고른 모델이 쓴다: 여러 초록을 엮는 글이라 추론이 품질을
            //     가른다. 조회(도구 인자)는 그대로 역할 모델(PLAN_PAPER_SYNTH_MODEL_261224).
            const FAST_PASS_INTENTS = new Set(["pharmacy_search", "hospital_search", "vet_search", "movie_search", "law_search", "weather"]);
            const SYNTH_TOOL_INTENTS = new Set(["drug_id", "drug_info", "law_qa", "paper_search", "arxiv_search"]);
            // 산문은 모델이, 카드는 도구 출력이 그대로 간다.
            const PINNED_CARD_INTENTS = { paper_search: "paper", arxiv_search: "paper" } as const;
            const isToolIntent = FAST_PASS_INTENTS.has(state.intent) || SYNTH_TOOL_INTENTS.has(state.intent);
            const lastMsg = state.messages[state.messages.length - 1];
            const isPaperSynth = state.intent in PINNED_CARD_INTENTS && lastMsg._getType() === 'tool' && !isOpenAIChatModel(resolvedModel);
            const useSelectedModel = !isToolIntent || (isPaperSynth && !synthFellBack);
            const pathModel = useSelectedModel ? resolvedModel : ROLE_MODEL;
            onSelectedSynth = isPaperSynth && useSelectedModel && resolvedModel !== ROLE_MODEL;
            if (isToolIntent) args.onModel?.(pathModel, synthFellBack ? 'unavailable' : 'tool_intent');
            // 계열(isThreeXFlash)이 아니라 측정표로 고른다 — 3.5 Flash-Lite 는 3.x 계열 목록에 없어
            // 계열로 판정하면 2.5 용 `thinkingBudget: 0` 이 나가 400 이 된다.
            const levelLcModel = usesThinkingLevel(pathModel);
            // fast-pass 는 도구 인자만 고르면 된다(출력 폐기) → 그 모델의 최저. 합성은 `low` 캡(없으면 최저).
            // 고른 모델의 종합은 SDK 경로와 같이 그 모델의 최저(지연).
            const lcLevel = FAST_PASS_INTENTS.has(state.intent) || onSelectedSynth
                ? lowestThinkingLevel(pathModel)
                : supportsThinkingLevel(pathModel, 'low') ? 'low' : lowestThinkingLevel(pathModel);
            console.log(`[LangGraph] LangChain path: intent=${state.intent} → model=${pathModel}${isToolIntent ? ' (tool intent)' : ''}`);
            const llm = new ChatGoogleGenerativeAI({
                model: pathModel,
                apiKey: lcApiKey,
                ...(levelLcModel
                    ? { thinkingConfig: { thinkingLevel: lcLevel!.toUpperCase() as any } }
                    : { temperature: 0.2, topP: 0.8, topK: 40, ...(FAST_PASS_INTENTS.has(state.intent) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) }),
                // 약 카드 JSON 은 짧다 — 8192 면 충분하고 생성 시간도 줄인다
                maxOutputTokens: 8192,
                maxRetries: 0,
            });

            // Fast-pass: 약국·병원 도구 등이 성공했으면 최종 LLM 생성을 건너뛴다
            // 논문 종합 단계 웹검색 판정용 — 최신 human 발화. ToolMessage 이후에는 lastMsg 가
            // 도구 결과라 마지막 메시지로는 사용자의 요청을 알 수 없다.
            const latestUserTextForTools = (() => {
                const h = [...state.messages].reverse().find((m: any) => m._getType() === 'human');
                if (!h) return '';
                return Array.isArray(h.content)
                    ? (h.content as any[]).filter((p: any) => p?.type === 'text').map((p: any) => p.text ?? '').join('')
                    : String(h.content ?? '');
            })();
            if (state.intent === "drug_id" && lastMsg._getType() === "tool" && lastMsg.name === "identify_pill") {
                const toolContent = (() => {
                    if (typeof lastMsg.content === 'string') return lastMsg.content;
                    if (Array.isArray(lastMsg.content)) return (lastMsg.content as any[]).map((p: any) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('');
                    return '';
                })();
                if (toolContent.includes('약학정보원 DB에서 일치하는 약품을 찾지 못했습니다')) {
                    console.log('[LangGraph] Fast-passing identify_pill no-match result');
                    return {
                        messages: [new AIMessage(pillNoMatchMessage(state.pillData))]
                    };
                }
                if (toolContent.includes('약학정보원 DB 조회 중 오류가 발생했습니다')) {
                    console.log('[LangGraph] Fast-passing identify_pill lookup-error result');
                    return {
                        messages: [new AIMessage(pillLookupErrorMessage)]
                    };
                }
            }
            if (state.intent === "pharmacy_search" && lastMsg._getType() === "tool" && lastMsg.name === "pharmacyTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:pharmacy') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing pharmacyTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }
            if (state.intent === "hospital_search" && lastMsg._getType() === "tool" && lastMsg.name === "hospitalTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:hospital') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing hospitalTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }
            if (state.intent === "vet_search" && lastMsg._getType() === "tool" && lastMsg.name === "vetTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:vet') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing vetTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }
            if (state.intent === "law_search" && lastMsg._getType() === "tool" && lastMsg.name === "lawTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:law') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing lawTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }
            if (state.intent === "movie_search" && lastMsg._getType() === "tool" && lastMsg.name === "movieTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:movie') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing movieTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }
            if (state.intent === "weather" && lastMsg._getType() === "tool" && lastMsg.name === "weatherTool") {
                const toolContent = typeof lastMsg.content === 'string' ? lastMsg.content : '';
                if (toolContent.includes('```json:weather') && cardHasResults(toolContent)) {
                    console.log('[LangGraph] Fast-passing weatherTool: Bypassing final LLM generation');
                    return { messages: [new AIMessage("")] };
                }
            }

            let directPillLookupDone = false;
            if (state.intent === "drug_id" && state.pillData && lastMsg._getType() !== "tool") {
                // 각인을 못 읽었고 사진도 나쁘면 색상·모양 후보 대신 재촬영 — 검색을 건너뛰어 지연도 준다(P1-3)
                if (pillNeedsRetake(state.pillData)) {
                    console.log('[LangGraph] Pill retake requested:', state.pillData.image_quality, state.pillData.front_status, state.pillData.back_status);
                    return { messages: [new AIMessage(pillRetakeMessage)] };
                }
                console.log('[LangGraph] Direct identify_pill lookup from vision data');
                const pillLookupResult = await identifyPillTool.invoke({
                    imprint_front: state.pillData.imprint_front ?? "",
                    imprint_back: state.pillData.imprint_back ?? "",
                    color: state.pillData.color ?? "",
                    shape: state.pillData.shape ?? "",
                    form: state.pillData.form ?? "",
                    imprint_alternatives: state.pillData.imprint_alternatives ?? [],
                });
                const pillLookupText = (() => {
                    if (typeof pillLookupResult === 'string') return pillLookupResult;
                    // LangChain 이 ToolMessage 객체를 돌려줄 수 있다 — .content 추출
                    const c = (pillLookupResult as any)?.content;
                    if (typeof c === 'string') return c;
                    if (Array.isArray(c)) return c.map((p: any) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('');
                    return String(pillLookupResult ?? '');
                })();
                directPillLookupDone = true;

                // 두 DB 모두 0건: 각인을 읽었으면 웹까지 간다(전엔 여기서 끝나 웹 게이트에 닿지 못했다 — PLAN_PILL_IDENTIFY_261128 G8).
                // 각인이 없으면 웹에 던질 키가 없으니 지금처럼 바로 끝낸다 — 불필요한 검색 지연을 만들지 않는다.
                let pillWebEngaged = false;
                const pillNoMatch = pillLookupText.includes('약학정보원 DB에서 일치하는 약품을 찾지 못했습니다');
                if (pillNoMatch && !shouldTryPillWebFallback('none', state.pillData)) {
                    console.log('[LangGraph] Direct identify_pill no-match result');
                    return { messages: [new AIMessage(pillNoMatchMessage(state.pillData))] };
                }
                if (pillLookupText.includes('약학정보원 DB 조회 중 오류가 발생했습니다')) {
                    console.log('[LangGraph] Direct identify_pill lookup-error result');
                    return { messages: [new AIMessage(pillLookupErrorMessage)] };
                }
                const pillMatchType = pillNoMatch ? 'none' : extractPillMatchType(pillLookupText);
                if (pillMatchType && pillMatchType !== 'exact') {
                    // ── 웹 폴백 ──────────────────────────────────────────────────
                    // 각인을 읽었는데 식약처 DB 에 없을 때만. 식약처는 각인 텍스트를 8.7% 만
                    // 제공하지만 웹(약학정보원·드러그인포)은 각인으로 색인돼 있다 →
                    // **그 필드에 한해 더 나은 소스**로 간다. pill-messages.ts 상단 주석 참조.
                    //
                    // 모델에 검색 **도구**를 주지 않는다. `allTools` 가 `directPillLookupDone`
                    //    일 때 `[]` 인 이유가 generator → search → generator 재귀 방지이므로,
                    //    검색은 여기서 **결정론적으로** 한 번 돌리고 결과만 넘긴다.
                    let pillWebText = '';
                    // 각 경계마다 로그를 남긴다 — 게이트에서 막힌 건지 검색이 빈 건지
                    //    구분되지 않으면 "웹 폴백이 안 된다"는 관측만 남고 원인을 못 좁힌다.
                    const willSearch = shouldTryPillWebFallback(pillMatchType, state.pillData);
                    console.log('[LangGraph] Pill web fallback gate:', JSON.stringify({
                        matchType: pillMatchType,
                        imprint_front: state.pillData?.imprint_front ?? null,
                        imprint_back: state.pillData?.imprint_back ?? null,
                        willSearch,
                    }));
                    if (willSearch) {
                        const q = buildPillWebQuery(state.pillData);
                        try {
                            // 1차: 사용자 모델의 검색(grounding / web_search) — DDG 는 Node 요청이 봇 확인으로 막혔다(11-28).
                            // 모델 검색을 못 쓰는 경우(무료 키 등)에만 2차로 DDG.
                            const modelResult = await pillWebSearch(q, state.model || resolvedModel);
                            // 모델 검색이 후보를 냈으면 **서버가 표로 바로 답한다** — 생성 모델에 다시 넘기면 규칙 충돌로
                            // 웹 후보를 버렸다(11-28 위더스세픽스캡슐 사례). 생성 호출이 하나 빠져 더 빠르다.
                            if (modelResult && modelResult.candidates.length > 0) {
                                console.log('[LangGraph] Pill web candidates → 서버 표:', modelResult.candidates.length);
                                return { messages: [new AIMessage(pillWebCandidateMessage(state.pillData, modelResult.candidates, pillNoMatch ? '' : pillLookupText, pillMatchType))] };
                            }
                            // 모델 검색이 돌았는데 각인 일치 후보가 없으면 DDG 를 또 돌리지 않는다(지연·같은 결과)
                            const r = modelResult ? '' : await searchWebTool.invoke({ query: q });
                            const t = typeof r === 'string' ? r : String((r as any)?.content ?? '');
                            console.log('[LangGraph] Pill web fallback search:', JSON.stringify({
                                q, len: t.length, hasUrl: /https?:\/\//.test(t), head: t.slice(0, 120),
                            }));
                            // 출처 URL 이 없는 결과는 쓰지 않는다 — 근거 없이 약 이름을 말하면
                            // 그게 정확히 "시각적 유사성을 기반으로…" 날조 자리다.
                            if (t && /https?:\/\//.test(t)) pillWebText = t;
                            else console.log('[LangGraph] Pill web fallback: 출처 URL 없는 결과 — 폐기');
                        } catch (e: any) {
                            console.warn('[LangGraph] Pill web fallback 실패:', e?.message);
                        }
                    }

                    if (!pillWebText && pillNoMatch) {
                        console.log('[LangGraph] Direct identify_pill no-match result (web empty)');
                        return { messages: [new AIMessage(pillNoMatchMessage(state.pillData))] };
                    }
                    if (!pillWebText) {
                        console.log('[LangGraph] Direct identify_pill non-exact result:', pillMatchType);
                        return { messages: [new AIMessage(pillCandidateTableMessage(state.pillData, pillMatchType, pillLookupText))] };
                    }

                    // 웹 결과가 있으면 즉시 반환하지 않고 모델이 종합하게 한다.
                    // ①(문구 정직성)이 여기서 무너지지 않도록 **말해야 할 사실을 규칙으로 못 박는다.**
                    console.log('[LangGraph] Pill web fallback engaged:', pillMatchType);
                    pillWebEngaged = true;
                    finalInstruction += `\n\n[MFDS_IMPRINT_NOT_FOUND]\n`
                        + `사용자 알약의 각인은 "${[state.pillData?.imprint_front, state.pillData?.imprint_back].map((v: any) => String(v ?? '').trim()).filter(Boolean).join(' / ')}" 이고, 식품의약품안전처 DB 에서 이 각인으로 등록된 약품을 찾지 못했다.\n`
                        + `식약처 DB 는 전체 품목의 약 8.7% 에만 각인 텍스트를 제공한다(정보 부재이지 무각인이 아니다).\n\n`
                        + `[MFDS_COLOR_SHAPE_CANDIDATES]\n${pillNoMatch ? '(색상·모양 기준 후보도 없음)' : pillLookupText}\n\n`
                        + `[PROVIDED_WEB_DATA]\n${pillWebText}\n\n`
                        + `[DRUG_ID_WEB_FALLBACK_RULES]\n`
                        + `- 첫 문장에서 반드시 밝힐 것: 식약처 DB 에서 해당 각인을 찾지 못했고, 아래는 웹 검색 결과라는 사실.\n`
                        + `- 약품명을 제시할 때는 반드시 [PROVIDED_WEB_DATA] 의 출처 링크를 함께 달 것. 링크를 댈 수 없는 약품명은 쓰지 말 것.\n`
                        + `- [PROVIDED_WEB_DATA] 에 각인이 일치하는 제품이 있으면 "웹에서 각인이 일치하는 후보" 로 출처 링크와 함께 먼저 보여 줄 것 — 확정이 아니라 후보다. 비전이 읽은 모양·로고 글자가 웹 결과와 조금 달라도(타원형↔장방형, 로고 오독) 각인 글자가 같으면 버리지 말 것.\n`
                        + `- [PROVIDED_WEB_DATA] 에 각인 일치 근거가 없을 때만 "웹에서도 확정하지 못했다"고 말할 것. 학습 지식으로 채우지 말 것.\n`
                        + `- 제품명과 제조사는 "제품명 — 제조사" 로 쓴다(괄호로 감싸지 않는다).\n`
                        + `- 시각적 유사성이나 추측으로 약품명을 만들어내지 말 것.\n`
                        + `- [MFDS_COLOR_SHAPE_CANDIDATES] 는 각인을 쓰지 않은 색상·모양 기준 참고 후보다. 각인 기준 결과인 것처럼 쓰지 말 것.\n`
                        + `- json:drug 카드는 만들지 말 것.\n`
                        + `- 마지막에 약사 또는 의사 확인을 권고할 것.\n`;
                    directPillLookupDone = true;
                }

                // 웹 폴백이 붙었으면 "DB 결과만 유일한 출처" 줄을 빼야 한다 — 이 줄이 웹 규칙 **뒤에** 붙어 웹 후보를 덮어썼다
                // (11-28: 웹 검색이 세픽심 캡슐 후보를 찾았는데 답은 "웹에서도 확정 못 함" + 색상·모양 후보만)
                const candidateSourceRule = pillWebEngaged
                    ? '- Candidates come from [PROVIDED_WEB_DATA] (imprint match, with links) first, then the database result as color/shape reference only.'
                    : '- Use the database result above as the only source for the pill candidate list.';
                finalInstruction += `\n\n[IDENTIFY_PILL_DATABASE_RESULT]\n${pillLookupText}\n\n[DRUG_ID_RESPONSE_RULES]\n- Do NOT include or reproduce the raw vision extraction JSON.\n${candidateSourceRule}\n- Generate a json:drug card ONLY when match_type is exact.`;
                const unverifiedFace = pillMatchType === 'exact' ? pillUnverifiedFace(state.pillData) : null;
                if (unverifiedFace) {
                    // 카드 판정표(P1-4): 한 면만 확인한 단일 후보는 카드를 내되 확인 못 한 면을 밝힌다
                    finalInstruction += `\n- After the card, add one Korean line: "${unverifiedFace} 각인은 사진으로 확인하지 못했습니다 — ${unverifiedFace}도 확인해 주세요."`;
                }
            }

            let allTools: any[] = [];
            if (state.intent === "drug_id") {
                // 약 이미지 식별은 위에서 이미 결정론 DB 조회를 했다.
                // 여기서 도구를 더 노출하지 않는다 — 그러면 모델이
                // generator → 검색/식별 도구 → generator 재귀에 빠질 수 있다.
                allTools = directPillLookupDone ? [] : [identifyPillTool, searchWebTool];
            } else if (state.intent === "drug_info") {
                allTools = [searchDrugInfoTool, searchWebTool];
            } else if (state.intent === "pharmacy_search") {
                allTools = [pharmacyTool];
            } else if (state.intent === "hospital_search") {
                allTools = [hospitalTool];
            } else if (state.intent === "vet_search") {
                allTools = [vetTool];
            } else if (state.intent === "law_search" || state.intent === "law_qa") {
                allTools = [lawTool];
            } else if (state.intent === "movie_search") {
                allTools = [movieTool];
            } else if (state.intent === "paper_search" || state.intent === "arxiv_search") {
                // 조회는 논문 도구 **단독·강제**로 끝내고, ToolMessage 이후 종합 단계에서만 웹 검색을 더한다.
                // 1차에 둘 다 주면 아래 forcedTool(단일 도구일 때)이 풀려 모델이 논문 도구를 안 부를 수 있다.
                // OpenAI 의 withExplicitSearchFollowup 과 같은 구조 — 라우터가 미끄러져도 사용자의 명시 검색 요청이
                // 사라지지 않게 하는 2차 방어다 → DEV_260902 §9.3
                const paperCardTool = state.intent === "paper_search" ? paperTool : arxivTool;
                // 최신 동향의 종합엔 도구가 필요 없다 — 웹은 이미 확인했고, 다시 조회하면 기다림만 는다
                allTools = trend && lastMsg._getType() === 'tool' ? [] : shouldAddWebSearchToPaperFollowup(state.intent, lastMsg._getType() === 'tool', latestUserTextForTools)
                    ? [paperCardTool, searchWebTool]
                    : [paperCardTool];
            } else if (state.intent === "weather") {
                allTools = [weatherTool];
            }

            // 로컬 카드 intent의 첫 턴은 반드시 해당 도구를 호출한다. 자동 선택에 맡기면
            // Gemini가 도로명 검색처럼 실제로 지원하는 요청도 자체 판단으로 거절할 수 있다.
            // ToolMessage 이후에는 강제하지 않아 law_qa 같은 합성 경로의 재귀 호출을 막는다.
            // drug_info 는 도구가 둘(식약처·웹)이라 단일 도구 조건에 안 걸린다 — 그러면 3.5 Flash-Lite 가
            // 성분 질문("이부프로펜이 어떤 약이야?")에서 도구 없이 기억으로 답한다(3/3, PLAN_GEMINI_25_SHUTDOWN §10-2).
            // 첫 턴만 식약처 도구로 강제하고, 웹 검색은 그 결과를 본 다음 턴에 고를 수 있게 둔다.
            const forcedTool = !isToolIntent || lastMsg._getType() === 'tool' ? null
                : allTools.length === 1 ? allTools[0]
                : state.intent === 'drug_info' ? searchDrugInfoTool
                : null;
            const llmWithTools = allTools.length === 0
                ? llm
                : llm.bindTools(allTools, forcedTool
                    ? { tool_choice: forcedTool.name, allowedFunctionNames: [forcedTool.name] }
                    : undefined);

            const safeMessages = toLangChainSafeMessages(state.messages, state.intent);
            // 웹 글은 모델 입력의 도구 결과에만 붙인다 — 상태의 원본(카드 고정에 쓰는 것)은 그대로
            const last = safeMessages.at(-1);
            if (webData && last?._getType() === 'tool') {
                safeMessages[safeMessages.length - 1] = new ToolMessage({ name: last.name, tool_call_id: last.tool_call_id, content: String(last.content) + webData });
            }

            // `[ACTIVE_WEB_SEARCH]` 를 여기 붙이지 않는다 — 붙이면 지시가 정면으로 반대가 된다.
            //
            // SDK(Gemini 직접)·OpenAI 경로는 `withSearchProviderInstruction()` 으로 그 블록을 덧붙이지만,
            // 이 경로의 검색은 hosted 기능이 아니라 **바인딩된 함수 `search_web`**(DuckDuckGo)다.
            // `SEARCH_PROVIDER_PROFILES` 에 그 프로필이 없어 고르면 `'none'` → `enabled=false` 가 되고,
            // base 의 `[TOOL AVAILABILITY]` 가 "도구 호출을 하지 마라"가 되는데 이 경로는 바로 그 도구를
            // 부르라고 바인딩된(단일 도구 1차 턴은 `tool_choice` 로 강제) 경로다.
            //
            // 블록 없이도 인용 마커 출력·0건 턴 무날조가 정상임을 확인했다 → DEV_260928 §9-1
            // 붙이려면 **먼저** `SearchProvider` 에 바인딩 함수용 프로필(`enabled=true` + `tool=search_web`)을
            // 추가해야 하고, 응답이 바뀌는 변경이라 전후 측정을 동반한다(TODO §5-b).
            const messages = [
                new SystemMessage(finalInstruction),
                ...safeMessages,
            ];

            // 행 방지: fetch 끊김/혼잡 시 ~5분 매달림 대신 25s에 abort. DEV_260627 §3.
            const response = await trackUsage({ provider: 'gemini', model: pathModel, purpose: 'tool_path', paid: isPaidKey(lcApiKey) }, () =>
                llmWithTools.invoke(messages, { signal: withTurnAbort(AbortSignal.timeout(LC_CALL_TIMEOUT_MS)) }));

            // 기간은 모델이 아니라 라우터 판정이 정한다. 최신 동향이면 주제가 정해진 지금 웹 확인도 시작한다(PubMed 와 동시에)
            const paperCall = (response as any)?.tool_calls?.find((c: any) => c.name === 'search_papers' || c.name === 'search_arxiv');
            if (paperCall) {
                paperCall.args = withRecencyArg(paperCall.args ?? {}, trend);
                if (paperCall.name === 'search_papers') paperCall.args = withQuestionArg(paperCall.args, latestUserTextForTools);
                if (trend && args.trendWeb && !isOpenAIChatModel(resolvedModel)) {
                    args.trendWeb.pending ??= trendWebSearch({
                        topic: String(paperCall.args.query ?? ''), question: latestUserTextForTools, model: resolvedModel,
                        today: new Intl.DateTimeFormat('en-CA', { timeZone: state.timeZone || 'Asia/Seoul' }).format(new Date()),
                    });
                }
            }

            // 카드형 합성 intent 의 최종 답변에서는 카드를 도구 출력으로 고정한다.
            // 모델이 카드 JSON 을 다시 쓰게 두면 3개 중 1개만 제대로 냈다(card-tool-output 주석 참조).
            const pinned = PINNED_CARD_INTENTS[state.intent as keyof typeof PINNED_CARD_INTENTS];
            if (pinned && !(response as any)?.tool_calls?.length) {
                const toolMsg = [...state.messages].reverse()
                    .find((m: any) => m._getType?.() === 'tool' && String(m.content ?? '').includes(`\`\`\`json:${pinned}`));
                if (toolMsg) {
                    const text = linkWebMarkers(typeof response.content === 'string' ? response.content : '', trendPaperCount, webRefs);
                    response.content = pinCardToProse(text, String(toolMsg.content), pinned);
                }
            }
            return { messages: [response] };

        } catch (err: any) {
            // 고른 모델의 종합 실패는 조회 결과를 버릴 까닭이 아니다 — 같은 도구 결과로 역할 모델이 한 번 더 쓴다.
            // 모델별 429·503 일 수 있어 키에는 쿨다운을 걸지 않는다(키 문제면 다음 호출이 아래에서 건다).
            if (onSelectedSynth && !isTurnAborted()) {
                const why: RetryReason = err?.status === 429 ? 'rate_limit' : isTimeoutError(err) ? 'timeout'
                    : err?.status === 503 ? 'unavailable' : 'primary_failed';
                synthFellBack = true;
                args.onRetry?.(why);
                console.warn(`[LangGraph] Paper synthesis on ${resolvedModel} failed (${why}, status ${err?.status ?? '-'}) → ${ROLE_MODEL}`);
                continue;
            }
            const isRateLimit = err?.status === 429 || err?.statusText === 'Too Many Requests';
            // Failed to parse stream: 일시적 Gemini API 오류 — 다음 키로 재시도
            const isStreamError = typeof err?.message === 'string' && (
                err.message.includes('Failed to parse stream') ||
                err.message.includes('INTERNAL') ||
                err.message.includes('503')
            );
            const isTimeout = isTimeoutError(err);
            const isUnavailable = err?.status === 503 || err?.message?.includes('UNAVAILABLE');
            if (isRateLimit || isStreamError || isTimeout || isUnavailable) {
                if (isRateLimit) markRateLimitKey(lcApiKey, err);
                const nextKey = getNextApiKey();
                if (nextKey && nextKey !== lcApiKey) {
                    lcApiKey = nextKey;
                    lcAttempt++;
                    const reason: RetryReason = isRateLimit ? 'rate_limit' : isTimeout ? 'timeout' : isUnavailable ? 'unavailable' : 'stream_error';
                    args.onRetry?.(reason);
                    console.log(`[LangGraph] LangChain retry (attempt ${lcAttempt + 1}) reason:`, reason);
                    continue;
                }
            }
            const isAuth = isAuthError(err);
            if (isAuth) markKeyInvalid(lcApiKey);
            console.error('[LangGraph] LangChain path fatal error:', err?.status, err?.message?.slice(0, 120));
            throw err;
        }
    }

    throw new Error('[LangGraph] All API keys exhausted for LangChain path.');
};
