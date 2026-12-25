/**
 * Gemini 웹 출처의 실제 주소·페이지 제목 — 답이 끝난 뒤에 채운다.
 * Gemini 는 출처를 구글 경유 주소와 도메인으로만 준다(저장된 제목 전부 도메인). 경유 주소는 시간이 지나면 끊기므로 실제 주소도 남긴다.
 * 본문 인용 링크가 `uri` 로 출처와 짝지어져 있어 `uri` 는 바꾸지 않고 `pageUrl`·`pageTitle` 을 더한다.
 * 실패는 조용히 — 못 채운 출처는 지금처럼 도메인으로 보인다.
 */
import { GROUNDING_REDIRECT_PATTERN } from '../lib/grounding-redirect';
import { decodeHtmlEntities } from '../lib/html-entities';
import { BROWSER_UA } from './browser-ua';
import { safeFetch } from './ssrf';

type WebSource = { uri: string; title?: string; citationNumber?: number; pageUrl?: string; pageTitle?: string };
type PageMeta = Pick<WebSource, 'pageUrl' | 'pageTitle'>;

const REDIRECT_RE = new RegExp(`^https://${GROUNDING_REDIRECT_PATTERN}`);
const CONCURRENCY = 6;
const PER_SOURCE_MS = 3_500;
/** 전체 상한 — 넘으면 그때까지 채운 것만 쓴다 */
const TOTAL_MS = 6_000;
const HEAD_BYTES = 256 * 1024;
const TITLE_MAX = 200;

export const needsPageMeta = (s: WebSource): boolean => !!s.citationNumber && !s.pageUrl && REDIRECT_RE.test(s.uri);

// 차단·오류 화면의 제목은 출처 제목이 아니다
const BLOCK_TITLE = /^(just a moment|attention required|access denied|forbidden$|error(?: \d{3}|$)|robot check|are you a (human|robot)|verify(ing)? (you|that)|security check|un attimo|un momento|einen moment|un instant|(page )?not found|request rejected|잠시만|접근이? ?(거부|차단)|브라우저 확인|페이지를 찾을 수|(4\d\d|50\d)(?: ?[-:|]? ?(error|forbidden|not found|unauthorized|bad|too many|service|internal|gateway)|$))/i;

