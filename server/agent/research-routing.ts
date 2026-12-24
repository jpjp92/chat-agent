import type { IntentType, ResearchGoal } from './state';

const VALID_GOALS = new Set<ResearchGoal>(['concept', 'literature', 'trend', 'identify', 'verify', 'none']);

/** 라우터 응답의 research_goal 파싱 — 누락·오타는 기존 동작(none)으로 안전 폴백한다. */
export const parseResearchGoal = (raw: unknown): ResearchGoal =>
    typeof raw === 'string' && VALID_GOALS.has(raw as ResearchGoal) ? (raw as ResearchGoal) : 'none';

/**
 * 라우터 LLM 출력(intent · paper_source · research_goal)을 최종 실행 경로로 파생한다.
 * - identify(특정 발표·신물질 식별): 논문 DB 단독 강제 대신 general + 웹 검색으로 단일 매핑한다.
 * - paper_search: paper_source(pubmed/arxiv/none)에 따라 arxiv_search 또는 general로 파생한다.
 * - none/누락: 기존 동작을 그대로 유지하며 검색을 억제하지 않는다.
 */
export const applyResearchRouting = (input: {
    intent: IntentType;
    paperSource: unknown;
    researchGoal: ResearchGoal;
    llmNeedsSearch: boolean | undefined;
}): {
    intent: IntentType;
    llmNeedsSearch: boolean | undefined;
    reason?: string;
} => {
    const { researchGoal, llmNeedsSearch } = input;
    let { intent } = input;

    if (researchGoal === 'identify' && (intent === 'paper_search' || intent === 'arxiv_search' || intent === 'general')) {
        return {
            intent: 'general',
            llmNeedsSearch: true,
            reason: intent === 'general' ? undefined : `${intent}→general(identify)`,
        };
    }

    if (intent === 'paper_search') {
        if (input.paperSource === 'arxiv') {
            intent = 'arxiv_search';
            return { intent, llmNeedsSearch, reason: 'paper_search→arxiv_search' };
        }
        if (input.paperSource !== 'pubmed') {
            intent = 'general';
            return { intent, llmNeedsSearch, reason: 'paper_search→general(outside-db)' };
        }
    }

    return { intent, llmNeedsSearch };
};

/**
 * [turn] 로그의 intentFrom 판정.
 * `paper_search → arxiv_search` 같은 라우터 내부 정상 파생은 가드 개입이 아니라 `'router'`로 기록한다.
 */
export const resolveIntentFrom = (
    llmIntent: IntentType | null,
    routerDerivedIntent: IntentType | null,
    finalIntent: IntentType,
): 'rule' | 'router' | 'guard' => {
    if (llmIntent === null) return 'rule';
    if (finalIntent === llmIntent || finalIntent === routerDerivedIntent) return 'router';
    return 'guard';
};
