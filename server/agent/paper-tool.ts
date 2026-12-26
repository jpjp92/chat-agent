import { decodeHtmlEntities } from '../../lib/html-entities';
import { scriptTagsToUnicode } from '../../lib/sci-text';
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { buildCardToolOutput } from "./card-tool-output";
import { PAPER_TITLES_DESCRIPTION, RECENT_MONTHS_DESCRIPTION, promoteTopicMatches, titleMatches, titleTypedIn, wantedTitles } from "./paper-title";

/**
 * PubMed E-utilities 논문 조회 → `json:paper` 카드.
 *
 * PubMed 는 검색어 필터·페이지·인용 링크(URL·DOI)를 모두 준다. 국립의과학지식센터(NCMIK) OpenAPI 는
 * 검색어가 배선돼 있지 않고 URL·DOI 가 없어 쓰지 않는다(DEV_260830 §2).
 * CrossRef 는 검색 품질이 떨어져 DOI 보강용으로만 쓴다.
 */

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const NCBI_KEY = process.env.NCBI_KEY || '';
const CONTACT = process.env.PAPER_API_CONTACT || '';

/** 무키 3 req/s, 키 10 req/s. 초과하면 429 가 떨어진다. */
const MIN_GAP_MS = NCBI_KEY ? 110 : 350;
const CALL_TIMEOUT_MS = 12_000;
const MAX_RESULTS = 8;

let lastCallAt = 0;

/**
 * E-utilities 호출 — 간격 제한 + 429 재시도.
 * per-call 타임아웃은 이 도구 전용 값이다. 다른 도구와 일률로 묶지 않는다
 * (25s 일률 적용이 YouTube 분석을 끊었던 전례가 있다).
 */
