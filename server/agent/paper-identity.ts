/**
 * 웹 출처가 카드에 이미 있는 논문인지 — 같은 논문이 카드 1번이면서 웹 12번으로 두 번 나오지 않게 한다.
 *
 * 확실한 것만 같다고 본다(카드와 같은 주소 · 논문 사이트의 DOI 나 긴 제목 전체 일치). 놓치면 번호가 둘일 뿐이지만, 잘못 합치면 다른 글의 내용이
 * 카드 논문의 것이 된다. Gemini 웹 출처는 이 시점에 제목이 도메인, 주소가 리다이렉트라 여기서 가려지지 않는다.
 */
export type CardPaper = { title: string; url: string; doi: string };

/** 카드 논문 — 순서가 곧 번호. 카드를 못 읽으면 빈 목록(웹 번호는 1부터). */
export const cardPapers = (toolOutput: string): CardPaper[] => {
    try {
        const papers = JSON.parse(toolOutput.match(/```json:paper\s*\n([\s\S]*?)\n```/)?.[1] ?? '{}')?.papers;
        return Array.isArray(papers) ? papers.map(p => ({ title: String(p?.title ?? ''), url: String(p?.url ?? ''), doi: String(p?.doi ?? '') })) : [];
    } catch { return []; }
};

const plainUrl = (raw: string): string => {
    let url = raw.trim().replace(/[?#].*$/, '');
    try { url = decodeURIComponent(url); } catch { /* 깨진 퍼센트 인코딩은 그대로 비교 */ }
    return url.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/+$/, '')
        .replace(/^arxiv\.org\/(?:pdf|html)\//, 'arxiv.org/abs/').replace(/^(arxiv\.org\/abs\/.+?)(?:\.pdf)?$/, '$1').replace(/^(arxiv\.org\/abs\/.+?)v\d+$/, '$1');
};

/**
 * 논문 자체를 싣는 사이트(하위 도메인 포함). 제목과 주소는 페이지를 만든 사람이 정하므로, 그 밖의 사이트가
 * 논문 제목이나 DOI 를 달고 있어도 그 글의 내용이 논문의 것이라는 보장이 없다. 누구나 글을 올리는 곳은 넣지 않는다.
 */
const PAPER_HOSTS = [
    'doi.org', 'arxiv.org', 'pubmed.ncbi.nlm.nih.gov', 'pmc.ncbi.nlm.nih.gov', 'europepmc.org', 'biorxiv.org', 'medrxiv.org',
    'nature.com', 'sciencedirect.com', 'cell.com', 'thelancet.com', 'science.org', 'pnas.org', 'nejm.org', 'jamanetwork.com', 'bmj.com',
    'link.springer.com', 'biomedcentral.com', 'onlinelibrary.wiley.com', 'tandfonline.com', 'academic.oup.com', 'journals.sagepub.com',
    'journals.plos.org', 'frontiersin.org', 'mdpi.com', 'journals.aps.org', 'pubs.acs.org', 'pubs.rsc.org', 'iopscience.iop.org',
    'ieeexplore.ieee.org', 'dl.acm.org', 'aclanthology.org', 'openaccess.thecvf.com',
];
const isPaperSite = (raw: string): boolean => {
    try {
        const { protocol, hostname } = new URL(raw.trim());
        return /^https?:$/.test(protocol) && PAPER_HOSTS.some(h => hostname === h || hostname.endsWith(`.${h}`));
    } catch { return false; }
};

// DOI 뒤에 글자가 더 이어지면 다른 논문이다(`…abc.1` 과 `…abc.12`)
const DOI_END = /^(?:v\d+)?(?:$|\/|\.(?:pdf|full|abstract|short)\b)/;
const hasDoi = (url: string, rawDoi: string): boolean => {
    const doi = rawDoi.trim().toLowerCase();
    if (!/^10\.\d{4,}\/\S+$/.test(doi)) return false;
    // nature.com 은 주소에 DOI 뒷부분만 쓴다
    const keys = [`/${doi}`, ...(doi.startsWith('10.1038/') ? [`nature.com/articles/${doi.slice(8)}`] : [])];
    return keys.some(key => { const at = url.indexOf(key); return at >= 0 && DOI_END.test(url.slice(at + key.length)); });
};

/** "Object Detection and Tracking" 같은 짧은 제목은 강의·백과 문서와 겹친다 */
const MIN_TITLE_CHARS = 40;
const plainTitle = (t: string): string => t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 페이지 제목과, 뒤에 붙은 사이트 이름(" - ScienceDirect", " | Nature")을 하나씩 뗀 것 */
const titleForms = (title: string): string[] => {
    const parts = title.split(/\s+[-–—|]\s+/);
    return parts.slice(0, 3).map((_, i) => plainTitle(parts.slice(0, parts.length - i).join(' '))).filter(t => t.length >= MIN_TITLE_CHARS);
};

/** 웹 출처와 같은 카드 논문의 번호(1부터). 없으면 0. */
export const cardNumberOf = (ref: { title?: string; uri: string }, papers: readonly CardPaper[]): number => {
    const url = plainUrl(ref.uri);
    const paperSite = isPaperSite(ref.uri);
    const byAddress = papers.findIndex(p => (p.url && plainUrl(p.url) === url) || (paperSite && hasDoi(url, p.doi)));
    if (byAddress >= 0 || !paperSite) return byAddress + 1;
    const forms = titleForms(ref.title ?? '');
    return papers.findIndex(p => forms.includes(plainTitle(p.title))) + 1;
};
