/**
 * 논문 글의 위·아래첨자 태그 → 유니코드 글자. 태그만 지우면 `10<sup>11</sup>` 이 1011 이 되어 뜻이 바뀐다(PMID 39753110, 12-24).
 * 검색·비교 쪽은 NFKC 로 되돌려 쓴다(`H₂O`.normalize('NFKC') === 'H2O').
 */
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '–': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '−': '₋', '–': '₋', '=': '₌', '(': '₍', ')': '₎' };

const convert = (kind: 'sup' | 'sub', inner: string): string => {
    const text = inner.replace(/<[^>]+>/g, '').trim();
    const table = kind === 'sup' ? SUP : SUB;
    if (!text) return '';
    if ([...text].every(ch => table[ch])) return [...text].map(ch => table[ch]).join('');
    // 유니코드에 없는 글자 — 숫자가 섞인 위첨자만 `^` 로 남긴다(뜻이 바뀐다). `PM<sub>2.5</sub>`·`®`·`TM` 은 붙여 써도 같은 말이다
    return kind === 'sup' && /\d/.test(text) ? `^(${text})` : text;
};

/** 엔티티를 푼 뒤, 남은 태그를 지우기 **전에** 부른다 */
export const scriptTagsToUnicode = (s: string): string => s
    // MathML 은 밑과 지수가 자식 둘이다 — 한 겹짜리(10^11, CO_2)만 옮긴다
    .replace(/<mml:m(sup|sub)>\s*(<mml:(mrow|mi|mn|mo|mtext)\b[^>]*>(?:(?!<mml:mrow|<mml:ms)[\s\S])*?<\/mml:\3>)\s*([\s\S]*?)<\/mml:m\1>/g, (_, k: 'sup' | 'sub', base: string, _t: string, idx: string) => `${base}${convert(k, idx)}`)
    .replace(/<(sup|sub)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, k: string, inner: string) => convert(k.toLowerCase() as 'sup' | 'sub', inner));