async function eutils(path: string, params: Record<string, string | number>): Promise<string> {
    const query = new URLSearchParams(
        Object.entries({ db: 'pubmed', tool: 'chat-agent', api_key: NCBI_KEY, email: CONTACT, ...params })
            .filter(([, v]) => v !== '' && v !== undefined && v !== null)
            .map(([k, v]) => [k, String(v)]),
    );

    for (let attempt = 0; attempt < 3; attempt++) {
        const wait = Math.max(0, lastCallAt + MIN_GAP_MS - Date.now());
        if (wait) await new Promise(r => setTimeout(r, wait));
        lastCallAt = Date.now();

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
        try {
            const res = await fetch(`${EUTILS}/${path}?${query}`, { signal: controller.signal });
            if (res.status === 429) continue;              // 간격을 벌려 재시도
            if (!res.ok) throw new Error(`PubMed ${path} HTTP ${res.status}`);
            return await res.text();
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error('PubMed 요청이 레이트리밋(429)에 반복해서 막혔다');
}

type EvidenceLevel = 'meta-analysis' | 'rct' | 'review';

/**
 * `pubtype` 은 NLM 큐레이터가 **나중에** 붙인다 — 최근 논문과 일부 저널 레코드에는 없어서
 * 제목에 "a meta-analysis" 라고 적힌 논문이 `['Journal Article']` 로만 오는 일이 흔하다(미분류 ~35%).
 * 제목으로 보조 판정해도 거의 못 건진다. 추측으로 등급을 붙이는 대신 `null` 로 두고, 렌더러는
 * 배지를 그리지 않는다 — 미분류는 "등급이 낮다"가 아니라 "아직 분류가 안 됐다"이다.
 */
export const toEvidence = (pubtypes: string[]): EvidenceLevel | null => {
    if (pubtypes.includes('Meta-Analysis') || pubtypes.includes('Systematic Review')) return 'meta-analysis';
    if (pubtypes.includes('Randomized Controlled Trial')) return 'rct';
    if (pubtypes.includes('Review')) return 'review';
    return null;
};

/**
 * 철회된 논문인가. `pubtype` 에 이미 들어 있는 사실이라 추가 호출이 필요 없다.
 *
 * 실제로 철회된 메타분석(PMID 40323973)이 `종합분석` 배지를 달고 근거 카드에 떴다 —
 * 등급 배지가 신뢰 신호로 읽히는 자리에서 가장 나쁜 실패다. 미분류 배지를 안 그리기로 한 것과
 * 같은 원칙의 반대편이다: **모르는 건 그리지 않고, 아는 나쁜 사실은 반드시 그린다.**
 *
 * `Retracted Publication` 은 "이 논문이 철회됐다", `Retraction of Publication` 은
 * "이 글은 남의 철회 공고다" 로 뜻이 정반대다. 후자를 철회로 잡으면 정상 문헌을 깎게 된다.
 * `Expression of Concern` 은 철회가 아니라 편집자 우려 표명이므로 여기서 제외한다 —
 * 둘을 한 배지로 묶으면 아직 철회되지 않은 논문을 철회됐다고 말하는 셈이다.
 */
export const isRetracted = (pubtypes: string[]): boolean =>
    pubtypes.includes('Retracted Publication');

/**
 * 남의 논문을 고치는 정정문 기록. 원래 논문과 **제목이 똑같은 경우가 많아**(PMID 39864438 ↔ 39753110) 제목 검색이
 * 정정문을 요청한 논문으로 골랐다. 정정문에는 초록도 결과도 없으므로 근거 목록 어느 칸에도 넣지 않는다.
 */
export const isErratumNotice = (pubtypes: string[]): boolean => pubtypes.includes('Published Erratum');

/** 제목으로 고르기 — 정정문은 그것밖에 없을 때만 */
export const pickByTitle = <T extends { pmid: string; title: string; summaryKind?: SummaryKind }>(title: string, records: T[], notices: ReadonlySet<string>): T | undefined => {
    const hits = records.filter(p => titleMatches(title, p.title));
    // 편집자에게 보낸 글·답글도 제목이 같을 때가 있다 — 초록이 있는 쪽이 본 논문이다
    return hits.find(p => !notices.has(p.pmid) && p.summaryKind !== 'none') ?? hits.find(p => !notices.has(p.pmid)) ?? hits[0];
};

type Paper = {
    pmid: string;
    title: string;
    journal: string;
    year: string;
    authors: string[];
    evidence: EvidenceLevel | null;
    /** PubMed 가 철회로 표시한 논문 */
    retracted: boolean;
    /** 저널이 낸 정정문 주소 — 정정문이 있을 때만 */
    correctionNotice?: string;
    /** 프리프린트(PubMed `Preprint`) */
    preprint?: true;
    /** 이 프리프린트가 저널에 실린 판 */
    publishedAs?: string;
    /** 이 논문의 프리프린트 — 둘은 한 연구다 */
    preprintUrl?: string;
    /** 초록 전체 — 사용자가 제목으로 가리킨 논문에만(모델이 읽는 값, 카드는 `summary` 를 그린다) */
    abstract?: string;
    doi: string | null;
    url: string;
    summary: string;
    /** 요약의 출처. 초록이 PubMed 에 없으면 `'none'`. */
    summaryKind: SummaryKind;
};

// 16진 참조(`&#x3b2;` → β)까지 — 10진만 풀다 PubMed 초록에 `TGF-&#x3b2;` 가 그대로 나갔다(12-23)
const decodeEntities = decodeHtmlEntities;

const stripTags = (s: string) => decodeEntities(scriptTagsToUnicode(s.replace(/&#x2212;|&#8722;/gi, '−')).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/**
 * efetch XML 에서 PMID 별 결론 문장을 뽑는다.
 *
 * 이해상충(`<CoiStatement>`)은 **일부러 뽑지 않는다.** 태그 존재만으로는 판정이 안 되고
 * (대부분이 "이해상충 없음" 선언이다), 본문을 규칙으로 분류해보니 실제 CoiStatement 41건에서
 * 양방향 오분류가 20% 넘게 났다 — "has received research grant support" 를 없음으로,
 * "in the absence of any commercial relationships" 를 있음으로 잡는 식이다.
 * 저자의 재정적 편향을 표시하는 플래그가 5건 중 1건 틀리면 정직한 연구자를 깎거나
 * 후원 연구에 잘못된 안심을 준다. 필요하면 모델이 본문을 읽고 산문으로 언급하는 게 맞다.
 * 초록 형태가 두 가지다 — `<AbstractText Label="CONCLUSIONS">` 로 나뉜 것과 라벨 없는 통짜.
 * 전자는 결론 라벨만, 후자는 마지막 문장 몇 개를 쓴다.
 */
type SummaryKind = 'conclusion' | 'excerpt' | 'none';

/**
 * 결론이 아닌 꼬리 문장 — 후속연구 권고, 등록번호, 자금 출처.
 * 통짜 초록에서 "마지막 두 문장"을 집으면 이것들이 그대로 딸려온다.
 */
const TAIL_BOILERPLATE = [
    /^(thus,?\s+|therefore,?\s+|however,?\s+)?(further|future|additional|more|larger|well[- ]designed)\s/i,
    /(trial|study|review)\s+(is|was)\s+registered|^registration[:\s]|prospero\s+(registration|crd)|clinicaltrials\.gov|^funding[:\s]|^protocol\s+registration/i,
    /^(copyright|©|\(c\))\s|all rights reserved|published by elsevier|this article is protected by copyright/i,
];

const isBoilerplate = (sentence: string) => TAIL_BOILERPLATE.some(re => re.test(sentence.trim()));

/** "In conclusion" 류 신호. 통짜 초록에서 결론이 어디서 시작하는지 알려주는 유일한 단서다. */
const CONCLUSION_CUE =
    /^(in conclusion|in summary|to summari[sz]e|we conclude|we therefore conclude|taken together|collectively|overall,|(our|these|the present)\s+(findings|results|data|study)\s+(suggest|indicate|show|demonstrate|support))/i;

const splitSentences = (text: string) => text.split(/(?<=\.)\s+/).map(t => t.trim()).filter(Boolean);

/**
 * efetch XML 에서 PMID 별 요약을 뽑는다.
 *
 * 이해상충(`<CoiStatement>`)은 **일부러 뽑지 않는다.** 태그 존재만으로는 판정이 안 되고(대부분이
 * "없음" 선언), 본문을 규칙으로 분류하면 양방향 오분류가 20% 넘게 난다. 재정적 편향 플래그가
 * 5건 중 1건 틀리면 정직한 연구자를 깎거나 후원 연구에 잘못된 안심을 준다.
 * 필요하면 모델이 본문을 읽고 산문으로 언급하는 게 맞다.
 *
 * **`kind` 를 함께 돌려주는 게 이 함수의 핵심이다.** 초록 형태는 두 가지인데
 * (`<AbstractText Label="CONCLUSIONS">` 로 나뉜 것과 라벨 없는 통짜) 앞의 것만 진짜 결론이고,
 * 뒤의 것은 어디가 결론인지 알 수 없어 꼬리를 집는 추측이다(곁가지 문장이 결론처럼 박힐 수 있다).
 * 그래서 `'excerpt'` 로 표시해 카드가 "결론"이라고 **말하지 않게** 한다.
 */
export function parseAbstracts(xml: string): Map<string, { text: string; kind: SummaryKind }> {
    const out = new Map<string, { text: string; kind: SummaryKind }>();
    for (const block of xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []) {
        const pmid = block.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
        if (!pmid) continue;

        const labeled = [...block.matchAll(/<AbstractText\s+Label="([^"]*)"[^>]*>([\s\S]*?)<\/AbstractText>/g)];
        let text = '';
        // 초록이 아예 없는 논문(~8%)은 `summary: ""` 만 보내면 모델이 그걸 "이 논문은 결론을 제시하지
        // 않았다" 라는 연구 내용으로 옮겨 적는다. 데이터 부재를 `'none'` 이라고 이름 붙여 그 혼동을 끊는다.
        let kind: SummaryKind = 'none';

        if (labeled.length) {
            const hit = labeled.find(m => /CONCLUSION|INTERPRETATION/i.test(m[1]));
            if (hit) {
                text = stripTags(hit[2]);
                kind = 'conclusion';
            } else {
                // 결론 라벨이 없는 구조화 초록 — 마지막 섹션은 결론이 아닐 수 있다.
                text = trimTail(stripTags(labeled[labeled.length - 1][2]));
                kind = 'excerpt';
            }
        } else {
            const plain = block.match(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/)?.[1];
            const full = plain ? stripTags(plain) : '';
            if (full) {
                text = pickExcerpt(full);
                kind = 'excerpt';
            }
        }

        out.set(pmid, { text: text.slice(0, 400), kind: text ? kind : 'none' });
    }
    return out;
}

/**
 * efetch XML 에서 정정문이 있는 논문 → 정정문 주소. 이미 받는 응답이라 추가 호출이 없다.
 * `ErratumIn` 이 "이 논문의 정정문은 저기" 이고, `ErratumFor` 는 자기가 정정문이라는 뜻이라 보지 않는다.
 * 정정문에 PMID 가 없거나(표본 100편 중 14편) 여럿이면 정정 내역이 다 나오는 논문 자신의 페이지로 보낸다.
 */
export function parseCorrections(xml: string): Map<string, string> {
    const out = new Map<string, string>();
    for (const block of xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []) {
        const pmid = block.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
        const errata = [...block.matchAll(/<CommentsCorrections\s+RefType="ErratumIn"[^>]*>([\s\S]*?)<\/CommentsCorrections>/g)];
        if (!pmid || !errata.length) continue;
        const notice = errata.length === 1 ? errata[0][1].match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1] : undefined;
        out.set(pmid, `https://pubmed.ncbi.nlm.nih.gov/${notice ?? pmid}/`);
    }
    return out;
}

const PREPRINT_SERVER = /\b(bioRxiv|medRxiv|arXiv|Res(earch)? Sq(uare)?|SSRN|ChemRxiv|Preprints?)\b/i;

/**
 * 같은 연구의 두 판(프리프린트 ↔ 저널 게재본) — 근거가 둘인 것처럼 읽히지 않게 잇는다.
 * `UpdateIn`·`UpdateOf` 는 코크란 리뷰의 개정판에도 쓰여, 한쪽이 프리프린트일 때만 본다.
 */
export function parseVersions(xml: string): Map<string, { publishedAs?: string; preprintUrl?: string }> {
    const out = new Map<string, { publishedAs?: string; preprintUrl?: string }>();
    for (const block of xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []) {
        const pmid = block.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
        if (!pmid) continue;
        const link = (type: string) => {
            for (const m of block.matchAll(/<CommentsCorrections\s+RefType="(\w+)"[^>]*>([\s\S]*?)<\/CommentsCorrections>/g)) {
                const id = m[1] === type ? m[2].match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1] : undefined;
                if (id) return { url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`, source: m[2].match(/<RefSource>([\s\S]*?)<\/RefSource>/)?.[1] ?? '' };
            }
            return null;
        };
        if (/<PublicationType[^>]*>Preprint<\/PublicationType>/.test(block)) {
            const next = link('UpdateIn');
            if (next) out.set(pmid, { publishedAs: next.url });
        } else {
            const prev = link('UpdateOf');
            if (prev && PREPRINT_SERVER.test(prev.source)) out.set(pmid, { preprintUrl: prev.url });
        }
    }
    return out;
}

const ABSTRACT_MAX = 3000;
/** 초록 전체(구역 이름 포함) — 가리킨 논문을 정리해 달라는 질문에 꼬리 두 문장만으로는 답이 빈다 */
export function parseFullAbstracts(xml: string): Map<string, string> {
    const out = new Map<string, string>();
    for (const block of xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []) {
        const pmid = block.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1];
        const abstract = block.match(/<Abstract>([\s\S]*?)<\/Abstract>/)?.[1] ?? '';
        const text = [...abstract.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)]
            .map(m => { const label = m[1].match(/Label="([^"]*)"/)?.[1]; return `${label ? `${label}: ` : ''}${stripTags(m[2])}`; }).join('\n').trim();
        if (pmid && text) out.set(pmid, text.length > ABSTRACT_MAX ? `${text.slice(0, ABSTRACT_MAX)}…` : text);
    }
    return out;
}

/** 꼬리의 보일러플레이트 문장을 걷어낸다. 전부 보일러플레이트면 원본을 그대로 둔다. */
function trimTail(text: string): string {
    const sentences = splitSentences(text);
    while (sentences.length > 1 && isBoilerplate(sentences[sentences.length - 1])) sentences.pop();
    return sentences.length ? sentences.join(' ') : text;
}

/** 통짜 초록에서 결론으로 보이는 대목. 신호가 있으면 거기서부터, 없으면 마지막 두 문장. */
function pickExcerpt(text: string): string {
    const sentences = splitSentences(text);
    while (sentences.length > 1 && isBoilerplate(sentences[sentences.length - 1])) sentences.pop();

    for (let i = sentences.length - 1; i >= 0; i--) {
        if (CONCLUSION_CUE.test(sentences[i])) return sentences.slice(i).join(' ');
    }
    return sentences.slice(-2).join(' ');
}

/**
 * 검색어를 넓혀 다시 시도할 때 쓸 축약형 — 앞쪽 핵심어 4개만 남긴다.
 *
 * **PubMed 는 용어를 AND 로 묶는다.** 검색어가 길면 후보가 급격히 붕괴한다
 * (`probiotics atopic dermatitis children` 398건 → 긴 형태 1건). 한 단어만 더 붙어 0건이 되면
 * 수백 건이 있는데도 "논문을 찾지 못했습니다" 가 나간다. 조용히 틀리는 쪽이라 도구에서 막는다
 * (프롬프트로도 짧게 쓰라고 하지만 모델마다 검색어 길이가 다르다).
 */
/**
 * 주제 이탈 논문 걸러내기 — 질의의 **주제어**가 제목·초록에 없는 논문을 근거에서 뺀다.
 *
 * 용어 커버리지로는 못 가른다 — "common cold prevention" 처럼 결과 전건이 공유하는 용어가 커버리지를 뒤집는다.
 * 가르는 건 코퍼스에 **가장 적게 실린 용어** 하나다(probiotics 66,551 vs prevention 3,684,125).
 * 결과 내 빈도로 고르면 `elderly`·`outcomes` 같은 범용어를 고르므로 esearch count 를 부른다
 * (용어당 ~110ms, 캐시됨). 측정 근거: `tests/manual/probe-paper-relevance.mts` → DEV_260901
 */

/** 관련도 판정에서 버리는 말. 이게 남으면 주제어 자리를 맥락어가 차지한다. */
const RELEVANCE_STOPWORDS = new Set([
    'a', 'an', 'the', 'of', 'for', 'in', 'on', 'at', 'to', 'by', 'with', 'from', 'is', 'are',
    'and', 'or', 'as', 'that', 'this', 'its', 'using', 'via', 'based', 'about', 'between',
]);

export const relevanceTerms = (query: string): string[] =>
    (query ?? '').toLowerCase().split(/[^a-z0-9-]+/)
        .filter(w => w.length > 2 && !RELEVANCE_STOPWORDS.has(w));

/**
 * 어미만 깎는다. 형태소 분석이 아니라 `probiotic`↔`probiotics`, `prevention`↔`preventing` 을
 * 잇기 위한 근사다.
 *
 * **너무 깎으면 아무 데나 붙는다.** `lesion`→`les` 는 "unless"·"lesser" 에 걸리고
 * `series`→`ser` 는 "serum"·"observer" 에 걸린다 — 주제어가 사실상 무력화된다. 그래서 깎은
 * 결과가 4자 미만이면 원형을 쓴다(그런 짧은 어간은 판별력이 없다).
 */
const stemTerm = (w: string) => {
    const cut = w.replace(/(ings?|ion|ies|es|s)$/, '');
    return cut.length >= 4 ? cut : w;
};
const mentions = (haystack: string, term: string) => haystack.normalize('NFKC').includes(stemTerm(term));

/**
 * 코퍼스 수록량이 가장 적은 용어 = 주제어.
 * 0건은 후보에서 뺀다(오타·비표준어). 판별할 용어가 2개 미만이면 주제어가 없다 —
 * 하나뿐인 용어로 거르면 그건 관련도가 아니라 그냥 그 단어의 유무다.
 */
export const pickHeadTerm = (counts: Map<string, number>): string | null => {
    const known = [...counts.entries()].filter(([, n]) => n > 0);
    if (known.length < 2) return null;
    return known.sort((a, b) => a[1] - b[1])[0][0];
};

/**
 * 주제어 유무로 가른다. **fail-open** 이 두 군데 있다:
 *   - 주제어가 없으면(판별 불가) 아무것도 거르지 않는다
 *   - 주제어가 결과의 **절반 미만**에만 있으면 거르지 않는다 — 그건 개별 논문이 어긋난 게 아니라
 *     질의 자체가 코퍼스와 어긋난 것이다. 여기서 걸러 버리면 카드가 통째로 빈다.
 */
/**
 * 인용 가능한 논문과 그렇지 않은 것을 가른다.
 *
 * 철회 논문·초록 없는 논문은 도구가 배열에서 빼낸다 — 프롬프트로 "인용하지 말라" 고 하면 지켜지지 않고
 * (철회 메타분석을 근거로 인용), 초록 공백은 연구 내용으로 옮겨 적힌다. 인용 마커 [n] 이 `papers` 순번이라
 * 빠지면 가리킬 수가 없다.
 *
 * 두 칸을 합치지 않는다. 철회는 "믿지 마라", 초록 없음은 "우리가 요약을 못 한다" 로 뜻이
 * 다르다. 한 상자에 담으면 멀쩡한 논문에 철회의 색이 묻는다.
 */
export function partitionPapers<T extends { retracted: boolean; summaryKind: SummaryKind }>(
    papers: T[],
): { citable: T[]; retracted: T[]; noAbstract: T[] } {
    return {
        citable: papers.filter(p => !p.retracted && p.summaryKind !== 'none'),
        retracted: papers.filter(p => p.retracted),
        noAbstract: papers.filter(p => !p.retracted && p.summaryKind === 'none'),
    };
}

export function splitOffTopic<T extends { title: string; summary: string }>(
    papers: T[], headTerm: string | null,
): { kept: T[]; offTopic: T[]; applied: boolean } {
    if (!headTerm || !papers.length) return { kept: papers, offTopic: [], applied: false };
    const onTopic = (p: T) => mentions(`${p.title} ${p.summary}`.toLowerCase(), headTerm);
    const hits = papers.filter(onTopic);
    if (hits.length * 2 < papers.length) return { kept: papers, offTopic: [], applied: false };
    return { kept: hits, offTopic: papers.filter(p => !onTopic(p)), applied: true };
}

/**
 * 곁칸(철회·초록없음)에서 주제 무관한 것을 뺀다 — 인용은 안 되지만 질문과 무관한 경고는 잡음이다.
 *
 * **초록이 없는 논문은 판단하지 않는다.** 제목만 남아 주제어가 없어도 관련 논문일 수 있다
 * (예: `Prevention and treatment of the common cold: …`). 근거가 없으면 판단하지 않는 편이 낫다.
 *
 * `splitOffTopic` 을 그대로 쓰지 않는다. 곁칸은 보통 1~2건이라 "절반 미만이면 fail-open"
 * 규칙이 항상 발동해 아무것도 안 걸러진다. 주제어의 타당성은 본 목록에서 이미 검증됐으므로
 * (`applied === true` 일 때만 호출한다) 여기서는 건별로 본다.
 */
export function filterOffTopicAside<T extends { title: string; summary: string; summaryKind: SummaryKind }>(
    papers: T[], headTerm: string | null,
): T[] {
    if (!headTerm) return papers;
    return papers.filter(p => p.summaryKind === 'none'
        || mentions(`${p.title} ${p.summary}`.toLowerCase(), headTerm));
}

/** 최신 동향 카드 뒤에 덧붙이는 임상시험의 최대 편수 — 관련도순 상위는 리뷰로 채워져 답이 말하는 시험이 카드에 없었다(PLAN_WEB_EVIDENCE_261225 §10) */
const MAX_TRIALS = 2;

/** 낱말 앞에서 시작할 때만 — `car` 가 "scar" 에, `rna` 가 "eterna" 에 걸리지 않게 */
const titleHas = (title: string, term: string): boolean =>
    new RegExp(`(?<![a-z0-9])${stemTerm(term).replace(/[^a-z0-9]/g, '\\$&')}`).test(title.normalize('NFKC').toLowerCase());

/**
 * 제목에 주제어가 있는 임상시험만, 제목에 검색어가 많이 든 순으로. 임상과 먼 주제는 PubMed 가 전혀 다른 시험을
 * 돌려주므로(단백질 구조 예측 → 항암제 시험) 제목 조건이 없으면 안 된다. 주제어를 못 정하면 고르지 않는다.
 */
export function pickTrials<T extends { title: string }>(trials: T[], terms: string[], headTerm: string | null): T[] {
    const head = headTerm ?? (terms.length === 1 ? terms[0] : null);
    if (!head) return [];
    return trials.filter(p => titleHas(p.title, head))
        .map(p => ({ p, hits: terms.filter(t => titleHas(p.title, t)).length }))
        .sort((a, b) => b.hits - a.hits).slice(0, MAX_TRIALS).map(x => x.p);
}

export const broadenQuery = (query: string): string =>
    query.trim().split(/\s+/).slice(0, 4).join(' ');

/**
 * 용어별 PubMed 수록량. **모듈 수준 캐시** — `prevention`·`trial`·`randomized` 같은 맥락어는
 * 질의마다 되풀이되므로 두 번째부터 공짜다. 실패하면 0 을 돌려 후보에서 빠지게 한다:
 * 관련도 필터 때문에 논문 검색 자체가 죽으면 안 된다.
 */
const termTotals = new Map<string, number>();
async function pubmedTermTotal(term: string): Promise<number> {
    const cached = termTotals.get(term);
    if (cached !== undefined) return cached;
    try {
        const json = JSON.parse(await eutils('esearch.fcgi', { term, rettype: 'count', retmode: 'json' }));
        const n = Number(json?.esearchresult?.count ?? 0);
        termTotals.set(term, n);
        return n;
    } catch {
        termTotals.set(term, 0);
        return 0;
    }
}

/** 최근 N개월 결과가 이보다 적으면 기간을 풀어 채운다 */
const MIN_RECENT_PAPERS = 3;

async function searchPapers(query: string, limit: number, recentMonths?: number): Promise<{
    total: number; papers: Paper[]; retracted: Paper[]; noAbstract: Paper[]; trialCount: number;
}> {
    /**
     * 요청한 수보다 조금 더 받아온다 — 철회·초록없음 논문이 번호 목록에서 빠지므로
     * 정확히 limit 만 받으면 근거 목록이 얇아진다.
     */
    const retmax = Math.min(limit + 3, MAX_RESULTS);
    const run = async (term: string) => JSON.parse(await eutils('esearch.fcgi', {
        term, retmax, retmode: 'json', sort: 'relevance',
        ...(recentMonths ? { datetype: 'pdat', reldate: String(Math.round(recentMonths * 30.4)) } : {}),
    }));

    // 임상시험은 덤이다 — 실패해도 카드는 그대로 나간다. 본 검색을 기다리지 않고 시작해 늘어나는 시간을 줄인다
    const trialSearch: Promise<string[]> = recentMonths
        ? run(`(${query}) AND clinical trial[pt]`).then(j => j?.esearchresult?.idlist ?? [], () => []) : Promise.resolve([]);
    let searchJson = await run(query);
    let ids: string[] = searchJson?.esearchresult?.idlist ?? [];
    let total = Number(searchJson?.esearchresult?.count ?? 0);

    // 0건이면 한 번만 넓혀서 재시도한다. 넓힌 검색어가 원본과 같으면(이미 짧으면) 그대로 0건이다.
    if (!ids.length) {
        const broader = broadenQuery(query);
        if (broader && broader !== query.trim()) {
            // 검색어는 사용자 질문에서 나온다 — 운영 로그엔 길이만(PLAN_TURN_LOG_261105 §3)
            console.log(process.env.NODE_ENV === 'production'
                ? `[paperTool] 0건 → 검색어를 넓혀 재시도 (${query.length}자 → ${broader.length}자)`
                : `[paperTool] 0건 → 검색어를 넓혀 재시도: "${query}" → "${broader}"`);
            searchJson = await run(broader);
            ids = searchJson?.esearchresult?.idlist ?? [];
            total = Number(searchJson?.esearchresult?.count ?? 0);
        }
    }
    if (!ids.length) return { total, papers: [], retracted: [], noAbstract: [], trialCount: 0 };
    const trialIds = await trialSearch;
    const { papers: records, notices } = await fetchPapers([...new Set([...ids, ...trialIds])]);
    const valid = records.filter(p => !notices.has(p.pmid));
    const { head, ...topic } = await narrowToTopic(valid.filter(p => ids.includes(p.pmid)), query, limit);
    const trials = pickTrials(partitionPapers(valid.filter(p => trialIds.includes(p.pmid))).citable, relevanceTerms(query), head);
    // 관련도순 논문을 밀어내지 않고 뒤에 붙인다 — 제목이 맞아도 곁가지 시험일 수 있다(척수 재생 → 골밀도 시험)
    const shown = new Set(topic.papers.map(p => p.pmid));
    const added = trials.filter(p => !shown.has(p.pmid));
    return { total, ...topic, papers: [...topic.papers, ...added], trialCount: added.length };
}

/** PMID 목록 → 서지·초록. 주제 검색과 제목 검색이 같이 쓴다. */
async function fetchPapers(ids: string[]): Promise<{ papers: Paper[]; notices: Set<string> }> {
    const [summaryText, abstractXml] = await Promise.all([
        eutils('esummary.fcgi', { id: ids.join(','), retmode: 'json' }),
        eutils('efetch.fcgi', { id: ids.join(','), retmode: 'xml' }),
    ]);

    const result = JSON.parse(summaryText)?.result;
    if (!result) throw new Error('PubMed esummary 응답에 result 가 없다');
    const abstracts = parseAbstracts(abstractXml);
    const corrections = parseCorrections(abstractXml);
    const versions = parseVersions(abstractXml);
    const fullAbstracts = parseFullAbstracts(abstractXml);

    const notices = new Set(ids.filter(id => isErratumNotice(result[id]?.pubtype ?? [])));
    const papers = ids.flatMap((id): Paper[] => {
        const r = result[id];
        if (!r) return [];
        return [{
            pmid: id,
            // esummary 의 title 에는 <i>·<sup> 같은 태그가 그대로 들어온다
            title: stripTags(String(r.title ?? '')).replace(/\.$/, ''),
            journal: r.fulljournalname ?? r.source ?? '',
            year: String(r.pubdate ?? '').slice(0, 4),
            authors: (r.authors ?? []).map((a: { name: string }) => a.name).filter(Boolean),
            evidence: toEvidence(r.pubtype ?? []),
            retracted: isRetracted(r.pubtype ?? []),
            ...(corrections.has(id) ? { correctionNotice: corrections.get(id) } : {}),
            ...((r.pubtype ?? []).includes('Preprint') ? { preprint: true as const } : {}),
            ...versions.get(id),
            doi: r.articleids?.find((a: { idtype: string }) => a.idtype === 'doi')?.value ?? null,
            url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
            summary: abstracts.get(id)?.text ?? '',
            summaryKind: abstracts.get(id)?.kind ?? 'none',
            ...(fullAbstracts.has(id) ? { abstract: fullAbstracts.get(id) } : {}),
        }];
    });
    return { papers, notices };
}

async function narrowToTopic(papers: Paper[], query: string, limit: number) {
    /**
     * 인용할 수 없는 논문은 **번호 매기는 목록에서 빼낸다.** 두 종류다.
     *   1. 철회된 논문 — 프롬프트로 막으면 근거로 인용되는 경우가 남는다.
     *   2. 초록이 아예 없는 논문(~8%) — `summary: ""` 를 보내면 모델이 그 공백을 연구 내용으로 옮겨
     *      적는다("구체적인 결론을 제시하지 않았습니다"). 프롬프트로는 막히지 않는다.
     *
     * 인용 마커 [n] 은 `papers` 배열의 순번이므로, 여기서 빼면 **모델이 번호로 가리킬 수가 없다** —
     * 카드를 모델에게 다시 쓰게 하지 않고 코드가 붙이는 것과 같은 판단이다.
     * 화면에서 지우지는 않는다. 둘 다 사용자에게는 쓸모가 있다(철회 사실을 아는 것,
     * 초록 없는 논문의 원문을 여는 것) — 그래서 번호 없는 별도 칸으로 내려보낸다.
     *
     * 두 칸을 하나로 합치지 않는다. 철회는 "믿지 마라", 초록 없음은 "우리가 요약을 못 한다" 다.
     */
    /**
     * 주제 이탈 제거는 철회·초록없음을 걸러낸 **뒤**, limit 로 자르기 **전**에 한다.
     * 그래야 retmax(limit+3) 로 더 받아둔 여유분이 자동으로 자리를 메운다 — 카드는 그대로 5건이다.
     */
    const { citable, retracted, noAbstract } = partitionPapers(papers);
    const terms = relevanceTerms(query);
    let onTopic = citable;
    // 곁칸(철회)에도 같은 주제어를 쓰려면 본 목록에서 필터가 실제로 걸렸는지 알아야 한다
    let appliedHead: string | null = null;
    let head: string | null = null;
    if (terms.length >= 2 && citable.length) {
        const counts = new Map<string, number>();
        for (const t of terms) counts.set(t, await pubmedTermTotal(t));
        head = pickHeadTerm(counts);
        const split = splitOffTopic(citable, head);
        if (split.offTopic.length) {
            console.log(`[paperTool] 주제어 "${head}" 없는 논문 ${split.offTopic.length}건 제외: ` +
                split.offTopic.map(p => p.pmid).join(', '));
        }
        onTopic = split.kept;
        if (split.applied) appliedHead = head;
    }

    return {
        head,
        papers: onTopic.slice(0, limit),
        retracted: filterOffTopicAside(retracted, appliedHead),
        noAbstract,
    };
}

// 제목 검색에서 뺄 말 — PubMed 는 이런 말을 색인하지 않아 [ti] 로 붙이면 일치를 깎는다
const TITLE_STOPWORDS = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'for', 'with', 'and', 'or', 'to', 'by', 'from', 'at', 'as', 'is', 'are', 'be', 'via', 'its', 'into', 'than', 'vs']);

/**
 * 제목 검색어 — 단어마다 `[ti]` 를 붙여 AND 로 묶는다.
 * `<제목>[ti]` 처럼 통째로 붙이면 PubMed 는 태그를 **마지막 단어에만** 적용하고 나머지를 전체 필드로 넓혀
 * 수십 건이 최신순으로 나온다 — AlphaFold 원본(2021)이 상위 5건 밖으로 밀려 "못 찾음" 이 됐다(DEV_261219 §5).
 * 따옴표 구절은 구절 색인에 없으면 0건이라 쓰지 않는다.
 */
export const titleSearchTerm = (title: string): string =>
    title.normalize('NFKC').split(/[^\p{L}\p{N}]+/u)
        .filter(w => w && !TITLE_STOPWORDS.has(w.toLowerCase()))
        .map(w => `${w}[ti]`).join(' AND ');

/**
 * 사용자가 가리킨 논문을 제목으로 찾는다. 주제어 검색은 같은 분야 리뷰를 먼저 돌려줘서
 * 사진 속 원본 두 편이 카드에서 빠졌다(IMG-PAPER-MT-01, DEV_261208).
 */
async function findByTitles(titles: string[]): Promise<{ found: Paper[]; notFound: string[] }> {
    const candidates = new Map<string, string[]>();
    const idsFor = async (term: string, extra: Record<string, string> = {}): Promise<string[]> =>
        JSON.parse(await eutils('esearch.fcgi', { term, retmax: 5, retmode: 'json', ...extra }))?.esearchresult?.idlist ?? [];
    for (const t of titles) {
        // 제목 필드 검색이 먼저다 — 자유어 relevance 정렬은 같은 질의에도 호출마다 순위가 달라
        // 원본이 상위 5건에서 빠지는 일이 실측됐다(DEV_261208). 0건(모델이 제목을 조금 다르게 옮김)일 때만 자유어로.
        const clean = t.replace(/[[\]()"]/g, ' ').replace(/\s+/g, ' ').trim();
        const tiTerm = titleSearchTerm(clean);
        const byTitle = tiTerm ? await idsFor(tiTerm) : [];
        candidates.set(t, byTitle.length ? byTitle : await idsFor(clean, { sort: 'relevance' }));
    }
    const ids = [...new Set([...candidates.values()].flat())];
    const { papers: records, notices } = ids.length ? await fetchPapers(ids) : { papers: [] as Paper[], notices: new Set<string>() };
    const found: Paper[] = [], notFound: string[] = [];
    for (const t of titles) {
        const hit = pickByTitle(t, records.filter(p => candidates.get(t)!.includes(p.pmid)), notices);
        if (hit && !found.some(p => p.pmid === hit.pmid)) found.push(hit);
        else if (!hit) notFound.push(t);
    }
    return { found, notFound };
}

export const paperTool = tool(
    async ({ query, limit, titles, recent_months, question }: { query: string; limit?: number; titles?: string[]; recent_months?: number; question?: string }) => {
        const term = query?.trim() ?? '';
        const wanted = wantedTitles(titles);
        if (!term && !wanted.length) return buildCardToolOutput('paper', { query: '', source: 'pubmed', total: 0, papers: [], retracted: [], noAbstract: [] });

        try {
            // 순차로 — eutils 의 호출 간격(lastCallAt)은 동시 호출을 가정하지 않아 병렬이면 429 가 난다
            const named = wanted.length ? await findByTitles(wanted) : { found: [] as Paper[], notFound: [] as string[] };
            const topic = term ? await searchPapers(term, limit ?? 5, recent_months) : { total: 0, papers: [] as Paper[], retracted: [] as Paper[], noAbstract: [] as Paper[], trialCount: 0 };
            // 최근 논문이 적으면 기간을 풀어 뒤에 채운다 — 몇 편이 이전 논문인지 카드·모델에 알린다
            let olderCount = 0;
            if (recent_months && term && topic.papers.length < MIN_RECENT_PAPERS) {
                const have = new Set([...topic.papers, ...topic.retracted, ...topic.noAbstract].map(p => p.pmid));
                const older = (await searchPapers(term, limit ?? 5)).papers.filter(p => !have.has(p.pmid)).slice(0, (limit ?? 5) - topic.papers.length);
                topic.papers = [...topic.papers, ...older];
                olderCount = older.length;
            }
            // 제목 검색이 놓쳤어도 주제 검색에 같은 논문이 있으면 요청 논문으로 올린다
            const promoted = promoteTopicMatches(named.notFound, [...topic.papers, ...topic.retracted, ...topic.noAbstract]);
            const byTitle = [...named.found, ...promoted.found];
            const typed = question ? topic.papers.filter(p => titleTypedIn(question, p.title) && !byTitle.some(b => b.pmid === p.pmid)) : [];
            const requestedPapers = [...byTitle, ...typed];
            // 가리킨 논문이 카드 앞 번호를 받는다 — 주제 결과는 겹치지 않는 것만 뒤에 붙인다.
            const req = partitionPapers(requestedPapers.map(p => ({ ...p, requested: true })));
            const seen = new Set(requestedPapers.map(p => p.pmid));
            // 초록 전체는 가리킨 논문에만 — 나머지까지 실으면 카드와 모델 입력이 몇 배가 된다
            const rest = (xs: Paper[]) => xs.filter(p => !seen.has(p.pmid)).map(({ abstract: _full, ...p }) => p);
            const papers = [...req.citable, ...rest(topic.papers)].slice(0, Math.max((limit ?? 5) + topic.trialCount, req.citable.length));
            const retracted = [...req.retracted, ...rest(topic.retracted)];
            const noAbstract = [...req.noAbstract, ...rest(topic.noAbstract)];
            /**
             * 0건이어도 카드는 만든다 — 렌더러가 "찾지 못했습니다" 상태를 그린다.
             * 카드 없는 평문을 돌려주면 `pinCardToProse` 가 호출되지 않아(`toolMsg` 를 카드 문자열로 찾는다)
             * 모델이 지어낸 카드가 그대로 통과한다.
             */
            return buildCardToolOutput('paper', {
                query: term || wanted.join(' | '), source: 'pubmed', total: topic.total + named.found.length, papers, retracted, noAbstract,
                ...(wanted.length ? { notFound: promoted.notFound } : {}),
                ...(recent_months ? { recentMonths: recent_months, olderCount } : {}),
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('[paperTool]', message);
            return buildCardToolOutput('paper', { query: term, source: 'pubmed', total: 0, papers: [], retracted: [], noAbstract: [], error: message });
        }
    },
    {
        name: "search_papers",
        description:
            "PubMed 에서 의학·생명과학 논문을 검색해 제목·저널·연도·저자·DOI·인용 URL 과 초록 결론을 반환한다. " +
            "근거가 필요한 의학 질문에 사용한다. 인용 번호 [n] 은 `papers` 의 순번이며, 인용할 수 없는 논문은 " +
            "`papers` 에서 빠져 `retracted`(철회) · `noAbstract`(PubMed 에 초록 없음) 로 분리돼 나온다.",
        schema: z.object({
            query: z.string().describe("PubMed 검색어. 한국어 질문이라도 의학 용어는 영어로 변환해서 넣는다."),
            limit: z.number().optional().describe(`반환할 논문 수 (기본 5, 최대 ${MAX_RESULTS})`),
            titles: z.array(z.string()).optional().describe(PAPER_TITLES_DESCRIPTION),
            recent_months: z.number().optional().describe(RECENT_MONTHS_DESCRIPTION),
            question: z.string().optional().describe(RECENT_MONTHS_DESCRIPTION),
        }),
    },
);
