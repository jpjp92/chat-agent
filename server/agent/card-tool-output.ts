import { MARKER_GROUP, markerNumbers } from '../../lib/marker-group';
import { cardNumberOf, type CardPaper } from './paper-identity';

export type FastPassCardType = 'pharmacy' | 'hospital' | 'vet' | 'law' | 'movie' | 'weather' | 'paper';

const INTERNAL_DIRECTIVE_PATTERN = /\[(?:지시사항|SYSTEM|INSTRUCTION|TOOL[_ ]?INSTRUCTION)\]/i;

/** 카드 도구가 사용자에게 전달할 수 있는 유일한 성공/빈 결과 형식. */
export const buildCardToolOutput = (type: FastPassCardType, payload: unknown): string =>
    `\`\`\`json:${type}\n${JSON.stringify(payload)}\n\`\`\``;

const hasInternalToolDirective = (output: string): boolean =>
    INTERNAL_DIRECTIVE_PATTERN.test(output);

/**
 * fast-pass는 모델 합성 없이 곧바로 사용자 UI로 간다. 따라서 빈 문자열뿐 아니라
 * 내부 제어문과 예상하지 않은 일반 텍스트도 경계에서 거부한다.
 */
export const assertSafeFastPassOutput = (output: string, cardType?: FastPassCardType): void => {
    if (!output.trim()) throw new Error('Local function returned empty output');
    if (hasInternalToolDirective(output)) throw new Error('Local function returned an internal directive');
    if (cardType && !output.includes(`\`\`\`json:${cardType}`)) {
        throw new Error(`Local function returned an invalid ${cardType} card`);
    }
};

const FOLLOWUP_CARD_TYPES = ['pharmacy', 'hospital', 'vet', 'law'] as const;
type FollowupCardType = typeof FOLLOWUP_CARD_TYPES[number];

/** 변조 가능한 요청 본문에서 온 카드 컨텍스트를 시스템 지시에 넣기 전 정규화한다. */
export const sanitizeCardContexts = (value: unknown): Partial<Record<FollowupCardType, string>> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const safe: Partial<Record<FollowupCardType, string>> = {};
    for (const type of FOLLOWUP_CARD_TYPES) {
        const raw = (value as Record<string, unknown>)[type];
        if (typeof raw !== 'string' || raw.length > 200_000) continue;
        const match = raw.trim().match(new RegExp(`^\`\`\`json:${type}\\s*\\n([\\s\\S]*?)\\n\`\`\`$`));
        if (!match) continue;
        try {
            safe[type] = buildCardToolOutput(type, JSON.parse(match[1]));
        } catch { /* JSON이 아닌 클라이언트 입력은 폐기 */ }
    }
    return safe;
};

/**
 * 카드에 **보여줄 결과가 들어 있는가** — fast-pass 를 켤지 정하는 판정.
 *
 * fast-pass 는 카드 펜스만 보고 최종 LLM 생성을 건너뛴다(`langchain-path.ts`). 결과가 있을 땐 옳은
 * 최적화지만 카드가 비어도 똑같이 건너뛰면 카드만 뜨고 산문이 0줄이다 → DEV_260901
 *
 * 오분류만의 문제가 아니다. 의도가 맞아도 0건(`울릉도 약국`)이거나 백엔드가 죽으면 같은 길이다.
 * 라우터 정확도는 100% 가 아니므로 **틀렸을 때 복구되는 구조**가 방어선이다.
 *
 * **모르는 모양이면 `true`** — fast-pass 를 유지한다. 과하게 false 를 내면 멀쩡한 카드 턴마다
 * 모델 호출이 하나씩 붙어 지연이 늘어난다. 확신할 때만 끈다.
 */
// `noAbstract`·`retracted` 도 센다 — 인용 목록은 비었어도 **보여줄 값이 있는** 칸이다
// (초록 없는 논문의 원문을 여는 것, 철회 사실을 아는 것). 이게 빠지면 그 카드가 통째로 숨는다.
const CARD_LIST_KEYS = ['pharmacies', 'hospitals', 'vets', 'laws', 'articles', 'papers',
    'theaters', 'movies', 'noAbstract', 'retracted'];

