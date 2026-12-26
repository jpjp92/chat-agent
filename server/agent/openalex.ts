/**
 * OpenAlex 로 arXiv 논문 찾기 — `arxiv-tool` 의 첫 조회. arXiv 검색 API 는 새 조회 대부분이 429·시간 초과다(12-26 실측 51/57)
 * → PLAN_PAPER_SYNTH_MODEL_261224 §8·§9. 카드 자료는 arXiv 응답과 같은 모양(`ArxivPaper`)으로 맞춘다.
 */
import { decodeHtmlEntities } from '../../lib/html-entities';
import { titleMatches } from './paper-title';

export interface ArxivPaper {
    arxivId: string;
    title: string;
    authors: string[];
    year: string;
    /** arXiv 1차 분류 — OpenAlex 에는 없어 빈 값 */
    category: string;
    journal: string;
    doi: string | null;
    /** 저널 게재 판본이 확인되는가 — 배지가 "게재됨"/"프리프린트"를 가르는 유일한 근거다. */
    published: boolean;
    url: string;
    summary: string;
    /** 가리킨 논문인데 OpenAlex 에 초록이 없다 — 빈 요약을 모델이 연구 내용으로 옮겨 적지 않게 이름을 붙인다 */
    abstractMissing?: true;
}
export type ArxivResult = { total: number; papers: ArxivPaper[] };

const API = 'https://api.openalex.org/works';
/** OpenAlex 에서 arXiv 저장소의 번호 */
const ARXIV_SOURCE = 'S4306400194';
/** 실측 최대 1.7초 — 넘으면 arXiv 로 내려가는 편이 낫다 */
const TIMEOUT_MS = 5_000;
/** 초록 없음(약 10%)·예전에 올린 논문(최신 동향에서 최대 70%)을 빼고도 자리가 차게 넉넉히 받는다. 검색 요금은 편수와 무관하다. */
const FETCH_COUNT = 20;

/** 초록 앞 두 문장 — arXiv 초록은 앞이 주제문이다 */
export const leadSentences = (abstract: string): string => abstract.split(/(?<=\.)\s+/).slice(0, 2).join(' ').slice(0, 400);

