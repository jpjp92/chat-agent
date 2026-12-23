/**
 * HTML·XML 엔티티 풀기 — 논문 제목·초록(PubMed efetch·arXiv Atom)에 공통(12-23 — PubMed 초록의 `TGF-&#x3b2;` 가 그대로 보였다).
 * 10진·16진 숫자 참조는 `fromCodePoint`(4바이트 문자까지), 이름 참조는 논문에 실제로 나오는 것만. `&amp;` 는 마지막에 —
 * 먼저 풀면 `&amp;lt;` 가 `<` 로 두 번 풀린다.
 */
const NAMED: Record<string, string> = {
    lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', kappa: 'κ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', tau: 'τ', omega: 'ω',
    Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω',
    plusmn: '±', times: '×', deg: '°', micro: 'µ', le: '≤', ge: '≥', ne: '≠', minus: '−', ndash: '–', mdash: '—', hellip: '…',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', prime: '′',
};

const codePoint = (n: number, raw: string): string => {
    if (!Number.isFinite(n) || n < 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return raw;
    return String.fromCodePoint(n);
};

export const decodeHtmlEntities = (s: string): string =>
    s.replace(/&#x([0-9a-f]+);/gi, (raw, h) => codePoint(parseInt(h, 16), raw))
        .replace(/&#(\d+);/g, (raw, d) => codePoint(Number(d), raw))
        .replace(/&([a-z]+);/gi, (raw, name) => (name === 'amp' ? raw : NAMED[name] ?? raw))
        .replace(/&amp;/g, '&');