export const cardHasResults = (toolContent: string): boolean => {
    const block = toolContent.match(/```json:[a-z]+\s*\n([\s\S]*?)\n```/);
    if (!block) return true;                       // 카드가 아니다 — 판단하지 않는다
    let payload: any;
    try { payload = JSON.parse(block[1]); } catch { return true; }
    if (!payload || typeof payload !== 'object') return true;
    if (payload.error) return false;               // 조회 실패는 알려야 한다
    if (typeof payload.count === 'number') return payload.count > 0;
    const lists = CARD_LIST_KEYS.filter(k => Array.isArray(payload[k]));
    if (lists.length) return lists.some(k => payload[k].length > 0);
    return true;                                   // 날씨처럼 목록이 없는 카드 — 종전대로
};

export const sanitizeActiveCards = (value: unknown): {
    weather?: boolean; paper?: boolean; pharmacy?: boolean; hospital?: boolean; vet?: boolean; law?: boolean; latest?: FollowupCardType;
} => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const input = value as Record<string, unknown>;
    const safe: Record<string, boolean | FollowupCardType> = {};
    // `paper` 는 FOLLOWUP_CARD_TYPES 가 아니다(cardContexts 원문을 쓰지 않는다) — 존재 플래그만 받는다
    for (const type of ['weather', 'paper', ...FOLLOWUP_CARD_TYPES] as const) {
        if (typeof input[type] === 'boolean') safe[type] = input[type];
    }
    if (FOLLOWUP_CARD_TYPES.includes(input.latest as FollowupCardType)) safe.latest = input.latest as FollowupCardType;
    return safe;
};

/**
 * 산문 + 카드 합성 intent 에서 **카드만 도구 출력으로 고정한다.**
 *
 * 모델에게 카드 JSON 을 다시 쓰게 하면 카드를 빠뜨리거나 JSON 이 깨진다. 논문 카드는 5편 × 9필드라
 * 재작성 표면이 넓고, PMID·DOI 가 한 글자만 틀려도 사용자는 엉뚱한 논문으로 간다.
 * 그래서 산문은 모델이 쓰되 **카드는 코드가 붙인다** → DEV_260830 §6.6
 *
 * 모델이 쓴 같은 종류의 카드 블록은 지운다 — 남겨두면 카드가 두 번 렌더된다.
 */
export const pinCardToProse = (modelText: string, toolOutput: string, type: FastPassCardType, webUris: readonly string[] = []): string => {
    const card = toolOutput.trim().match(new RegExp(`\`\`\`json:${type}\\s*\\n[\\s\\S]*?\\n\`\`\``));
    if (!card) return modelText;
    /**
     * **결과가 없는 카드는 화면에 붙이지 않는다.** 빈 카드가 주는 정보는 "없다" 하나뿐인데 그건
     * 산문이 이미 말하고, 그 안내문은 사용자가 하지도 않은 요구("법령명을 더 구체적으로 입력해 주세요")를
     * 담을 수 있다(우리 오분류의 흔적) → DEV_260902
     *
     * 모델 컨텍스트에서는 지우지 않는다. 도구 출력은 그대로 가서 "조회했으나 없었다" 를
     * 알려주고(`buildEmptyCardRules` 가 그걸 읽고 답한다), **화면에만** 안 붙인다.
     */
    if (!cardHasResults(card[0])) {
        return modelText
            .replace(new RegExp(`\`\`\`json\\s*:\\s*${type}\\s*\\n[\\s\\S]*?\\n\`\`\``, 'g'), '')
            .trim();
    }

    const prose = dropDanglingMarkers(modelText
        .replace(new RegExp(`\`\`\`json\\s*:\\s*${type}\\s*\\n[\\s\\S]*?\\n\`\`\``, 'g'), '')
        // 카드를 열었다가 닫지 못한 잘린 블록도 걷어낸다
        .replace(new RegExp(`\`\`\`json\\s*:\\s*${type}[\\s\\S]*$`), '')
        .trim(), card[0], type, webUris);

    return prose ? `${prose}\n\n${card[0]}` : card[0];
};

