import type { GroundingSource } from '../types';
import { GROUNDING_REDIRECT_HOST } from './grounding-redirect';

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

/** 출처를 열 때 쓰는 주소 — Gemini 경유 주소는 몇 주 뒤 끊겨, 서버가 채운 실제 주소가 있으면 그쪽이다 */
export const sourceHref = (source: Pick<GroundingSource, 'uri' | 'pageUrl'>): string =>
  source.pageUrl && isSafeHttpUrl(source.pageUrl) ? source.pageUrl : source.uri;

/**
 * 출처 칩·미리보기 favicon 도메인. Gemini grounding 링크는 전부 `vertexaisearch.cloud.google.com`
 * 경유라 호스트로 고르면 모두 구글 G 가 된다. 이때 제목 자리에 오는 도메인("chosun.com")을 쓴다.
 */
export const faviconDomain = (source: { uri: string; title?: string; siteName?: string; pageUrl?: string }): string => {
  let host = '';
  try { host = new URL(sourceHref(source)).hostname; } catch { /* 잘못된 URI — 아래 폴백 */ }
  const title = (source.title || '').trim().toLowerCase();
  if (host.endsWith(GROUNDING_REDIRECT_HOST) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(title)) {
    return title;
  }
  return host;
};

// 국가 도메인 앞 2단계 이름(`bbc.co.uk`·`snu.ac.kr`) — 이걸 건너뛰어야 대표 이름이 나온다
const SECOND_LEVEL = new Set(['co', 'ac', 'go', 'or', 'ne', 're', 'pe', 'com', 'net', 'org', 'gov', 'edu']);
/** 이니셜 색 개수 — `SourceFavicon` 의 색 표와 길이를 맞춘다 */
export const SOURCE_BADGE_TONES = 8;

/**
 * 출처 아이콘 = 대표 이름 첫 글자 + 도메인으로 정한 고정 색.
 * 외부 파비콘 서비스를 부르면 사용자 IP·출처 도메인이 그쪽으로 가서 쓰지 않는다(PLAN_IMPROVEMENT_ORDER_261218 §2-1).
 * 대표 이름: 최상위 도메인과 국가 2단계 이름을 뺀 마지막 이름(`news.naver.com`→naver, `bbc.co.uk`→bbc).
 * 같은 사이트의 하위 도메인은 같은 색이 되게 색도 대표 이름으로 고른다. 글자가 영숫자가 아니면 null(지구본).
 */
export const sourceBadge = (domain: string): { letter: string; tone: number } | null => {
  const labels = domain.trim().toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length < 2) return null;
  labels.pop();
  if (labels.length >= 2 && SECOND_LEVEL.has(labels[labels.length - 1])) labels.pop();
  const name = labels[labels.length - 1];
  if (!/^[a-z0-9]/.test(name) || name.startsWith('xn--')) return null;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { letter: name[0].toUpperCase(), tone: h % SOURCE_BADGE_TONES };
};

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
export const resolveSourceDisplay = (source: Pick<GroundingSource, 'uri' | 'title' | 'snippet' | 'siteName' | 'pageUrl' | 'pageTitle'>): SourceDisplayMeta => {
  const safeUri = isSafeHttpUrl(source.uri) ? sourceHref(source) : null;
  const domain = faviconDomain(source);
  const title = (source.pageTitle || source.title || '').trim() || domain || source.uri;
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