const cleanTitle = (raw: string, domain = ''): string | undefined => {
    // `&amp;#8217;` 처럼 두 번 감싼 사이트가 있어 두 번 푼다
    const title = decodeHtmlEntities(decodeHtmlEntities(raw)).replace(/\s+/g, ' ').trim();
    if (title.length < 2 || title.includes('\uFFFD') || BLOCK_TITLE.test(title) || /captcha/i.test(title)) return undefined;
    if (domain && title.toLowerCase().replace(/^www\./, '') === domain.toLowerCase().replace(/^www\./, '')) return undefined;
    return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).trimEnd()}…` : title;
};

/** HTML 앞부분 → 제목. og:title 이 사이트 이름 꼬리가 없어 먼저 본다 */
export const pageTitleOf = (html: string, domain = ''): string | undefined => {
    const metaTag = html.match(/<meta\b[^>]{0,300}\b(?:property|name)=["']?og:title\b[^>]{0,1000}>/i)?.[0];
    const og = metaTag?.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i);
    return cleanTitle(og?.[1] ?? og?.[2] ?? '', domain) ?? cleanTitle(html.match(/<title\b[^>]{0,200}>([^<]{1,1000})<\/title/i)?.[1] ?? '', domain);
};

/** 제목이 나올 때까지만(최대 256KB) 읽는다 — 큰 페이지를 끝까지 받지 않는다 */
const readHead = async (res: Response): Promise<string> => {
    const reader = res.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let total = 0;
    let seen = '';
    const ascii = new TextDecoder('latin1');
    try {
        while (total < HEAD_BYTES) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            total += value.byteLength;
            seen = seen.slice(-16) + ascii.decode(value);
            if (/<\/head|<body/i.test(seen)) break;
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
    const bytes = Buffer.concat(chunks);
    const declared = res.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1]
        ?? bytes.subarray(0, 4096).toString('latin1').match(/<meta[^>]{0,200}charset=["']?([\w-]+)/i)?.[1];
    try { return new TextDecoder(declared ?? 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
};

/** 페이지는 확인 화면·늦은 제목으로 막히지만 공식 조회가 있는 곳 — 키 없이 제목만 받는다 */
export const titleLookupOf = (pageUrl: string): { url: string; pick: (json: any) => unknown } | null => {
    const u = new URL(pageUrl);
    const host = u.hostname.replace(/^(www|m)\./, '');
    if (host === 'youtube.com' || host === 'youtu.be') return { url: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(pageUrl)}`, pick: j => j?.title };
    const pubmed = host === 'pubmed.ncbi.nlm.nih.gov' ? u.pathname.match(/^\/(\d+)/)?.[1] : undefined;
    const pmc = /^(pmc\.)?ncbi\.nlm\.nih\.gov$/.test(host) ? u.pathname.match(/\/PMC(\d+)/i)?.[1] : undefined;
    const id = pubmed ?? pmc;
    return id ? { url: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=${pubmed ? 'pubmed' : 'pmc'}&id=${id}&retmode=json`, pick: j => j?.result?.[id]?.title } : null;
};

type Fetcher = (url: string, init: RequestInit, maxHops?: number) => Promise<Response>;

const metaOf = async (uri: string, signal: AbortSignal, fetchPage: Fetcher, onUrl: (url: string) => void): Promise<string | undefined> => {
    const hop = await fetch(uri, { method: 'HEAD', redirect: 'manual', signal });
    const pageUrl = hop.headers.get('location') ?? '';
    if (!/^https?:\/\//i.test(pageUrl) || REDIRECT_RE.test(pageUrl)) return undefined;
    onUrl(pageUrl); // 제목을 못 읽어도 실제 주소는 남는다
    const lookup = titleLookupOf(pageUrl);
    if (lookup) {
        const r = await fetch(lookup.url, { signal });
        const title = r.ok ? lookup.pick(await r.json()) : undefined;
        return typeof title === 'string' ? cleanTitle(title.replace(/<[^>]+>/g, '')) : undefined;
    }
    const res = await fetchPage(pageUrl, { signal, headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ko,en;q=0.8' } });
    if (!res.ok || !/html/i.test(res.headers.get('content-type') ?? '')) { await res.body?.cancel().catch(() => {}); return undefined; }
    return pageTitleOf(await readHead(res), new URL(pageUrl).hostname);
};

/** 인용된 Gemini 출처의 메타 — `uri` → 메타. 항상 resolve 한다 */
export const fetchPageMeta = async (sources: readonly WebSource[], { fetchPage = safeFetch as Fetcher, totalMs = TOTAL_MS } = {}): Promise<Map<string, PageMeta>> => {
    const queue = [...new Set(sources.filter(needsPageMeta).map(s => s.uri))];
    const found = new Map<string, PageMeta>();
    const deadline = AbortSignal.timeout(totalMs);
    const worker = async () => {
        for (let uri = queue.shift(); uri && !deadline.aborted; uri = queue.shift()) {
            const key = uri;
            try {
                const pageTitle = await metaOf(key, AbortSignal.any([deadline, AbortSignal.timeout(PER_SOURCE_MS)]), fetchPage, pageUrl => found.set(key, { pageUrl }));
                if (pageTitle) found.set(key, { ...found.get(key), pageTitle });
            } catch { /* 이 출처만 도메인으로 남는다 */ }
        }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    return found;
};

/** 답이 끝난 뒤 한 번 — 화면에 먼저 보내고 저장한다. 어느 단계가 실패해도 답과 저장된 메시지는 그대로다 */
export const fillPageMeta = async <T extends WebSource>({ sources, send, save, traceId, fetchMeta = fetchPageMeta }: {
    sources: readonly T[];
    send: (meta: Record<string, PageMeta>) => void;
    save: (sources: T[]) => PromiseLike<{ error: { code?: unknown } | null }>;
    traceId: string;
    fetchMeta?: (sources: readonly WebSource[]) => Promise<Map<string, PageMeta>>;
}): Promise<void> => {
    const startedAt = Date.now();
    try {
        const meta = await fetchMeta(sources);
        const values = [...meta.values()];
        const ms = Date.now() - startedAt;
        let saved = false;
        if (meta.size) {
            send(Object.fromEntries(meta));
            saved = !(await save(sources.map(s => ({ ...s, ...meta.get(s.uri) })))).error;
        }
        console.log(`[source-meta] ${JSON.stringify({ traceId, n: new Set(sources.filter(needsPageMeta).map(s => s.uri)).size, url: values.length, title: values.filter(v => v.pageTitle).length, ms, saved })}`);
    } catch {
        console.warn(`[source-meta] ${JSON.stringify({ traceId, error: 'failed', ms: Date.now() - startedAt })}`);
    }
};
