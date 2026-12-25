import { AgentStateType } from "../state";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { getNextApiKey, getRoleApiKey, markKeyRateLimited, markKeyDailyExhausted, isDailyQuotaError, isPaidKey, API_KEYS } from "../../config";
import { ROLE_MODEL, roleGenConfig } from "../../models";
import { isRateLimitError } from "../../rate-limit-error";
import { trackUsage } from "../../model-usage";
import { HumanMessage } from "@langchain/core/messages";
import { normalizePillVision } from "./pill-vision-normalize";
import { cropPillRegion } from "./pill-crop";

const MAX_VISION_IMAGE_BYTES = 15 * 1024 * 1024;

/** 보낼 이미지 data URL(잘랐거나 URL 을 받아 온 경우), 원본 그대로 보내면 null. 어떤 실패도 판독을 막지 않는다. */
const prepareVisionImage = async (data: string, mimeType: string): Promise<string | null> => {
    const t0 = Date.now();
    try {
        let buf: Buffer;
        if (data.startsWith("http")) {
            // 첨부 URL 은 사용자 입력이다 — 서버가 직접 받는 건 우리 Supabase Storage 의 https 주소만(SSRF 방지).
            // 그 밖의 URL 은 자르지 않고 예전처럼 모델 클라이언트에 그대로 넘긴다.
            const url = new URL(data);
            const storageHost = new URL(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://invalid.local").hostname;
            if (url.protocol !== "https:" || url.hostname !== storageHost) return null;
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 3_000);
            try {
                const res = await fetch(url, { redirect: "error", signal: ctrl.signal });
                const type = res.headers.get("content-type") ?? "";
                if (!res.ok || !type.startsWith("image/") || !res.body) return null;
                // 크기 상한은 읽으면서 센다 — Content-Length 는 없거나 거짓일 수 있다
                const chunks: Uint8Array[] = [];
                let total = 0;
                const reader = res.body.getReader();
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    total += value.byteLength;
                    if (total > MAX_VISION_IMAGE_BYTES) { ctrl.abort(); return null; }
                    chunks.push(value);
                }
                buf = Buffer.concat(chunks);
            } finally {
                clearTimeout(timer);
            }
        } else {
            const b64 = data.includes(",") ? data.split(",")[1] : data;
            if (b64.length * 0.75 > MAX_VISION_IMAGE_BYTES) return null;
            buf = Buffer.from(b64, "base64");
        }
        const r = await cropPillRegion(buf);
        console.log('[LangGraph] Vision crop:', r.cropped ? 'cropped' : 'original', r.reason, `${Date.now() - t0}ms`);
        if (r.cropped) return `data:${r.mimeType};base64,${r.data.toString("base64")}`;
        // URL 은 이미 받았으니 받은 바이트를 그대로 넘긴다 — 모델 클라이언트가 같은 URL 을 다시 받지 않게
        if (data.startsWith("http")) return `data:${mimeType};base64,${buf.toString("base64")}`;
        return null;
    } catch (e: any) {
        console.warn('[LangGraph] Vision crop skipped:', e?.message, `${Date.now() - t0}ms`);
        return null;
    }
};

/**
 * Vision 노드
 * 약 이미지에서 속성을 뽑는 전용 전처리기.
 */
