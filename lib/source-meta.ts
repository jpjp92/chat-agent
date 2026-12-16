import type { GroundingSource } from '../types';

const SNIPPET_MAX_CHARS = 200;

/** 원문 링크는 http/https 스킴만 허용한다(javascript:·data: 차단). */
export const isSafeHttpUrl = (uri: string): boolean => {
  try {
    const u = new URL(uri);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * 출처 칩·미리보기 favicon 도메인. Gemini grounding 링크는 전부 `vertexaisearch.cloud.google.com`
 * 경유라 호스트로 고르면 모두 구글 G 가 된다. 이때 제목 자리에 오는 도메인("chosun.com")을 쓴다.
 */
export const faviconDomain = (source: { uri: string; title?: string; siteName?: string }): string => {
  let host = '';
  try { host = new URL(source.uri).hostname; } catch { /* 잘못된 URI — 아래 폴백 */ }
  const title = (source.title || '').trim().toLowerCase();
  if (host.endsWith('vertexaisearch.cloud.google.com') && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(title)) {
    return title;
  }
  return host;
};

export const faviconUrl = (domain: string): string =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;

const bareHost = (x: string) => x.toLowerCase().replace(/^www\./, '');

const cleanSnippet = (raw: string | undefined, title: string): string | null => {
  if (!raw) return null;
  let text = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  // 발췌문 맨 앞이 제목을 그대로 반복하면 중복 문구만 걷어낸다.
  const normTitle = title.trim();
  if (normTitle.length >= 6 && text.toLowerCase().startsWith(normTitle.toLowerCase())) {
    const rest = text.slice(normTitle.length).replace(/^[\s\-:|·—]+/, '').trim();
    if (rest) text = rest;
  }
  if (text.length > SNIPPET_MAX_CHARS) {
    text = `${text.slice(0, SNIPPET_MAX_CHARS - 1).trimEnd()}…`;
  }
  return text;
};

interface SourceDisplayMeta {
  domain: string;
  title: string;
  showDomain: boolean;
  snippet: string | null;
  safeUri: string | null;
}

/** 출처 카드·시트 공통 표시 정보. 제목 자리에 도메인만 오면 두 줄 반복을 숨긴다. */
export const resolveSourceDisplay = (source: Pick<GroundingSource, 'uri' | 'title' | 'snippet' | 'siteName'>): SourceDisplayMeta => {
  const safeUri = isSafeHttpUrl(source.uri) ? source.uri : null;
  const domain = faviconDomain(source);
  const title = (source.title || '').trim() || domain || source.uri;
  const showDomain = Boolean(domain) && bareHost(domain) !== bareHost(title);
  const snippet = cleanSnippet(source.snippet, title);
  return { domain, title, showDomain, snippet, safeUri };
};

/** 모바일 폭 또는 호버가 없는 터치 기기면 미니 바텀시트 미리보기를 연다. */
export const isMobilePreviewViewport = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)').matches;
};

/** 목록과 미리보기 개수에서 같은 URL 허용 기준을 쓴다. 인용 번호는 보존한다. DB null·비배열 입력에도 안전하다. */
export const getValidSources = (sources?: GroundingSource[] | null): GroundingSource[] =>
  Array.isArray(sources) ? sources.filter(source => Boolean(source && typeof source.uri === 'string' && isSafeHttpUrl(source.uri))) : [];
