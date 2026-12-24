type SearchProvider = 'google' | 'openai' | 'none';

type SearchProviderProfile = {
    provider: SearchProvider;
    label: string;
    toolName: string;
};

const SEARCH_PROVIDER_PROFILES: Record<SearchProvider, SearchProviderProfile> = {
    google: { provider: 'google', label: 'Google Search', toolName: 'googleSearch' },
    openai: { provider: 'openai', label: 'OpenAI Web Search', toolName: 'web_search' },
    none: { provider: 'none', label: 'None', toolName: 'none' },
};

/**
 * 시스템 프롬프트는 Gemini·OpenAI 공용이지만 호스팅 검색 도구의
 * 런타임 이름이 다르다. 이 요청에 실제로 선언된 도구를 주입해
 * OpenAI 턴에서 모델이 Google 전용 도구를 가정하지 않게 한다.
 */
/**
 * OpenAI web_search 는 순위 질문을 웹이 아니라 내부 스포츠 API(`oai-sports`)로 푼다.
 * 그 데이터는 **승·패만** 있어 축구의 무승부가 사라지고, 출처가 URL 이 아니라(`{type:'api'}`) 출처 칩도
 * 안 붙는다. 스포츠 매체 페이지를 찾게 하면 전체 표 + 웹 출처가 나온다 → DEV_261004
 * Gemini 는 google_search 가 웹 페이지를 주므로 해당 없음 — OpenAI 에만 붙인다.
 */
const OPENAI_SPORTS_STANDINGS_RULE = `- League standings: a win-loss-only sports data feed is incomplete (football has draws). Search sports media pages (BBC Sport, ESPN, Sky Sports, livesport, flashscore) for the current full table and answer as a Markdown table with played, won, drawn, lost, goal difference and points, citing those pages. Never present a win-loss-only table.`;

/**
 * "출처와 함께" 라고 물으면 Gemini 가 `(출처: 연합뉴스)` 를 글로 적어, 앱이 붙이는 번호 칩과 겹쳤다(저장된 답 6건 중 4건, 안 물으면 0/78).
 * Gemini 인용은 답이 끝난 뒤 앱이 붙여 모델이 모른다 — 그 사실을 알려 준다. GPT 는 스스로 인용을 달아 해당 없음(0/249) → DEV_261224 §21
 */
export const GOOGLE_SOURCE_CHIP_RULE = `- Sources are shown by the app: after you finish, it attaches a clickable numbered source chip to every grounded sentence. That already fulfils a request such as "with sources" or "출처와 함께", so end each sentence normally and leave out written source labels like "(출처: 연합뉴스)" and any closing source list. Mention an outlet by name only when it is part of the fact itself (who reported, surveyed or announced it).`;

export const buildSearchProviderInstruction = (provider: SearchProvider): string => {
    const profile = SEARCH_PROVIDER_PROFILES[provider];
    const enabled = provider !== 'none';

    return `[ACTIVE_WEB_SEARCH]
enabled=${enabled}
provider=${profile.label}
tool=${profile.toolName}
${enabled
        ? `- The runtime has declared the ${profile.toolName} hosted search capability for this response.
- Use web-derived claims and citations only when that capability actually returns search results.
- Never print or simulate tool-call syntax; use the declared capability through the API.${provider === 'openai' ? `\n${OPENAI_SPORTS_STANDINGS_RULE}` : `\n${GOOGLE_SOURCE_CHIP_RULE}`}`
        : `- No hosted web search capability is declared for this response.
- Do not claim that a live search occurred and do not fabricate citations, source URLs, or search results.`}
[/ACTIVE_WEB_SEARCH]`;
};

export const withSearchProviderInstruction = (
    instruction: string,
    provider: SearchProvider,
): string => `${instruction}\n\n${buildSearchProviderInstruction(provider)}`;
