import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { INTERNAL_LLM_TAG } from './internal-llm';
import { resolveImprints } from './drug-imprint';
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { geminiClient } from "../gemini-client";
import { trackUsage } from "../model-usage";
import { HumanMessage } from "@langchain/core/messages";
import {
    API_KEYS,
    getNextApiKey,
    getRoleApiKey,
    isDailyQuotaError,
    markKeyDailyExhausted,
    markKeyRateLimited,
    isPaidKey,
} from "../config";
import { ROLE_MODEL, roleGenConfig, searchModelFor } from "../models";
import { isRateLimitError } from "../rate-limit-error";
import { searchWebTool } from "./tools";
import {
    buildDrugFallbackInstruction,
    shouldQueryMfdsProductDatabase,
    type DrugSearchUnavailable,
} from "./drug-fallback-policy";

import { fetchEasyDrugBySeq, fetchEasyDrugByName, formatEasyDrug, type EasyDrugInfo } from "./drug-easy-info";

export { buildDrugFallbackInstruction } from "./drug-fallback-policy";
export type { DrugQueryKind, DrugSearchUnavailable } from "./drug-fallback-policy";

const MFDS_API_ENDPOINT = process.env.MFDS_API_ENDPOINT || '';
const MFDS_API_KEY = process.env.MFDS_API_KEY || '';

/**
 * 검색 leg의 결과. **`empty`(검색했는데 결과 없음)와 `unavailable`(검색이 실행조차 안 됨)을
 * 반드시 구분한다.** 둘을 같은 값으로 두면 429 로 검색이 안 돌았는데도 "검색해도 없다"로 처리돼
 * 모델이 훈련 지식으로 제품명을 지어낸다 → DEV_260815_DEPLOY_CHECK
 */
// 약품 웹 검색은 역할 모델(3.5 Flash-Lite) + 유료 키. 3.x 는 무료 키 검색이 429 라 첫 시도는 getRoleApiKey,
// 재시도는 무료 로테이션(PLAN_GEMINI_25_SHUTDOWN §9). 2.5 Flash 는 12-01 종료.
export const DRUG_SEARCH_MODEL = ROLE_MODEL;

type DrugSearchOutcome =
    | { status: 'ok'; text: string }
    | { status: 'empty' }
    | ({ status: 'unavailable' } & DrugSearchUnavailable);

/** 공용 판정보다 넓다 — 할당량을 문구로만 알리는 오류도 "검색해도 없다"로 새지 않게 */
const isQuotaError = (e: any): boolean =>
    isRateLimitError(e) || /resource_exhausted|quota/i.test(e?.message ?? '');

/**
 * Gemini SDK + Google Search grounding 으로 약 정보를 찾는다.
 * 성분·계열 질문, 그리고 MFDS 제품 조회 결과가 없을 때 호출된다.
 */
const REFERENCE_PROMPT = (drugName: string) => `사용자 입력 "${drugName}"은 오타나 음역 차이가 있을 수 있습니다. 검색 결과를 근거로 대한민국 허가 문서의 공식 한글 성분명을 먼저 확인하고, 허가된 주요 효능과 핵심 안전성 정보를 정리하세요. 입력과 공식 명칭이 다르면 둘의 관계를 명시하세요. 적응증별 정확한 용량은 근거에서 명확히 확인되는 경우에만 포함하세요.`;

// 제품 카드의 성분·용법 근거 — 모델에게 "필요하면 검색하라"고 맡기면 3.5 Flash-Lite 는 부르지 않고
// 기억으로 채웠다(아모잘탄 0/2, PLAN_GEMINI_25_SHUTDOWN §10-6). 도구가 결정론적으로 한 번 찾는다.
const PRODUCT_LABEL_PROMPT = (productName: string) => `대한민국 의약품 "${productName}"의 허가사항을 검색해 다음 두 가지만 근거 문서의 표현 그대로 옮겨 적으세요. 1) 주성분과 1정(또는 1단위)당 함량 2) 용법·용량. 숫자와 단위를 바꾸거나 계산하지 마세요. 근거에서 확인되지 않는 항목은 "확인 불가"라고 쓰세요.`;

