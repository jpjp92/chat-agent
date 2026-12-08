import { HumanMessage } from "@langchain/core/messages";

/**
 * LangGraph state 메시지로 @google/genai SDK `contents` 를 만든다.
 * 순수 변환 — 모든 멀티모달 파트(텍스트·이미지·PDF·영상/YouTube)를
 * SDK 형식으로 매핑한다.
 *
 * `forceTextOnly`(멀티모달 500 재시도 때 설정)면 미디어 파트를 뺀다.
 * 호출부가 Google Search 게이트·토큰 상한·500 재시도에 쓰는
 * 멀티모달/문서 플래그를 돌려준다.
 */
/** 공개 URL 첨부의 MIME 추정 — SDK 경로와 LangChain 경로가 같이 쓴다(두 벌이면 한쪽만 고쳐진다). */
const mimeHintFromUrl = (url: string): string => {
    const u = url.toLowerCase();
    return u.includes('.png') ? 'image/png'
        : u.includes('.webp') ? 'image/webp'
        : u.includes('.gif') ? 'image/gif'
        : u.includes('.pdf') || u.includes('/pdf/') || u.includes('chat-docs') ? 'application/pdf'
        : 'image/jpeg';
};

/**
 * LangChain(Gemini) 도구 경로에 넘길 메시지.
 *  - 약 이미지(drug_id)는 vision 노드가 전처리한다. 원본 이미지를 다시 넘기면 3.x 가 시각 추출을 또 돌려
 *    identify_pill 을 부르는 대신 원문 JSON 을 스트리밍할 수 있어 텍스트만 남긴다.
 *  - LangChain 변환기는 image_url 에 data: 만 받고 https 는 예외를 던진다. 사진을 올린 뒤 논문·법령 등
 *    도구 의도로 넘어가면 호출 전에 실패했다(DEV_261208) → SDK 경로처럼 fileData(media) 로 넘긴다.
 */
export const toLangChainSafeMessages = (messages: any[], intent: string): any[] => messages.map((msg: any) => {
    if (msg._getType() !== 'human' || !Array.isArray(msg.content)) return msg;
    const parts = (msg.content as any[])
        .filter((p: any) => p.type === 'text' || (intent !== 'drug_id' && p.type === 'image_url'))
        .map((p: any) => {
            const url = p.type === 'image_url' ? (typeof p.image_url === 'string' ? p.image_url : p.image_url?.url) : '';
            return url?.startsWith('http') ? { type: 'media', mimeType: mimeHintFromUrl(url), fileUri: url } : p;
        });
    if (parts.length === msg.content.length && parts.every((p, i) => p === msg.content[i])) return msg;
    return new HumanMessage({ content: parts.length > 0 ? parts : [{ type: 'text', text: '' }] });
});

export const buildSdkContents = (
    messages: any[],
    forceTextOnly: boolean,
): { sdkContents: any[]; hasMultimodalContent: boolean; hasDocumentContent: boolean } => {
    const sdkContents: any[] = [];
    let hasMultimodalContent = false; // 텍스트 아닌 파트가 있는지
    let hasDocumentContent = false;  // PDF/문서인지 (순수 이미지 아님)

    for (const msg of messages) {
        if (msg._getType() === 'human') {
            const contentVal = msg.content;
            if (Array.isArray(contentVal)) {
                const parts: any[] = [];
                for (const part of contentVal as any[]) {
                    if (part.type === 'text') {
                        parts.push({ text: part.text || '' });
                    } else if (part.type === 'image_url' && part.image_url?.url) {
                        if (forceTextOnly) continue; // 재시도에선 미디어 건너뜀
                        const url: string = part.image_url.url;
                        if (url.startsWith('data:')) {
                            // base64 인라인 data URI (예: data:image/jpeg;base64,...)
                            let b64data = url;
                            let mimeType = 'application/octet-stream';
                            if (url.includes('base64,')) {
                                const partsArray = url.split('base64,');
                                b64data = partsArray[1];
                                mimeType = url.split(':')[1].split(';')[0];
                            }
                            parts.push({ inlineData: { mimeType, data: b64data } });
                            hasMultimodalContent = true;
                            if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) hasDocumentContent = true;
                        } else if (url.startsWith('http')) {
                            // 공개 URL: fileData 로 그대로 넘긴다 (Gemini SDK 가 공개 URL 을 기본 지원)
                            // 받아서 base64 로 다시 인코딩하면 불필요하게 2~5s 가 더 든다
                            const mimeTypeHint = mimeHintFromUrl(url);
                            parts.push({ fileData: { fileUri: url, mimeType: mimeTypeHint } });
                            hasMultimodalContent = true;
                            if (mimeTypeHint === 'application/pdf') hasDocumentContent = true;
                        }
                    } else if (part.fileData?.fileUri) {
                        if (forceTextOnly) continue; // 재시도에선 미디어 건너뜀
                        // 기본 fileData (YouTube 영상 URI 또는 PDF) — SDK 기본 지원
                        parts.push({ fileData: { fileUri: part.fileData.fileUri, mimeType: part.fileData.mimeType } });
                        hasMultimodalContent = true;
                        if (part.fileData.mimeType === 'application/pdf') hasDocumentContent = true;
                    }
                }
                if (parts.length === 0) parts.push({ text: '' });
                sdkContents.push({ role: 'user', parts });
            } else {
                sdkContents.push({ role: 'user', parts: [{ text: String(contentVal) }] });
            }
        } else if (msg._getType() === 'ai') {
            sdkContents.push({ role: 'model', parts: [{ text: String(msg.content) }] });
        }
    }

    return { sdkContents, hasMultimodalContent, hasDocumentContent };
};