export const visionNode = async (state: AgentStateType) => {
    console.log('[LangGraph] Entering Vision Node');
    // 알약 사진 판독은 역할 호출 — 게스트도 유료 키부터(PLAN_GEMINI_25_SHUTDOWN §9)
    let apiKey = getRoleApiKey();
    if (!apiKey) throw new Error("No API key available for Vision API");

    const visionPrompt = `You are a pharmaceutical pill identification expert. Carefully examine the pill in the image and extract its visual characteristics.

CRITICAL INSTRUCTIONS for imprint reading:
- Read ALL characters exactly as they appear, preserving case (uppercase/lowercase)
- Logos made of combined letters (e.g., "dP", "BI", "MSD", "GX") should be read as a single imprint string
- Do NOT split letters that are physically connected or part of a logo
- IMPORTANT — tablet score lines vs. imprint characters: a score line (홈) is a physical groove running across the tablet for splitting. Do NOT read score lines as hyphens or extra characters. Only include characters that are actually debossed/embossed as part of the imprint.
- If you see a stylized logo with two letters (e.g., lowercase letter + uppercase letter), report exactly those two letters with no separator unless a hyphen is visibly embossed as part of the imprint itself.
- If you see a stylized logo, describe each letter you can identify in order (left-to-right, top-to-bottom)
- Capsules: put the text on the cap half in imprint_front and the body half in imprint_back
- A manufacturer emblem (a pictorial symbol, or a symbol inside a box/frame) that is not plainly a sequence of letters: write the word 마크 in its place, e.g. "마크 CFX". Do NOT turn it into guessed letters like "UU" or "WU" — Korean pill databases register such logos as 마크.
- Hyphens, slashes, and numbers after letters (e.g., "J 80", "M 5") should be included in the imprint field only when they are part of the debossed imprint, not tablet grooves

Return ONLY a JSON object in this exact format, no other text:
{
  "imprint_front": "exact characters visible on front face, or null if none",
  "imprint_back": "exact characters visible on back face, or null if none",
  "color": "one of: 하양, 노랑, 주황, 분홍, 빨강, 갈색, 연두, 초록, 청록, 파랑, 남색, 보라, 회색, 검정",
  "shape": "one of: 원형, 타원형, 장방형, 삼각형, 사각형, 마름모형, 오각형, 육각형, 팔각형, 기타 (a capsule is 장방형)",
  "form": "one of: 정제, 경질캡슐, 연질캡슐, 기타 — a two-piece hard shell is 경질캡슐; a single seamless soft gel is 연질캡슐",
  "front_status": "readable|logo|no_imprint|unreadable|not_photographed — not_photographed when that face is not visible in the photo",
  "back_status": "readable|logo|no_imprint|unreadable|not_photographed",
  "imprint_alternatives": ["up to 3 other readings of uncertain characters (0/O, 1/I/L, 8/B, 5/S, 2/Z, 6/G), whole imprint each; [] if none"],
  "image_quality": "good|partial|poor — poor when blur, glare or distance makes the imprint unreadable",
  "confidence": "high|medium|low"
}`;

    const imageAtt = state.attachments.find(att => att.mimeType && att.mimeType.startsWith('image/')) ?? (() => {
        for (const msg of [...state.messages].reverse() as any[]) {
            if (!Array.isArray(msg.content)) continue;
            for (const part of msg.content) {
                if (part.type === 'image_url' && part.image_url?.url) {
                    const url: string = part.image_url.url;
                    const mimeType = url.startsWith('data:') && url.includes(';')
                        ? url.slice(5, url.indexOf(';'))
                        : 'image/jpeg';
                    return { data: url, mimeType };
                }
                if (part.inlineData?.mimeType?.startsWith?.('image/') && part.inlineData?.data) {
                    return { data: part.inlineData.data, mimeType: part.inlineData.mimeType };
                }
                if (part.fileData?.mimeType?.startsWith?.('image/') && part.fileData?.fileUri) {
                    return { data: part.fileData.fileUri, mimeType: part.fileData.mimeType };
                }
            }
        }
        return null;
    })();
    if (!imageAtt) {
        return { nextNode: "generator" }; // 폴백
    }

    // 메시지는 한 번만 만들어 재시도 때 재사용
    let imageUrlPart: any;
    if (imageAtt.data.startsWith("http")) {
        imageUrlPart = { type: "image_url", image_url: { url: imageAtt.data } };
    } else {
        const inlineData = imageAtt.data.includes(",") ? imageAtt.data.split(",")[1] : imageAtt.data;
        imageUrlPart = { type: "image_url", image_url: { url: `data:${imageAtt.mimeType};base64,${inlineData}` } };
    }
    // 알약이 작게 찍힌 사진이면 알약 영역만 잘라 보낸다(P2-6 A). 실패·불확실하면 위 원본 그대로.
    const prepared = await prepareVisionImage(imageAtt.data, imageAtt.mimeType || "image/jpeg");
    if (prepared) imageUrlPart = { type: "image_url", image_url: { url: prepared } };
    const message = new HumanMessage({
        content: [
            { type: "text", text: visionPrompt },
            imageUrlPart,
        ]
    });

    const MAX_ATTEMPTS = Math.min(2, API_KEYS.length); // 429 면 1회 재시도
    let attempt = 0;

    while (attempt < MAX_ATTEMPTS) {
        try {
            const model = new ChatGoogleGenerativeAI({
                model: ROLE_MODEL,
                apiKey: apiKey,
                ...(roleGenConfig(ROLE_MODEL, { sampling: { temperature: 0.1 } }) as any),
            });

            const response = await trackUsage({ provider: 'gemini', model: ROLE_MODEL, purpose: 'pill_vision', paid: isPaidKey(apiKey) }, () => model.invoke([message]));
            const visionText = typeof response.content === "string" ? response.content : "";
            const jsonMatch = visionText.match(/\{[\s\S]*\}/);

            if (jsonMatch) {
                try {
                    const pillInfo = normalizePillVision(JSON.parse(jsonMatch[0]));
                    console.log('[LangGraph] Vision Node extracted:', pillInfo);

                    const contextUpdate = `[VISION EXTRACTION SUCCESS]
The user attached an image of a pill. The visual properties were extracted and stored in state.pillData.

[MANDATORY LLM INSTRUCTION]
Do NOT print the extracted vision data as JSON. Use the database lookup result supplied by the system, and do NOT guess the drug name based on internal knowledge.`;

                    return {
                        pillData: pillInfo,
                        contextInfo: contextUpdate,
                        nextNode: "generator"
                    };
                } catch (e: any) {
                    console.warn('[LangGraph] Vision Node JSON parse failed:', e.message, '| raw:', jsonMatch[0].slice(0, 100));
                }
            }

            return {
                contextInfo: `[VISION EXTRACTION FAILED]\n약 이미지에서 각인, 색상, 모양을 안정적으로 추출하지 못했습니다. 원본 이미지를 다시 분석하지 말고 "수동으로 각인, 색상, 모양을 알려주시면 다시 검색해 드릴게요"라고 사용자에게 응답하세요.`,
                nextNode: "generator"
            }; // LLM 은 성공했지만 파싱할 JSON 없음

        } catch (err: any) {
            const isRateLimit = isRateLimitError(err);
            if (isRateLimit && attempt < MAX_ATTEMPTS - 1) {
                if (isDailyQuotaError(err)) {
                    markKeyDailyExhausted(apiKey);
                } else {
                    markKeyRateLimited(apiKey);
                }
                const nextKey = getNextApiKey();
                if (nextKey && nextKey !== apiKey) {
                    apiKey = nextKey;
                    attempt++;
                    console.warn('[LangGraph] Vision Node 429: retrying with next key');
                    continue;
                }
            }
            console.warn("[LangGraph] Vision Node Failed:", err?.status ?? err);
            return {
                contextInfo: `[VISION EXTRACTION FAILED]\n약 이미지 전처리에 실패했습니다. "수동으로 각인, 색상, 모양을 알려주시면 다시 검색해 드릴게요"라고 사용자에게 응답하세요.`,
                nextNode: "generator"
            };
        }
    }

    return { nextNode: "generator" };
};