// 허가사항은 자주 바뀌지 않는다 — 인스턴스 메모리에 품목기준코드별로 잠깐 둔다(같은 약 재질문 지연 제거)
const LABEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LABEL_CACHE_MAX = 200;
const labelCacheStore = new Map<string, { text: string; at: number }>();
const labelCache = {
    get(seq: string): string | undefined {
        const hit = labelCacheStore.get(seq);
        if (!hit) return undefined;
        if (Date.now() - hit.at > LABEL_CACHE_TTL_MS) { labelCacheStore.delete(seq); return undefined; }
        return hit.text;
    },
};
const setLabelCache = (seq: string, text: string) => {
    if (labelCacheStore.size >= LABEL_CACHE_MAX) labelCacheStore.delete(labelCacheStore.keys().next().value!);
    labelCacheStore.set(seq, { text, at: Date.now() });
};

async function searchDrugViaGoogleSearch(drugName: string, prompt: string = REFERENCE_PROMPT(drugName)): Promise<DrugSearchOutcome> {
    if (API_KEYS.length === 0) {
        return { status: 'unavailable', kind: 'error', reason: 'API 키 없음' };
    }
    const attemptedKeys = new Set<string>();
    let lastQuotaReason = '웹 검색 할당량 소진(429)';

    while (attemptedKeys.size < API_KEYS.length) {
        const apiKey = attemptedKeys.size === 0 ? getRoleApiKey() : getNextApiKey();
        if (!apiKey || attemptedKeys.has(apiKey)) break;
        attemptedKeys.add(apiKey);

        try {
            const genai = geminiClient(apiKey, 'drug_search');
            const model = searchModelFor(DRUG_SEARCH_MODEL, isPaidKey(apiKey));
            const response = await genai.models.generateContent({
                model,
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                config: {
                    tools: [{ googleSearch: {} }],
                    ...roleGenConfig(model, { sampling: { temperature: 0.1 } }),
                },
            });
            const text = response.text?.trim();
            if (!text || text.length < 50) return { status: 'empty' };

            const gm = response.candidates?.[0]?.groundingMetadata as any;
            console.log(`[Agent Tool] Google Search drug info for "${drugName}": ${text.length} chars | chunks: ${gm?.groundingChunks?.length ?? 'none'} | queries: ${JSON.stringify(gm?.webSearchQueries)}`);

            // grounding 출처 URL 추출 — chat.ts on_tool_end 가 칩으로 보여준다
            const chunks = gm?.groundingChunks as any[] | undefined;
            if (chunks && chunks.length > 0) {
                const urlLines = chunks
                    .filter((c: any) => c.web?.uri)
                    .map((c: any) => `${c.web.uri} | ${c.web.title || c.web.uri}`)
                    .join('\n');
                if (urlLines) {
                    return { status: 'ok', text: `${text}\n\n[WEB_SOURCE_URLS]\n${urlLines}` };
                }
            }
            // 폴백: grounding chunk 가 비었는데 검색어가 있으면 Google 검색 URL 사용
            const queries = gm?.webSearchQueries as string[] | undefined;
            if (queries && queries.length > 0) {
                const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(queries[0])}`;
                return { status: 'ok', text: `${text}\n\n[WEB_SOURCE_URLS]\n${searchUrl} | Google 검색: ${queries[0]}` };
            }
            return { status: 'ok', text };
        } catch (e: any) {
            console.error(`[Agent Tool] Google Search drug info error:`, e.message);
            if (!isQuotaError(e)) {
                return { status: 'unavailable', kind: 'error', reason: (e?.message ?? 'unknown').slice(0, 80) };
            }

            lastQuotaReason = '웹 검색 할당량 소진(429)';
            if (isDailyQuotaError(e)) markKeyDailyExhausted(apiKey);
            else markKeyRateLimited(apiKey);
        }
    }

    return { status: 'unavailable', kind: 'quota', reason: lastQuotaReason };
}

/** Google grounding과 DDG를 순서대로 조회하되, 일부 검색이 실제 실행됐다면 전체 장애로 과장하지 않는다. */
async function searchDrugReferences(drugName: string): Promise<DrugSearchOutcome> {
    let aSearchCompleted = false;
    let unavailable: DrugSearchUnavailable | null = null;

    const googleResult = await searchDrugViaGoogleSearch(drugName);
    if (googleResult.status === 'ok') return googleResult;
    if (googleResult.status === 'empty') aSearchCompleted = true;
    if (googleResult.status === 'unavailable') {
        unavailable = { kind: googleResult.kind, reason: googleResult.reason };
    }

    try {
        const webResult = await searchWebTool.invoke({ query: `${drugName} 대한민국 공식 성분명 허가사항 효능 주의사항` });
        if (webResult.includes('오류가 발생했습니다')) {
            unavailable = unavailable ?? { kind: 'error', reason: 'DuckDuckGo 오류' };
        } else if (webResult.includes('웹 검색 결과가 없습니다')) {
            aSearchCompleted = true;
        } else {
            return { status: 'ok', text: webResult };
        }
    } catch (e: any) {
        unavailable = unavailable ?? { kind: 'error', reason: (e?.message ?? 'DuckDuckGo 예외').slice(0, 80) };
    }

    return aSearchCompleted
        ? { status: 'empty' }
        : { status: 'unavailable', ...(unavailable ?? { kind: 'error' as const, reason: '검색 공급자 사용 불가' }) };
}

/**
 * Gemini Vision 으로 MFDS 약 이미지에서 실제 각인 글자를 읽는다.
 * Called when MFDS API returns "마크" (logo) instead of actual text.
 */
async function extractImprintViaVision(imageUrl: string, side: 'front' | 'back' | 'marked'): Promise<string | null> {
    try {
        const apiKey = getRoleApiKey();
        if (!apiKey) return null;

        // 이미지 다운로드
        const imgController = new AbortController();
        const imgTimeout = setTimeout(() => imgController.abort(), 6000);
        let imgRes: Response;
        try {
            imgRes = await fetch(imageUrl, {
                signal: imgController.signal,
                headers: {
                    'User-Agent': 'curl/8.5.0',
                    'Referer': 'https://nedrug.mfds.go.kr/',
                }
            });
        } finally {
            clearTimeout(imgTimeout);
        }
        if (!imgRes.ok) return null;

        const buffer = await imgRes.arrayBuffer();
        const base64 = Buffer.from(buffer).toString('base64');
        const contentType = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0];

        const model = new ChatGoogleGenerativeAI({
            // 각인 1~2자 판독엔 고성능 모델이 필요 없다 — 빠른 역할 모델로 고정해 Vision fan-out(최대 10콜)
            // 지연을 줄인다(느린 모델이면 fan-out 이 수십 초로 늘어 drug_info 가 무응답이 된다).
            model: ROLE_MODEL,
            apiKey: apiKey,
            // OCR 은 토큰 1개 — 그 모델의 최저 thinking. 2.5 였다면 temperature 0(로고형 각인 비결정성 제거)·budget 0.
            ...(roleGenConfig(ROLE_MODEL, { sampling: { temperature: 0 } }) as any),
        });

        // 'marked' — 각인이 한 면에만 있을 때. MFDS 의 앞/뒤 표기가 사진 배치(왼쪽=앞)와 어긋나는 경우가 있어
        //   위치로 고르면 민무늬 알약을 읽는다(마그네스정: 로고가 "뒷면" 인데 사진 왼쪽). 각인 있는 알약을 직접 찾게 한다.
        const target = side === 'marked' ? '두 알약 중 각인·로고가 새겨진' : side === 'front' ? '앞면(왼쪽)' : '뒤면(오른쪽)';
        const prompt = `이 의약품 식별 사진에서 ${target} 알약의 각인을 판독하세요.

규칙:
- 명확하게 읽히는 숫자·알파벳·특수문자(-)만 보이는 그대로 대문자로 출력하세요.
- 회사 로고·도형·심볼처럼 글자가 아니거나, 어떤 문자인지 명확하지 않으면 절대 글자로 추측하지 말고 "마크"를 출력하세요. (방향에 따라 M/W처럼 달리 보이는 애매한 기호도 "마크")
- 각인이 전혀 없으면 "없음"을 출력하세요.
- 판독 결과만 출력하고, 설명이나 부가 텍스트는 절대 포함하지 마세요.`;

        const message = new HumanMessage({
            content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${contentType};base64,${base64}` } }
            ]
        });

        // 내부 호출 — 이 출력이 사용자 스트림으로 새면 GPT 답이 통째로 버려진다(internal-llm.ts).
        const response = await trackUsage({ provider: 'gemini', model: ROLE_MODEL, purpose: 'drug_image', paid: isPaidKey(apiKey) }, () => model.invoke([message], { tags: [INTERNAL_LLM_TAG] }));
        const text = typeof response.content === "string" ? response.content.trim() : "";

        // "없음"(각인 없음)·"마크"(로고/애매한 기호)는 override하지 않고 DB placeholder 유지.
        // 명확한 숫자·문자만 override해 "틀린 글자 단정"을 방지.
        if (!text || text === '없음' || text === '마크') return null;
        return text;

    } catch (e: any) {
        console.error(`[Vision Imprint] Error extracting ${side} imprint:`, e.message);
        return null;
    }
}