/**
 * **붙이는 카드에 없는 번호를 가리키는 마커를 지운다.**
 *
 * 인용 마커 `[n]` 은 "이 메시지에 붙은 카드의 n번째" 라는 뜻이다. 멀티턴에서는 지난 턴 카드가
 * 히스토리에 남아 있어 모델이 그 번호를 가져다 쓰고, 이번 턴 카드가 1건이면 `[5]` 는 아무 데도
 * 가리키지 않는다. 프롬프트 지시로는 지켜지지 않으므로 카드를 코드가 붙이는 자리(DEV_260830 §6.6)에서
 * 계약도 코드가 지킨다 → DEV_260831
 *
 * 세 가지는 일부러 하지 않는다.
 *   · **문장은 지우지 않는다.** 이런 문장은 논문을 제목으로도 부르고 있어 마커만 빠지면 뜻이
 *     온전하다. 문장을 지우면 모델이 한 말을 우리가 바꾸는 것이라 더 나쁘다.
 *   · **`[3](url)` 은 건드리지 않는다** — grounding 인용 링크지 카드 마커가 아니다. 지우면 출처가 사라진다.
 *   · **카드를 못 읽으면 손대지 않는다** — 추측으로 사용자에게 갈 글자를 지우지 않는다.
 *
 * 주의: 범위 **안**의 잘못된 번호(지난 카드 3번을 뜻하는 `[3]`)는 여기서 못 잡는다. 결정적으로
 * 판정할 방법이 없다. 여기서 없애는 건 **가리킬 곳이 없는 마커**뿐이고, 그게 눈에 보이는 파손이다.
 */
const dropDanglingMarkers = (prose: string, cardBlock: string, type: FastPassCardType, webUris: readonly string[]): string => {
    if (type !== 'paper' || !prose) return prose;
    let count: number;
    try {
        const json = cardBlock.match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1];
        const papers = JSON.parse(json ?? '{}')?.papers;
        if (!Array.isArray(papers)) return prose;
        count = papers.length;
        // 번호 교정이 **먼저**다 — 링크형을 맨 마커로 바꾼 뒤라야 범위 검사가 그걸 볼 수 있다.
        prose = repairPaperMarkerLinks(prose, papers.map((p: any) => p?.url), webUris);
    } catch {
        return prose;
    }

    /**
     * 앞 공백까지 함께 잡는 이유: 산문은 조사를 마커에 **붙여** 쓴다 — "메타 분석 연구 [2]에 따르면".
     * 마커만 들어내면 "연구 에 따르면" 이 되므로, 마커 뒤가 곧바로 한글이면 앞 공백도 같이 걷어
     * "연구에 따르면" 을 남긴다. 마커 뒤에 공백이 있으면("논문 [5] 입니다") 앞 공백은 그대로 둔다.
     */
    return dropMarkersOutsideRange(prose, count);
};

/**
 * `[n]` 중 **1..count 밖**을 가리키는 것만 지운다. 문장은 남긴다.
 *
 * 스트리밍 경로가 이 함수를 직접 쓴다. Gemini 는 산문을 토큰으로 흘려 사용자에게 먼저 보내므로
 * 최종 메시지에 붙는 `pinCardToProse` 로는 늦다. 카드는 도구 종료 시점에 이미 있고 본문 첫 토큰은
 * 그 뒤라, route.ts 가 건수를 먼저 잡아 두면 스트림에도 같은 계약을 적용할 수 있다.
 */
/**
 * 카드 논문의 인용 URL 을 비교 가능한 형태로 줄인다.
 * `https://arxiv.org/abs/1706.03762v2` · `http://arxiv.org/abs/1706.03762/` → `arxiv.org/abs/1706.03762`
 */
const normalizeCitationUrl = (url: string): string =>
    url.trim().toLowerCase()
        .replace(/^https?:\/\//, '').replace(/^www\./, '')
        .replace(/[/)\].,]+$/, '')
        .replace(/(abs\/\S+?)v\d+$/, '$1');

/** 카드 출처로 쓰는 두 도메인. 이 밖의 링크는 grounding 이라 건드리지 않는다. */
const CARD_CITATION_HOST = /^(?:arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov)\//;