const clean = (s: string) => decodeHtmlEntities(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** `{낱말: [자리…]}` → 원문 */
export const restoreAbstract = (index: Record<string, number[]> | null | undefined): string => {
    const words: string[] = [];
    for (const [word, at] of Object.entries(index ?? {})) for (const i of at) words[i] = word;
    return clean(words.filter(Boolean).join(' ')).replace(/^abstract[\s:.—-]+/i, '');
};

/** arXiv 주소·DOI → 번호(버전 뺌). `2401.12345` 와 옛 `quant-ph/9802018` 둘 다. */
export const arxivIdOf = (url: string | null | undefined): string =>
    url?.match(/(?:arxiv\.org\/(?:abs|pdf)\/|10\.48550\/arxiv\.)((?:[a-z-]+(?:\.[a-z]{2})?\/)?\d[\d.]*\d)/i)?.[1] ?? '';

/** 처음 올린 연월 `YYYYMM` — 번호에 들어 있다. OpenAlex 의 날짜는 저널 게재일일 수 있어 "최신" 판정에 못 쓴다(12-26: 50편 중 18편이 예전 논문). */
export const postedMonth = (arxivId: string): string => {
    const m = arxivId.match(/^(?:.*\/)?(\d{2})(\d{2})/);
    return m ? `${Number(m[1]) > 90 ? '19' : '20'}${m[1]}${m[2]}` : '';
};

/** 모델이 쓴 arXiv 문법을 OpenAlex 문법으로 — 필드 이름은 떼고 분류 조건은 버린다. 쉼표·콜론은 필터 구분자라 남기지 않는다. */
export const toOpenAlexQuery = (query: string): string => {
    const q = query.normalize('NFKC')
        .replace(/\b(?:cat|id|rn|jr|co|au):(?:"[^"]*"|\S+)/g, ' ').replace(/\b(?:ti|abs|all):/g, ' ').replace(/\bANDNOT\b/g, 'NOT')
        .replace(/[^\p{L}\p{N}\s"()-]/gu, ' ');
    const balanced = (q.match(/"/g)?.length ?? 0) % 2 || q.split('(').length !== q.split(')').length ? q.replace(/["()]/g, ' ') : q;
    return balanced.replace(/\s+/g, ' ').trim().replace(/^(?:(?:AND|OR|NOT)\s+)+|(?:\s+(?:AND|OR|NOT))+$/g, '').replace(/\b(AND|OR)(?:\s+(?:AND|OR))+\b/g, '$1').trim();
};

type Location = { landing_page_url?: string | null; source?: { display_name?: string; type?: string } | null };
type Work = {
    title?: string | null; doi?: string | null; abstract_inverted_index?: Record<string, number[]> | null;
    authorships?: { author?: { display_name?: string } }[]; primary_location?: Location | null; locations?: Location[];
};

/** 저장소(arXiv·SSRN·RePEc)가 아닌 곳에 실렸으면 그 이름 */
const venueOf = (w: Work): string =>
    [w.primary_location, ...(w.locations ?? [])].find(l => l?.source?.display_name && ['journal', 'conference', 'book series'].includes(l.source.type ?? ''))?.source?.display_name ?? '';

/** 응답 → 카드 자료. arXiv 번호가 없으면 링크를 만들 수 없어 뺀다. `postedFrom`(YYYYMM)이 있으면 그 전에 올린 논문도 뺀다. */
export function parseOpenAlex(body: unknown, postedFrom = ''): ArxivResult {
    const { meta, results } = (body ?? {}) as { meta?: { count?: number }; results?: Work[] };
    if (!Array.isArray(results)) throw new Error('OpenAlex 응답에 results 가 없다');
    const papers: ArxivPaper[] = [];
    for (const w of results) {
        const arxivId = (w.locations ?? []).map(l => arxivIdOf(l.landing_page_url)).find(Boolean) || arxivIdOf(w.doi);
        const posted = postedMonth(arxivId);
        if (!arxivId || !w.title || posted < postedFrom || papers.some(p => p.arxivId === arxivId)) continue;
        const doi = w.doi?.replace(/^https?:\/\/doi\.org\//i, '') ?? '';
        const journal = venueOf(w);
        const summary = leadSentences(restoreAbstract(w.abstract_inverted_index));
        papers.push({
            arxivId, title: clean(w.title), authors: (w.authorships ?? []).map(a => a.author?.display_name ?? '').filter(Boolean),
            year: posted.slice(0, 4), category: '', journal,
            // 저장소가 붙인 DOI(arXiv·Research Square)는 게재 근거가 아니다
            doi: journal && doi && !/^10\.48550\//.test(doi) ? doi : null,
            published: !!journal, url: `https://arxiv.org/abs/${arxivId}`, summary, ...(summary ? {} : { abstractMissing: true as const }),
        });
    }
    return { total: meta?.count ?? papers.length, papers };
}

async function works(filter: string, perPage: number): Promise<unknown> {
    const key = process.env.OPENALEX_API_KEY;
    const params = new URLSearchParams({
        filter: `locations.source.id:${ARXIV_SOURCE},is_retracted:false,${filter}`, 'per-page': String(perPage),
        select: 'title,doi,abstract_inverted_index,authorships,primary_location,locations', ...(key ? { api_key: key } : {}),
    });
    const res = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
    return res.json();
}

/**
 * 제목·초록에서만 찾는다 — 전문까지 보는 `search` 는 arXiv 에 없는 분야에도 엉뚱한 논문을 돌려준다(조선 도자기 → 고천문학, 12-26).
 * 초록 없는 논문은 요약할 수 없어 주제 결과에서 뺀다.
 */
async function byTopic(query: string, limit: number, recentMonths?: number, now = new Date()): Promise<ArxivResult & { olderOnly: boolean }> {
    const filter = `title_and_abstract.search:${query}`;
    const pick = (r: ArxivResult) => ({ total: r.total, papers: r.papers.filter(p => p.summary).slice(0, limit) });
    if (recentMonths) {
        const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - recentMonths, 1)).toISOString().slice(0, 10);
        const recent = pick(parseOpenAlex(await works(`${filter},from_publication_date:${from}`, FETCH_COUNT), from.slice(0, 7).replace('-', '')));
        if (recent.papers.length) return { ...recent, olderOnly: false };
    }
    return { ...pick(parseOpenAlex(await works(filter, FETCH_COUNT))), olderOnly: !!recentMonths };
}

const byTitle = async (title: string): Promise<ArxivPaper | undefined> => {
    const words = title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
    return words ? parseOpenAlex(await works(`title.search:${words}`, 5)).papers.find(p => titleMatches(title, p.title)) : undefined;
};

/** 주제와 제목을 한꺼번에 — OpenAlex 는 초당 여러 번을 받는다. 하나라도 실패하면 던진다(부르는 쪽이 arXiv 로 내려간다). */
export async function searchOpenAlex(input: { query: string; titles: string[]; limit: number; recentMonths?: number }) {
    const query = toOpenAlexQuery(input.query);
    const [topic, hits] = await Promise.all([
        query ? byTopic(query, input.limit, input.recentMonths) : { total: 0, papers: [] as ArxivPaper[], olderOnly: false },
        Promise.all(input.titles.map(byTitle)),
    ]);
    const found = hits.filter((p, i): p is ArxivPaper => !!p && hits.findIndex(h => h?.arxivId === p.arxivId) === i);
    return { topic, found, notFound: input.titles.filter((_, i) => !hits[i]) };
}
