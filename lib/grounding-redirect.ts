/**
 * Gemini 가 출처로 주는 구글 경유 주소 — 사람이 읽을 수 없고 한 달쯤 뒤 끊긴다.
 * 자르는 자리(전체 일치·본문 속·마크다운 링크)는 쓰는 곳마다 달라 주소 조각만 함께 쓴다.
 */
export const GROUNDING_REDIRECT_HOST = 'vertexaisearch.cloud.google.com';
export const GROUNDING_REDIRECT = `${GROUNDING_REDIRECT_HOST}/grounding-api-redirect/`;
/** 정규식에 끼워 넣는 꼴 */
export const GROUNDING_REDIRECT_PATTERN = GROUNDING_REDIRECT.replace(/\./g, '\\.');