/**
 * `[N](url)` 의 **번호를 URL 로 교정한다** — 논문 카드 턴 전용.
 *
 * 산문이 URL 은 맞게 쓰고 번호를 틀리게 쓰는 경우가 있다(원 논문이 카드 2번인데 `[1](원 논문 URL)`).
 * `dropMarkersOutsideRange` 로는 원리적으로 못 잡는다 — `[1]` 은 범위 **안**이다. 틀린 건 가리키는
 * 대상이라 판정 근거는 번호가 아니라 URL 이어야 하고, URL 은 카드가 갖고 있어 결정적으로 판정된다 → DEV_260903
 *
 * 세 갈래로 나뉜다:
 *   · URL 이 카드 M 번과 일치 → `[M]` 으로 **고친다**(맨 마커로 — 링크는 카드가 이미 준다)
 *   · URL 이 arXiv/PubMed 인데 카드에 없음 → 마커만 뗀다. 카드 순번 계약을 어긴 번호이고,
 *     그런 문장은 논문을 제목으로도 부르고 있어 뜻이 온전하다(`dropMarkersOutsideRange` 와 같은 판단)
 *     단 이번 턴의 웹 검색 출처(`webUris`)면 남긴다 — 검색이 arXiv·PubMed 글을 찾은 것이다
 *   · 그 밖의 호스트 → **손대지 않는다.** grounding 인용 링크다(vertexaisearch 등)
 */
export const repairPaperMarkerLinks = (prose: string, paperUrls: string[], webUris: readonly string[] = []): string => {
    if (!prose || !Array.isArray(paperUrls) || paperUrls.length === 0) return prose;
    const normalized = paperUrls.map(u => normalizeCitationUrl(String(u ?? '')));
    return prose.replace(/(\s?)\[(\d+)\]\((https?:\/\/[^\s)]+)\)/g, (whole, lead: string, _n: string, url: string) => {
        const target = normalizeCitationUrl(url);
        const idx = normalized.findIndex(u => u && u === target);
        if (idx >= 0) return `${lead}[${idx + 1}]`;
        return CARD_CITATION_HOST.test(target) && !webUris.includes(url) ? '' : whole;
    });
};

const WEB_MARKER = new RegExp(`${MARKER_GROUP}(?!\\()`, 'g');

/**
 * 카드 논문 뒤에 이어 붙인 웹 출처 번호(`[6]`, 논문 5편)를 실제 링크 `[6](url)` 로 — 최신 동향 턴(trend-research.ts).
 * `[2, 6]`·`[4–7]` 처럼 섞이면 논문은 맨 마커, 웹은 링크로 나눈다. 범위 밖 번호는 그대로 두어 `dropMarkersOutsideRange` 가 지운다.
 */
export const linkWebMarkers = (prose: string, paperCount: number, refs: readonly { uri: string }[]): string => {
    if (!prose || !refs.length) return prose;
    return prose.replace(WEB_MARKER, (whole, group: string, at: number) => {
        const nums = markerNumbers(group, prose.slice(Math.max(0, at - 20), at));
        const isWeb = (n: number) => n > paperCount && n <= paperCount + refs.length;
        if (!nums?.some(isWeb)) return whole;
        // 끝이 목록을 벗어난 범위는 인용인지 알 수 없다(`[10–20]` 같은 값) — 글자 그대로
        if (/[-–—~]/.test(group) && nums.some(n => n < 1 || n > paperCount + refs.length)) return whole;
        const papers = nums.filter(n => !isWeb(n));
        return [...(papers.length ? [`[${papers.join(', ')}]`] : []), ...nums.filter(isWeb).map(n => `[${n}](${refs[n - paperCount - 1].uri})`)].join(' ');
    });
};

/**
 * GPT 웹 출처 번호를 카드 논문 뒤로 민다 — 둘 다 1부터 세면 한 답에 논문 `[1]` 과 웹 `[1]` 이 같이 나온다.
 * 카드에 이미 있는 논문을 가리키면 그 카드 번호로 바꾼다(paper-identity.ts).
 * 그런 출처와 본문이 쓰지 않은 출처는 목록에서 뺀다(번호만 있고 가리키는 곳이 없다).
 */