/**
 * Searches the official Korean MFDS (식약처) drug identification database.
 * 약 외형 데이터(각인·모양·색·이미지)의 1차 근거다.
 * When MFDS returns "마크" for either imprint face, Gemini Vision reads the actual symbol.
 */
export const searchDrugInfoTool = tool(
    async ({ drug_name, query_kind, reference_search }) => {
        try {

            // MFDS 검색 헬퍼
            const fetchMFDS = async (nameToSearch: string) => {
                const encodedName = encodeURIComponent(nameToSearch);
                const url = `${MFDS_API_ENDPOINT}?serviceKey=${MFDS_API_KEY}&numOfRows=5&pageNo=1&type=json&item_name=${encodedName}`;
                const mfdsController = new AbortController();
                const mfdsTimeout = setTimeout(() => mfdsController.abort(), 8000);
                let res: Response;
                try {
                    res = await fetch(url, { signal: mfdsController.signal, headers: { 'User-Agent': 'curl/8.5.0', 'Referer': 'https://www.data.go.kr' } });
                } finally {
                    clearTimeout(mfdsTimeout);
                }
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                return json?.body?.items || [];
            };

            // 성분명·약물계열 질문은 제품명(item_name) 전용인 MFDS 알약식별 DB를 조회하지 않는다.
            // 성분명이나 음역 변형을 제품 미등재로 오판해 불필요한 실패 안내를 붙이지 않는다.
            let searchName = drug_name.replace(/\s/g, '');
            let items: any[] = [];
            if (shouldQueryMfdsProductDatabase(query_kind)) {
                // Strategy 1: Spaceless original input (Works for "딜라트렌정25mg")
                items = await fetchMFDS(searchName);
            }

            if (shouldQueryMfdsProductDatabase(query_kind) && (!Array.isArray(items) || items.length === 0)) {
                // Strategy 2: Korean units translation (Works for "다파진정10밀리그램")
                const normalizeForMFDS = (name: string): string => {
                    return name
                        .replace(/\s/g, '')
                        .replace(/mcg/gi, '마이크로그램')
                        .replace(/mg/gi, '밀리그램')
                        .replace(/(?<![가-힣])g(?!가)/gi, '그램');
                };
                searchName = normalizeForMFDS(drug_name);
                items = await fetchMFDS(searchName);
            }

            if (shouldQueryMfdsProductDatabase(query_kind) && (!Array.isArray(items) || items.length === 0)) {
                // Strategy 3: 구 표기 변환 — 신 표기로 못 찾은 품목은 "밀리그람"(구 표기)으로 저장된 경우가 많다
                // "타이레놀정500밀리그램" → "타이레놀정500밀리그람" 으로 재검색
                const oldSpelling = searchName
                    .replace(/밀리그램/g, '밀리그람')
                    .replace(/마이크로그램/g, '마이크로그람')
                    .replace(/그램/g, '그람');
                if (oldSpelling !== searchName) {
                    items = await fetchMFDS(oldSpelling);
                }
            }

            if (shouldQueryMfdsProductDatabase(query_kind) && (!Array.isArray(items) || items.length === 0)) {
                // Strategy 4: 반대 방향 — DB 가 품목마다 신·구 표기를 섞어 쓴다. 모델이 구 표기로 넘기면
                // ("아모잘탄정5/50밀리그람") 신 표기 품목("…밀리그램")을 놓쳐 느린 참조 검색으로 빠졌다(§10-6)
                const newSpelling = searchName
                    .replace(/밀리그람/g, '밀리그램')
                    .replace(/마이크로그람/g, '마이크로그램')
                    .replace(/그람/g, '그램');
                if (newSpelling !== searchName) {
                    searchName = newSpelling;
                    items = await fetchMFDS(newSpelling);
                }
            }

            if (!Array.isArray(items) || items.length === 0) {
                const evidencePrefix = query_kind === 'product'
                    ? `[MFDS_NOT_FOUND] "${drug_name}"의 정확한 제품 레코드를 식약처 알약식별 DB에서 확인하지 못했습니다. json:drug 블록을 생성하지 말고 아래 외부 검색 근거만 사용해 마크다운으로 설명하세요. 내부 조회 상태를 사용자에게 설명하지 마세요.\n\n`
                    : `[DRUG_REFERENCE_DATA] "${drug_name}"은 제품명 조회가 아닌 성분명 또는 약물 계열 질문입니다. json:drug 블록을 생성하지 말고 아래 외부 검색 근거로 일반 의학 정보를 마크다운으로 설명하세요. 국내 공식 표기가 사용자 표현과 다르면 첫 문장에서 짧게 교정하세요. 사용자가 용량을 묻지 않았다면 적응증별 세부 용량을 나열하지 마세요.\n\n`;

                // 낱알식별 DB 는 고형제만 — 액제·시럽(판콜에이내복액 등)은 e약은요에 공식 용법이 있다
                const easy = query_kind === 'product' ? await fetchEasyDrugByName(drug_name) : null;
                const easyBlock = easy
                    ? `[MFDS_EASY_DRUG_DATA] 식약처 e약은요 공식 문장 — "${easy.itemName}". 용법·효능·주의사항은 이 문장을 우선 근거로 쓰고 숫자는 그대로 옮기세요.\n${formatEasyDrug(easy)}\n`
                    : '';
                if (reference_search === 'none') {
                    return `${evidencePrefix}${easyBlock}[DRUG_HOSTED_SEARCH_REQUIRED]\n공식 허가 문서와 신뢰할 수 있는 의학 자료를 웹 검색해 공식 표기, 효능, 핵심 안전성을 확인하세요.`;
                }

                const referenceResult = await searchDrugReferences(drug_name);
                if (referenceResult.status === 'ok') {
                    return evidencePrefix + easyBlock + referenceResult.text;
                }
                if (easyBlock) return evidencePrefix + easyBlock;

                const searchUnavailable = referenceResult.status === 'unavailable'
                    ? { kind: referenceResult.kind, reason: referenceResult.reason }
                    : null;
                if (searchUnavailable) {
                    console.warn(`[Agent Tool] Drug search unavailable for "${drug_name}": ${searchUnavailable.kind} — ${searchUnavailable.reason}`);
                }
                return buildDrugFallbackInstruction(drug_name, searchUnavailable, query_kind);
            }

            // 각인 정리 — "마크" 는 MFDS 의 로고 분석값(MARK_CODE_*_ANAL)으로 먼저 채운다(drug-imprint.ts).
            // 분석값이 없을 때만 비전으로 사진을 읽는다. 각인이 한 면에만 있으면 위치를 가정하지 않는다.
            await Promise.all(items.map(async (item: any) => {
                const r = resolveImprints(item);
                item.PRINT_FRONT = r.front;
                item.PRINT_BACK = r.back;
                if (!item.ITEM_IMAGE || (!r.visionNeeded.front && !r.visionNeeded.back)) return;
                const sideFor = (s: 'front' | 'back') => (r.onlyOneSide ? 'marked' : s);
                const [frontVision, backVision] = await Promise.all([
                    r.visionNeeded.front ? extractImprintViaVision(item.ITEM_IMAGE, sideFor('front')) : Promise.resolve(null),
                    r.visionNeeded.back ? extractImprintViaVision(item.ITEM_IMAGE, sideFor('back')) : Promise.resolve(null),
                ]);
                if (frontVision) {
                    console.log(`[Agent Tool] Vision override PRINT_FRONT: "마크" → "${frontVision}"`);
                    item.PRINT_FRONT = frontVision;
                }
                if (backVision) {
                    console.log(`[Agent Tool] Vision override PRINT_BACK: "마크" → "${backVision}"`);
                    item.PRINT_BACK = backVision;
                }
            }));

            // 공식 용법 — 낱알식별에는 없어 품목기준코드로 e약은요를 한 번 더 부른다(전문의약품은 미수록 → null)
            // 허가사항 검색 대상은 질문과 가장 맞는 후보 1건 — 맞는 이름이 없으면 첫 후보(모델도 대개 그걸 고른다).
            // "e약은요에 없는 첫 후보"로 잡으면 타이레놀정500mg(수록)인데 2번 후보 우먼스타이레놀을 검색했다(§10-6).
            const norm = (v: unknown) => String(v ?? '').replace(/\s/g, '');
            const labelTarget = items.find((it: any) => norm(it.ITEM_NAME).startsWith(norm(searchName))) ?? items[0];
            const labelSeq = String(labelTarget?.ITEM_SEQ ?? '');
            // 검색은 e약은요 결과를 본 뒤에만 시작한다 — e약은요는 ~0.5s 라 동시에 시작해도 그만큼만 줄고,
            // 대신 일반의약품(대부분 수록) 조회마다 버려지는 검색 호출이 생긴다(§10-6 실측).
            const easyBySeq = new Map<string, EasyDrugInfo>();
            await Promise.all(items.map(async (item: any) => {
                const info = await fetchEasyDrugBySeq(String(item.ITEM_SEQ ?? ''));
                if (info) easyBySeq.set(String(item.ITEM_SEQ), info);
            }));
            console.log(`[Agent Tool] e약은요 용법 ${easyBySeq.size}/${items.length}건`);

            let labelBlock = '';
            if (labelTarget && !easyBySeq.has(labelSeq)) {
                let text = labelSeq ? labelCache.get(labelSeq) ?? null : null;
                if (text === null) {
                    const r = await searchDrugViaGoogleSearch(labelTarget.ITEM_NAME, PRODUCT_LABEL_PROMPT(labelTarget.ITEM_NAME));
                    text = r.status === 'ok' ? r.text : null;
                    if (labelSeq && text) setLabelCache(labelSeq, text);
                    console.log(`[Agent Tool] 허가사항 검색 ${r.status}`);
                }
                if (text) labelBlock = `[PRODUCT_LABEL_SEARCH] "${labelTarget.ITEM_NAME}" 허가사항 검색 결과(웹 근거)\n${text}\n\n`;
            }

            // json:drug 생성에 쓸 결과 블록을 LLM 용으로 정리
            let result = `[MFDS_DRUG_DATA] 식약처 공식 데이터 (총 ${items.length}건)\n\n`;
            items.forEach((item: any, idx: number) => {
                result += `== 후보 ${idx + 1} ==\n`;
                result += `약품명(KO): ${item.ITEM_NAME}\n`;
                result += `약품명(EN): ${item.ITEM_ENG_NAME || ''}\n`;
                result += `제조사: ${item.ENTP_NAME}\n`;
                result += `분류: ${item.CLASS_NAME}\n`;
                result += `제형: ${item.FORM_CODE_NAME}\n`;
                result += `전문/일반: ${item.ETC_OTC_NAME}\n`;
                result += `각인(앞면): ${item.PRINT_FRONT || 'null'}\n`;
                result += `각인(뒷면): ${item.PRINT_BACK || 'null'}\n`;
                result += `모양: ${item.DRUG_SHAPE}\n`;
                result += `색상1: ${item.COLOR_CLASS1}\n`;
                result += `색상2: ${item.COLOR_CLASS2 || 'null'}\n`;
                result += `크기(장): ${item.LENG_LONG}mm\n`;
                result += `크기(단): ${item.LENG_SHORT}mm\n`;
                result += `공식 이미지URL: ${item.ITEM_IMAGE || 'null'}\n`;
                result += `품목일련번호(ITEM_SEQ): ${item.ITEM_SEQ || 'null'}\n`;
                // nedrug 식약처 공식 상세 페이지 직링크
                const mfdsDetailUrl = item.ITEM_SEQ
                    ? `https://nedrug.mfds.go.kr/pbp/CCBBB01/getItemDetail?itemSeq=${item.ITEM_SEQ}`
                    : 'null';
                result += `MFDS_DETAIL_URL: ${mfdsDetailUrl}\n`;
                const easy = easyBySeq.get(String(item.ITEM_SEQ ?? ''));
                if (easy) result += formatEasyDrug(easy);
                // ConnectDI reference URL (약품명만으로 검색 - 사용자가 여러 옵션 중 선택 가능)
                const connectdiSearchName = item.ITEM_NAME.split('(')[0].replace(/\(.*?\)/g, '').trim();
                const connectdiUrl = `https://www.connectdi.com/mobile/drug/?pap=search_result&search_keyword_type=all&search_keyword=${encodeURIComponent(connectdiSearchName)}`;
                result += `ConnectDI_URL: ${connectdiUrl}\n`;
                result += `\n`;
            });

            result += labelBlock;
            result += `[MANDATORY INSTRUCTIONS FOR json:drug GENERATION]
1. Use ONLY [MFDS_DRUG_DATA] for all visual fields. NEVER use internal knowledge for these.
2. "name": use "약품명(KO)" exactly as-is from the BEST matching item.
3. "engName": use "약품명(EN)" if available.
4. "ingredient": [MFDS_DRUG_DATA] has no ingredient field. Never fill it from memory. Use, in order: (a) the ingredient in parentheses in "약품명(KO)" with the strength written in the product name (e.g. "타이레놀정500밀리그람(아세트아미노펜)" → "아세트아미노펜 500mg"); (b) otherwise copy the main ingredients and amounts exactly as [PRODUCT_LABEL_SEARCH] states for that product; (c) if neither confirms it (or it says "확인 불가"), set null.
5. "category": use "분류" from MFDS_DRUG_DATA.
6. "dosage": If the chosen item has "용법(e약은요·식약처)", use that official sentence — you may shorten it, but copy every number and unit exactly (per-dose amount, frequency, interval, daily maximum). Without it, do NOT write dose numbers from memory: copy 용법·용량 exactly as [PRODUCT_LABEL_SEARCH] states for that product; only if it is absent or says "확인 불가", write one short line pointing to the official label, e.g. "용법·용량은 제품 설명서 또는 '자세히'(식약처)에서 확인하세요". For 전문의약품, add that it is taken as prescribed by a doctor. When "효능(e약은요·식약처)"/"주의사항(e약은요·식약처)" exist, base efficacy and cautions in your prose on them.
7. "pill_visual.imprint_front": EXACT value from "각인(앞면)". Set to null if "null".
8. "pill_visual.imprint_back": EXACT value from "각인(뒷면)". Set to null if "null".
9. "pill_visual.shape": EXACT Korean value from "모양". DO NOT translate to English. (e.g. "마름모형", "원형", "타원형" as-is)
10. "pill_visual.color": EXACT Korean value from "색상1" (DO NOT translate to English). Append "색상2" with '/' if not null. (e.g. "주황", "하양", "노랑" as-is)
11. "image_url": the EXACT "공식 이미지URL" string. Do NOT modify it.
12. "pharm_url": always set to null. Do NOT fabricate or guess a pharm.or.kr URL.
13. "mfds_url": use the EXACT value from "MFDS_DETAIL_URL" if provided in MFDS_DRUG_DATA. This is the official 식약처 nedrug detail page link for the "자세히" button. Set to null if "null".
14. "connectdi_url": use the EXACT value from "ConnectDI_URL" if provided in MFDS_DRUG_DATA. This is a source chip reference URL.
15. If multiple candidates exist, choose the one whose "약품명(KO)" EXACTLY matches the user's query (including dosage numbers like 5/20 vs 5/40).`;

            return result;

        } catch (e: any) {
            console.error("[Agent Tool] searchDrugInfoTool error:", e);
            return '식약처 API 조회 중 네트워크 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';
        }
    },
    {
        name: "search_drug_info",
        description: `Look up drug information. Set query_kind="product" only for a specific marketed product/trade name (for example 타이레놀정500mg or 린버크서방정) so the tool can query the MFDS pill database and generate a verified product card. Set query_kind="ingredient_or_class" for an active ingredient, generic substance, mechanism, or drug class (for example 아세트아미노펜 or JAK 억제제); this skips product identification and searches for official terminology and general reference data without a product card. Preserve a possibly misspelled ingredient term so the search evidence, rather than model memory, determines its official spelling.`,
        schema: z.object({
            drug_name: z.string().describe("The Korean drug product name, active ingredient, generic substance, or drug class to look up. For query_kind=product, correct spelling to the official marketed product name before calling. For query_kind=ingredient_or_class, preserve the recognized ingredient/class name rather than inventing a product name."),
            query_kind: z.enum(['product', 'ingredient_or_class']).describe('Whether drug_name is a specific marketed product name or an active ingredient/drug class. This field is required.'),
            reference_search: z.enum(['google', 'none']).optional().describe('Internal search provider policy. Omit for the default Google grounding path.'),
        }),
    }
);
