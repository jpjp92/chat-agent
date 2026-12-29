/**
 * 논문 제목 판정 공통부 — PubMed(`paper-tool`)·arXiv(`arxiv-tool`)가 같은 기준을 쓴다.
 * 사용자가 가리킨 논문(사진·PDF·인용 목록·이전 대화의 제목)을 주제가 비슷한 다른 논문으로 바꿔치지 않으려는 것이다
 * → DEV_261208 §3 · DEV_261219 §3·§5·§7
 */

/** 두 공급자·두 경로(LangChain zod·OpenAI 레지스트리)가 같은 문안을 쓴다 — 여러 벌이면 한쪽만 고쳐진다. */
export const PAPER_TITLES_DESCRIPTION =
    "사용자가 특정 논문을 가리킬 때만 쓴다 — 질문에 논문 제목을 직접 적었거나, 첨부 사진·PDF, 인용 목록, 이전 대화에 제목이 보이는 경우. " +
    "제목을 번역·축약하지 말고 원문 그대로, 논문마다 하나씩(최대 3). 일반 주제 검색이면 비운다.";

/** 한 턴에 제목으로 찾는 논문 수 상한 — 제목마다 검색이 한 번씩 더 나간다. */
const MAX_TITLES = 3;
/** 제목 일치 판정 — 요청·결과 단어 집합의 겹침 비율. 문장부호·대소문자·끝 마침표 차이는 정규화가 흡수한다. */
const TITLE_MATCH_MIN = 0.8;

const titleWords = (t: string) => new Set(t.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean));

/**
 * 요청한 제목과 찾은 제목이 같은 논문인가. 같은 분야 리뷰는 단어가 절반쯤 겹치므로 기준을 높게 둔다.
 */
export const titleMatches = (requested: string, found: string): boolean => {
    const a = titleWords(requested), b = titleWords(found);
    if (!a.size || !b.size) return false;
    let shared = 0;
    for (const w of a) if (b.has(w)) shared++;
    return shared / Math.max(a.size, b.size) >= TITLE_MATCH_MIN;
};

/** 요청 제목 정리 — 중복·빈 값 제거, 상한까지 */
export const wantedTitles = (titles: string[] | null | undefined): string[] =>
    [...new Set((titles ?? []).map(t => t.trim()).filter(Boolean))].slice(0, MAX_TITLES);

/**
 * 제목 검색이 놓친 요청 논문을 주제 검색 결과에서 건진다 — 같은 논문이 "못 찾음" 상자와 목록에
 * 동시에 뜨는 모순을 막는 안전망(검증 기준은 같은 `titleMatches`).
 */
export const promoteTopicMatches = <P extends { title: string }>(notFound: string[], pool: P[]): { found: P[]; notFound: string[] } => {
    const found: P[] = [], still: string[] = [];
    for (const t of notFound) {
        const hit = pool.find(p => titleMatches(t, p.title) && !found.includes(p));
        if (hit) found.push(hit); else still.push(t);
    }
    return { found, notFound: still };
};

/** 질문에 이 제목이 그대로 적혀 있나 — 흔한 말과 겹치지 않게 다섯 낱말 이상만 */
export const titleTypedIn = (question: string, title: string): boolean => {
    const norm = (t: string) => ` ${t.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
    const words = norm(title);
    return words.trim().split(' ').length >= 5 && norm(question).includes(words);
};
/** 질문 원문 — 모델이 채우지 않는다. 작은 모델이 제목을 `titles` 대신 검색어로 풀어 버려(12-24, 4/4) 코드가 대조한다 */
export const withQuestionArg = (args: Record<string, unknown>, question: string): Record<string, unknown> => ({ ...args, question: question.slice(0, 2000) });

/**
 * 정정된 논문은 초록 전체를 빼고 넘긴다 — 웹에서 찾은 글을 함께 주는 최신 동향 턴만. 초록의 숫자는 정정 전 값인데(116 → 115),
 * 그게 손에 있으면 모델이 출판사 페이지를 찾지 않는다(문구로 시켜도 0/3, 12-24).
 */
export const withoutCorrectedAbstracts = (output: string): string => output.replace(/(```json:paper\s*\n)([\s\S]*?)(\n```)/, (whole, open: string, json: string, close: string) => {
    try {
        const card = JSON.parse(json);
        if (!Array.isArray(card?.papers)) return whole;
        card.papers = card.papers.map((p: Record<string, unknown>) => { if (!p?.correctionNotice) return p; const { abstract: _old, ...rest } = p; return rest; });
        return `${open}${JSON.stringify(card)}${close}`;
    } catch { return whole; }
});

/**
 * 가리킨 논문에 정정문이 있고 초록 전체도 받았나. 이런 턴은 종합에서 웹을 쓰지 않는다 — 웹에는 고친 초록과 고치지 않은
 * PDF 가 섞여 있어 모델이 정정 방향을 거꾸로 말하고, 어느 쪽이 옛 값인지 지시문으로 알려도 0/5 였다(DEV_261229 §5·§6).
 * 초록 값에 "정정 전일 수 있다"를 붙이는 편이 틀리지 않는다.
 */
export const hasCorrectedAbstract = (output: string): boolean => {
    try {
        const papers = JSON.parse(output.match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}')?.papers;
        return Array.isArray(papers) && papers.some((p: Record<string, unknown>) => !!p?.correctionNotice && !!p.abstract);
    } catch { return false; }
};

/** 기간 제한 — 모델이 채우지 않는다. 라우터의 최신 동향 판정이 코드로 넣고, 아니면 지운다(trend-research.ts `withRecencyArg`). */
export const RECENT_MONTHS_DESCRIPTION = 'Set by the system. Never fill this in.';