export const shiftWebCitations = <T extends { uri: string; title?: string; citationNumber?: number }>(prose: string, sources: T[], papers: readonly CardPaper[]): { text: string; sources: T[] } => {
    const paperCount = papers.length;
    const inCard = new Map(sources.map(s => [s.uri, cardNumberOf(s, papers)]));
    const byUri = new Map(sources.filter(s => s.citationNumber && !inCard.get(s.uri) && prose.includes(`](${s.uri})`)).map((s, i) => [s.uri, { ...s, citationNumber: paperCount + i + 1 }]));
    return {
        text: prose.replace(/([ \t]?)\[\d+\]\((https?:\/\/[^\s)]+)\)/g, (whole, lead: string, uri: string, at: number) => {
            const n = inCard.get(uri);
            // 바로 앞에 같은 논문 번호가 있으면 두 번 적지 않는다
            return n ? (new RegExp(`\\[${n}\\]$`).test(prose.slice(Math.max(0, at - 8), at)) ? '' : `${lead}[${n}]`) : byUri.has(uri) ? `${lead}[${byUri.get(uri)!.citationNumber}](${uri})` : whole;
        }),
        sources: [...byUri.values()],
    };
};

export const dropMarkersOutsideRange = (prose: string, count: number): string => {
    if (!prose || !Number.isFinite(count) || count <= 0) return prose;
    return prose
        // 뒤따르는 한글 한 글자까지 함께 잡아, 지울 때 앞 공백을 걷을지 그 자리에서 결정한다.
        // 전역 규칙(`한글 + 공백 + 조사` → 붙이기)으로 하면 안 된다 — 마커와 무관한
        //   "연구 가치가" 를 "연구가치가" 로 붙여버린다. 손대는 곳은 마커를 지운 자리뿐이다.
        .replace(/([ \t]?)\[(\d+(?:\s*,\s*\d+)*)\](?!\()([가-힣]?)/g,
            (whole, lead: string, group: string, next: string) => {
                const asked = group.split(/\s*,\s*/).map(Number);
                const kept = asked.filter(n => n >= 1 && n <= count);
                if (kept.length === asked.length) return whole;
                if (kept.length) return `${lead}[${kept.join(', ')}]${next}`;
                // 마커 뒤가 곧바로 한글이면 조사다("연구 [2]에") — 앞 공백까지 걷어야 "연구에" 가 된다.
                // 뒤에 공백·문장부호가 오면("논문 [5] 입니다") 앞 공백은 그대로 둔다.
                return next || lead;
            })
        // 마커를 들어낸 자리의 공백 정리 — "효과는 미미했다 [9]." 가 "…했다 ." 로 남으면 안 된다
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+([,.;:!?)\]}·])/g, '$1');
};


/** 카드를 산문에 고정하는 의도 — 라우터가 고른 DB 와 무관하게 카드 타입은 `paper` 하나다. */
export const PINNED_CARD_INTENT_SET = new Set(['paper_search', 'arxiv_search']);

/**
 * **스트리밍이 끝난 뒤 아직 사용자에게 못 간 카드 블록**을 돌려준다.
 *
 * Gemini 는 산문을 토큰 단위로 흘려 전송 버퍼를 먼저 채우고, 카드는 그 뒤 `pinCardToProse` 가
 * 최종 메시지에 붙인다. route.ts 는 "스트리밍이 아무것도 안 왔을 때만 최종 메시지를 보낸다" 는
 * 조건이라, 이 함수가 없으면 카드가 통째로 버려진다(OpenAI 는 이 경로로 스트리밍하지 않아 증상이 없다).
 *
 * 카드는 도구 출력으로 고정된 값이라 산문과 겹치지 않는다 — 이미 보낸 것만 빼고 이어 붙인다.
 * route.ts 와 하니스가 **같은 함수**를 써야 한다.
 */
export const pendingCardBlocks = (msgText: string, delivered: string, intent: string): string[] => {
    if (!msgText || !PINNED_CARD_INTENT_SET.has(intent)) return [];
    const cards = msgText.match(/```json:paper\n[\s\S]*?\n```/g) ?? [];
    // 빈 카드는 화면에 붙이지 않는다 — `pinCardToProse` 와 같은 이유(위 주석)
    return cards.filter(c => !delivered.includes(c) && cardHasResults(c));
};
