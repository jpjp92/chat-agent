/**
 * GPT 스트리밍 미리보기에서 출처 링크를 숨긴다(12-23 — 흐르는 동안 "(nobelprize.org)" 링크가 보였다가 끝에 번호 칩으로 바뀌었다).
 *
 * 모델 원문은 웹 검색 출처를 `([도메인](url))` 처럼 본문에 링크로 단다. 번호 칩은 완성 응답의 출처 주석으로
 * 서버가 끝에 만들므로(normalizeOpenAIWebCitations), 흐르는 동안엔 그 링크를 빼 두고 끝의 replaceText 가 칩을 넣는다.
 * 순수 함수 — 원문 누적값을 받아 "지금 보여도 되는 앞부분"을 돌려준다(덜 온 링크는 닫힐 때까지 보류).
 */

// 앞 공백은 남긴다 — 지우면 이미 보낸 글(끝 공백 포함)보다 짧아져 이어 붙이기가 끊긴다(미리보기 멈춤).
// 괄호로 감싼 링크 `([label](url))` · 맨 링크 중 라벨이 도메인처럼 생긴 것 `[nobelprize.org](url)`
const PAREN_LINK = /\(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)\)/g;
const DOMAIN_LINK = /\[(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\]\n]*)?\]\(https?:\/\/[^)\s]+\)/gi;
// 끝이 열린 링크의 시작 — `(` 하나, `([…`, `[…`, `[…](…` 가 닫히지 않은 채 끝나는 경우,
// 그리고 안쪽 링크는 닫혔지만 바깥 `)` 가 아직인 `([…](url)` — 여기서 안쪽만 지우면 `(` 가 먼저 나갔다가 다음 조각에서 사라진다
const OPEN_TAIL = /\(\[[^\]\n]*\]\(https?:\/\/[^)\s]*\)$|\(?\[[^\]\n]*(?:\](?:\([^)\s]*)?)?$|\($/;

export const previewWithoutSourceLinks = (raw: string): string => {
    const open = raw.match(OPEN_TAIL);
    const settled = open ? raw.slice(0, open.index) : raw;
    return settled.replace(PAREN_LINK, '').replace(DOMAIN_LINK, '');
};
