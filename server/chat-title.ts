/**
 * 대화 제목 만들기 — 라우트(app/api/summarize-title)의 순수한 부분. 하루 한도를 넘으면 질문 앞부분이 제목이 된다(답은 왔는데 제목이 없으면 이상하다).
 * 한 번에 보내는 양과 시도 횟수도 묶는다: 회원이 주소를 직접 불러도 큰 글로 유료 키를 쓰지 못한다(DEV_261224 §23).
 */
const TITLE_PROMPTS: Record<string, string> = {
    ko: "아래 대화의 핵심 내용을 담은 완결된 명사형 제목을 한국어로 만들어줘. '~앞두고', '~관련' 같은 미완성 구로 끝내지 말고, 무슨 내용인지 한눈에 알 수 있게 써줘. 단어 수는 5~15단어 사이. 따옴표 없이 제목만 출력.",
    en: "Write a complete, self-contained title for the conversation below. Do not use trailing phrases like 'ahead of...' or 'regarding...'. Make it informative at a glance, 5–15 words. Output only the title without quotes.",
    es: "Escribe un título completo y autónomo para la conversación. No uses frases incompletas. Hazlo informativo, entre 5 y 15 palabras. Solo el título, sin comillas.",
    fr: "Écris un titre complet et autonome pour la conversation. Pas de phrases incomplètes. Informatif en un coup d'œil, 5 à 15 mots. Uniquement le titre, sans guillemets."
};
export const FALLBACK_TITLE = 'New Chat';
const MAX_MESSAGES = 6;
const MAX_USER_CHARS = 1000;
const MAX_ANSWER_CHARS = 500;
const MAX_QUESTION_TITLE = 40;

// 원문이 수 MB 여도 정규식이 오래 돌지 않게 먼저 넉넉히 자르고(카드·주소를 지우면 줄어든다) 정리한 뒤 다시 자른다
const PRE_CUT = 20;
const cap = (t: string, n: number) => t.length > n ? `${t.slice(0, n)}...` : t;
const stripUrls = (t: string) => t.replace(/https?:\/\/[^\s]+/g, '').replace(/\s+/g, ' ').trim();
const stripMarkdown = (t: string) => t.replace(/```[\s\S]*?```/g, '').replace(/[*_`>#~\[\]]/g, '').replace(/\s+/g, ' ').trim();

export const buildTitlePrompt = (history: unknown, language: unknown): string | null => {
    if (!Array.isArray(history) || !history.length) return null;
    const lines = history.slice(-MAX_MESSAGES).map((m: { role?: unknown; content?: unknown } | null) => {
        const raw = typeof m?.content === 'string' ? m.content : '';
        return m?.role === 'user'
            ? `User: ${cap(stripUrls(raw.slice(0, MAX_USER_CHARS * PRE_CUT)), MAX_USER_CHARS)}`
            : `Assistant: ${cap(stripMarkdown(raw.slice(0, MAX_ANSWER_CHARS * PRE_CUT)), MAX_ANSWER_CHARS)}`;
    });
    const prompt = (typeof language === 'string' && Object.hasOwn(TITLE_PROMPTS, language)) ? TITLE_PROMPTS[language] : TITLE_PROMPTS.ko;
    return `${prompt}\n\n[대화 내용]\n${lines.join('\n')}`;
};

/** 모델 없이 — 첫 질문의 앞부분. 글이 없으면(첨부·주소만) 기본 제목 */
export const titleFromQuestion = (history: unknown): string => {
    const first = Array.isArray(history) ? history.find((m: { role?: unknown } | null) => m?.role === 'user') as { content?: unknown } | undefined : undefined;
    const raw = typeof first?.content === 'string' ? first.content.slice(0, MAX_USER_CHARS * PRE_CUT) : '';
    const text = [...stripUrls(stripMarkdown(raw))];
    if (!text.length) return FALLBACK_TITLE;
    return text.length > MAX_QUESTION_TITLE ? `${text.slice(0, MAX_QUESTION_TITLE).join('').trim()}…` : text.join('');
};

/** 모델마다 한 번 — 실패·빈 답이면 다음 모델. 까닭을 가리지 않는다(같은 키로 같은 요청을 되풀이해도 결과가 같다) */
export const titleFrom = async (models: readonly string[], ask: (model: string) => Promise<string | undefined>): Promise<string> => {
    for (const model of models) {
        try {
            const line = (await ask(model))?.split('\n').map(l => l.trim()).find(Boolean) ?? '';
            const title = line.replace(/["'「」『』]/g, '').trim();
            if (title) return title;
        } catch (error) {
            console.warn('[Title API] model failed', { model, status: (error as { status?: unknown })?.status ?? 'error' });
        }
    }
    return FALLBACK_TITLE;
};
