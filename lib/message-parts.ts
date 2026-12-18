import { escapeTableMathPipes, splitInlineDisplayMath, uprightChemFormulas, promoteTexInlineMath } from '../utils/mathNormalize';
import { gateStreamingTables } from '../utils/streamingMarkdown';
import { BLOCK_TYPES, blockFenceRegex, INCOMPLETE_BLOCK_RE, type BlockName, type CardPartType } from './chat-blocks';

// 답 본문을 글·카드 파트로 나눈다 — 화면(ChatMessage)과 하니스(test-message-parts)가 같은 함수를 쓰게 순수 함수로 둔다.
export type MessagePart = { type: 'text' | CardPartType | 'chart_loading'; content?: string; data?: any };

const isOdd = (text: string, re: RegExp) => (text.match(re) || []).length % 2 !== 0;

/**
 * 글 파트 전처리 — 수식 보정 → `<br>` 을 구분 기호로(rehypeRaw 가 없어 표 셀 안 `<br>` 이 글자로 보인다) →
 * 스트리밍 중 닫히지 않은 코드 펜스·굵게 닫기.
 * 코드 펜스 닫기는 스트리밍이 잘린 끝 글에만(closeFence) — 블록 앞 글은 이미 다 온 글이라 펜스가 열려 있어도 모델이 쓴 그대로다.
 * 한글 조사 앞 `**` 보정은 remarkCjkFriendly 가 파서 단에서 한다 — 정규식으로 하면 앞 강조의 닫는 `**` 와
 * 뒤 강조의 여는 `**` 를 한 쌍으로 오인해 강조가 깨진다(DEV_260801 §3-4-1).
 */
const prepareText = (text: string, closeFence: boolean): string => {
    let out = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(text)))).replace(/<br\s*\/?>/gi, ' · ');
    if (closeFence && isOdd(out, /```/g)) out += '\n```';
    if (isOdd(out, /\*\*/g)) out += '**';
    return out;
};

/** 흔한 AI JSON 실수(빈 칸 배열 `[, ,]`·`]`/`}` 앞 끝 쉼표)를 고친 뒤 파싱 — 실패하면 throw */
const parseBlockJson = (raw: string): unknown => JSON.parse(raw
    .replace(/,\s*(?=[,\]\}])/g, '')   // 끝·연속 쉼표
    .replace(/\[\s*,/g, '[')            // 배열 첫 쉼표
    .replace(/,\s*\]/g, ']'));          // ] 앞 끝 쉼표

/**
 * 답 아래 약 칩(connectdi 검색 링크)용 약 이름 — 카드와 같은 블록 정규식·관대한 파서를 써서
 * 끝 쉼표가 붙은 블록이면 카드만 뜨고 칩이 빠지는 어긋남을 막는다.
 */
export const extractDrugChips = (content: string): { name: string; pharmUrl?: string }[] => {
    const chips: { name: string; pharmUrl?: string }[] = [];
    const re = blockFenceRegex();
    let m;
    while ((m = re.exec(content)) !== null) {
        if (m[1].toLowerCase() !== 'drug') continue;
        try {
            const d = parseBlockJson(m[2]) as { name?: unknown; pharm_url?: unknown } | null;
            if (d && typeof d.name === 'string' && d.name) {
                chips.push({ name: d.name, pharmUrl: typeof d.pharm_url === 'string' ? d.pharm_url : undefined });
            }
        } catch {
            // 카드도 건너뛴 블록 — 칩도 없다
        }
    }
    return chips;
};

export const splitMessageParts = (content: string, isStreaming: boolean): MessagePart[] => {
    const parts: MessagePart[] = [];
    const blockRegex = blockFenceRegex();
    let lastIndex = 0;
    let match;

    while ((match = blockRegex.exec(content)) !== null) {
        if (match.index > lastIndex) {
            parts.push({ type: 'text', content: prepareText(content.substring(lastIndex, match.index), false) });
        }
        try {
            const jsonData = parseBlockJson(match[2]);
            const def = BLOCK_TYPES[match[1].toLowerCase() as BlockName];
            if ('normalize' in def) {
                const data = def.normalize(jsonData);
                if (data) parts.push({ type: def.part, data });
            } else {
                parts.push({ type: def.part, data: jsonData });
            }
        } catch {
            // 잘못된 시각화 블록은 조용히 건너뛴다 — 원문 JSON 을 채팅에 쏟지 않는다
        }
        lastIndex = blockRegex.lastIndex;
    }

    if (lastIndex < content.length) {
        // 스트리밍 중 작성 중인 마지막 표는 숨겨 한 번에 나타나게 한다 (PLAN §11-1)
        const remainingText = gateStreamingTables(content.substring(lastIndex), isStreaming);
        // 미완성 시각화 블록·닫히지 않은 수식 블록은 여는 지점부터 감춘다
        const hasIncompleteViz = INCOMPLETE_BLOCK_RE.test(remainingText);
        const hasUnclosedMath = isOdd(remainingText, /\$\$/g);

        if (hasIncompleteViz || hasUnclosedMath) {
            const visibleText = hasIncompleteViz
                ? remainingText.split(INCOMPLETE_BLOCK_RE)[0]
                : remainingText.substring(0, remainingText.lastIndexOf('$$'));
            if (visibleText.trim()) parts.push({ type: 'text', content: prepareText(visibleText, true) });
            // 스트리밍 중에만 로딩 자리 — 스트림 종료 후 미완성 블록은 조용히 드롭
            if (isStreaming) parts.push({ type: 'chart_loading' });
        } else {
            parts.push({ type: 'text', content: prepareText(remainingText, true) });
        }
    }

    // 날씨 카드 바로 뒤의 글(한 줄 + 카드 뒤 답)은 카드 위에 그린다 — 모바일에서 카드가 화면을 채워 아래 글이 안 보인다.
    // 서버는 카드를 먼저 보낸다(답을 기다리면 카드가 2~3s 늦는다) → 순서는 화면에서만 바꾼다(DEV_261125 §11-8).
    for (let i = 0; i < parts.length - 1; i++) {
        if (parts[i].type === 'weather' && parts[i + 1].type === 'text') {
            [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]];
            i++;
        }
    }

    return parts;
};
