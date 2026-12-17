/**
 * 답 본문에서 "한 단어 안에 문자 체계가 섞인" 토막을 찾는다 — 모델이 낱말 하나를 다른 언어 토큰으로
 * 시작·끝내는 이탈(`алхим술이`, `십数만`). 순수 함수·네트워크 없음. 1단계는 기록만 한다
 * (PLAN_OUTPUT_LANGUAGE_GUARD_261210 §3).
 */

/** 글자 문자 체계 — Greek 은 뺀다(θ·α·Ω 기호가 한국어 답에 정상으로 붙는다). 숫자·기호·결합 문자도 대상 밖. */
const LETTER_SCRIPTS = [
    'Hangul', 'Latin', 'Cyrillic', 'Han', 'Hiragana', 'Katakana',
    'Arabic', 'Hebrew', 'Thai', 'Devanagari', 'Armenian', 'Georgian',
    'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala',
    'Myanmar', 'Khmer', 'Lao', 'Tibetan', 'Ethiopic',
] as const;
type LetterScript = (typeof LETTER_SCRIPTS)[number];

/**
 * 앞 글자에 공백 없이 붙어 나오면 이탈로 보는 드문 문자 체계 — `높아집니다.ાજુ` 처럼 마침표 뒤에 붙으면 낱말 분리에서
 * 따로 떨어져 "한 단어 안 혼합"으로 안 잡힌다. 라틴·한자·가나·키릴은 뺀다(`GPT-6의`·`東京(도쿄)` 처럼 붙는 게 정상).
 */
const GLUED_SUSPECT = new Set<LetterScript>([
    'Arabic', 'Hebrew', 'Thai', 'Devanagari', 'Armenian', 'Georgian',
    'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala',
    'Myanmar', 'Khmer', 'Lao', 'Tibetan', 'Ethiopic',
]);

const SCRIPT_RE = LETTER_SCRIPTS.map(s => [s, new RegExp(`\\p{Script=${s}}`, 'u')] as const);

/** 한 단어 안에 함께 있어도 정상인 조합 — 한영 조사 결합, 일본어 표기, 중·일어 속 라틴 */
const ALLOWED_PAIRS = new Set([
    'Hangul|Latin',
    'Han|Hiragana', 'Han|Katakana', 'Hiragana|Katakana',
    'Han|Latin', 'Hiragana|Latin', 'Katakana|Latin',
]);
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** 검사에서 빼는 구간 — 카드 JSON·코드·URL·수식은 원문이 외국어이거나 식별자라 판정 대상이 아니다 */
const PROTECTED = [
    /```[\s\S]*?```/g,
    /`[^`\n]*`/g,
    /https?:\/\/[^\s)\]>]+/g,
    /\$\$[\s\S]*?\$\$/g,
    /\$[^$\n]+\$/g,
];
const WORD_SPLIT = /[\s.,!?;:()[\]{}<>"'“”‘’«»「」『』《》〈〉·…\-—–/\\|*_~#=+]+/u;

export const stripProtected = (text: string): string =>
    PROTECTED.reduce((t, re) => t.replace(re, ' '), text);

const scriptsOf = (word: string): LetterScript[] =>
    SCRIPT_RE.filter(([, re]) => re.test(word)).map(([s]) => s);

/**
 * 괄호 없는 한자 병기 — 한글 뒤에 같은 글자 수의 한자(`사士`·`연금술鍊金術`). GPT-5.6 luna 가 에도 시대 신분을
 * 이렇게 썼다(실측 12-10). 한글 사이에 한자가 끼는 이탈(`십数만`)과 모양이 달라 이것만 허용한다.
 */
const HANJA_GLOSS = /^(\p{Script=Hangul}+)(\p{Script=Han}+)$/u;
const isHanjaGloss = (word: string): boolean => {
    const m = HANJA_GLOSS.exec(word);
    return !!m && [...m[1]].length === [...m[2]].length;
};

/** 단어 하나가 혼합인가 — 글자 문자 체계 쌍 중 허용 목록 밖이 하나라도 있으면 */
export const isMixedWord = (word: string): LetterScript[] | null => {
    const s = scriptsOf(word);
    if (s.length < 2) return null;
    if (isHanjaGloss(word)) return null;
    for (let i = 0; i < s.length; i++) {
        for (let j = i + 1; j < s.length; j++) {
            if (!ALLOWED_PAIRS.has(pairKey(s[i], s[j]))) return s;
        }
    }
    return null;
};

type MixedScriptResult = { n: number; scripts: LetterScript[]; words: string[] };

/**
 * 혼합 단어 수·관련 문자 체계. `words` 는 하니스·감사 스크립트용이다 —
 * 운영 로그에는 싣지 않는다(본문 조각이 로그로 새지 않게, turn-log 는 n·scripts 만 쓴다).
 */
export const findMixedScriptWords = (text: string): MixedScriptResult => {
    const words: string[] = [];
    const scripts = new Set<LetterScript>();
    if (!text) return { n: 0, scripts: [], words };
    for (const token of stripProtected(text).split(/\s+/)) {
        if (!token) continue;
        let found = false;
        for (const w of token.split(WORD_SPLIT)) {
            if (!w) continue;
            const mixed = isMixedWord(w);
            if (!mixed) continue;
            found = true;
            words.push(w);
            for (const s of mixed) scripts.add(s);
        }
        if (found) continue;
        // 낱말로는 깨끗해도 공백 없는 토막에 드문 문자가 다른 글자와 붙어 있으면 한 건
        const glued = scriptsOf(token);
        if (glued.length >= 2 && glued.some(sc => GLUED_SUSPECT.has(sc))) {
            words.push(token);
            for (const s of glued) scripts.add(s);
        }
    }
    return { n: words.length, scripts: LETTER_SCRIPTS.filter(s => scripts.has(s)), words };
};
