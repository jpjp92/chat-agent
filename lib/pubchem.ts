/**
 * PubChem 으로 구조식(SMILES)을 확인한다 — 화학 카드(`json:smiles`)의 "PubChem 검증" 배지가 이 결과를 따른다.
 *
 * `verified` 는 **이름으로 찾았을 때만** true 다. SMILES 를 그대로 PubChem 에 보내 되찾는 경로는 표기만 표준형으로
 * 바꿀 뿐 "사용자가 물은 물질이 맞다"는 확인이 아니다 — 올바른 SMILES 면 무엇이든 돌아온다. 페로브스카이트 질문에
 * 모델이 자리채움으로 낸 `[B]`(붕소)가 이 경로로 "PubChem 검증" 배지를 달았다(CHEM-CRYSTAL-01, DEV_261211).
 */
const PUBCHEM_NAME_URL = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name';
const PUBCHEM_SMILES_URL = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles';

type PubChemSmiles = { smiles: string; verified: boolean };

type FetchLike = (url: string, init?: RequestInit) => Promise<{ ok: boolean; status?: number; json(): Promise<any> }>;

const firstSmiles = (data: any): string | null => data?.PropertyTable?.Properties?.[0]?.SMILES ?? null;

/**
 * 괄호 안 영문명으로 찾는 경우 — 한국어 혼합명("아스피린 (Aspirin)", "폴리염화비닐(PVC)")이거나 띄어 쓴 별칭("Vitamin C (ascorbic acid)").
 * 괄호가 단어에 붙은 라틴 이름은 이름의 일부다 — "Poly(p-phenylene terephthalamide)" 에서 "p-phenylene terephthalamide" 를 꺼내
 * PubChem 이 다른 물질을 "검증"으로 그렸다(케블라, DEV_261211).
 */
export const pubchemQueryName = (name: string): string => {
    const m = name.match(/\(([A-Za-z][^)]+)\)/);
    if (!m || m.index === undefined) return name;
    const outside = name.replace(m[0], '');
    const spacedAlias = m.index > 0 && /\s/.test(name[m.index - 1]);
    return /[^\x00-\x7F]/.test(outside) || spacedAlias ? m[1].trim() : name;
};

const PUBCHEM_NAME_MAX = 300;

// 검증된 구조 캐시 — 카드는 PubChem 응답(0.6~1s)을 기다렸다 그리므로, 같은 이름은 다음부터(새로고침·대화 다시 열기 포함) 기다림 없이.
// 검증된 이름 → SMILES 만 localStorage 에 둔다(PubChem 구조는 바뀌지 않는다). 못 찾은 이름은 이번 세션 메모리에만 — 나중에 PubChem 에 생길 수 있다.
const CACHE_KEY = 'pubchem-verified-v1';
const CACHE_MAX = 300;
const verified = new Map<string, string>();
const missed = new Set<string>();
let cacheLoaded = false;
const cacheKey = (q: string) => q.trim().toLowerCase();
function loadCache() {
    if (cacheLoaded) return;
    cacheLoaded = true;
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
        const obj = raw ? JSON.parse(raw) : null;
        if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) if (typeof v === 'string') verified.set(k, v);
    } catch { /* 저장소 막힘·깨진 값 — 메모리만 쓴다 */ }
}
function saveVerified(q: string, smiles: string) {
    verified.delete(q);
    verified.set(q, smiles);
    while (verified.size > CACHE_MAX) verified.delete(verified.keys().next().value as string);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(verified))); } catch { /* 용량·사생활 모드 */ }
}
const queriesOf = (names: string | (string | undefined)[]) =>
    [...new Set((Array.isArray(names) ? names : [names]).filter((n): n is string => !!n?.trim()).map(n => pubchemQueryName(n.trim())))]
        .filter(q => q.length <= PUBCHEM_NAME_MAX);

/** 이미 검증된 구조가 캐시에 있으면 바로(동기) — 카드가 로딩 없이 그린다 */
export function cachedPubChemSmiles(names: string | (string | undefined)[]): string | null {
    loadCache();
    for (const q of queriesOf(names)) { const hit = verified.get(cacheKey(q)); if (hit) return hit; }
    return null;
}

/** 하니스용 — 캐시 비우기 */
export function resetPubChemCache() { verified.clear(); missed.clear(); cacheLoaded = false; }

/**
 * 이름 후보를 차례로 조회한다 — 블록의 영어 조회명(`name`)이 먼저, 그다음 표시명(`text`, 괄호 안 영문명 우선).
 * PubChem 에는 한국어 이름이 없어 표시명만으로는 한국어 답의 분자가 거의 다 실패했다(PLAN_PUBCHEM_ENGLISH_NAME_261211).
 */
export async function lookupPubChemSmiles(names: string | (string | undefined)[], fallbackSmiles?: string, fetchImpl: FetchLike = fetch): Promise<PubChemSmiles | null> {
    // 너무 긴 후보는 자르지 않고 건너뛴다 — 잘린 이름이 다른 물질과 맞으면 틀린 구조에 "검증"이 붙는다. IUPAC 이름은 100자를 쉽게 넘어 기준은 넉넉히
    const queries = queriesOf(names);
    loadCache();
    for (const q of queries) {
        const hit = verified.get(cacheKey(q));
        if (hit) return { smiles: hit, verified: true };
    }
    for (const q of queries) {
        if (missed.has(cacheKey(q))) continue;
        try {
            const res = await fetchImpl(
                `${PUBCHEM_NAME_URL}/${encodeURIComponent(q)}/property/SMILES,MolecularFormula/JSON`,
                { signal: AbortSignal.timeout(5000) },
            );
            if (res.ok) {
                const smiles = firstSmiles(await res.json());
                if (smiles) { saveVerified(cacheKey(q), smiles); return { smiles, verified: true }; }
            }
            // 404(이름 없음)만 기억한다 — 네트워크 오류·시간 초과는 다음에 다시 시도
            if (res.status === 404) missed.add(cacheKey(q));
        } catch { /* 이 이름 조회 실패 — 다음 후보로 */ }
    }

    // 이름으로 못 찾으면 모델 SMILES 를 표준 표기로만 바꾼다 — 검증이 아니다
    if (!fallbackSmiles) return null;
    try {
        const res = await fetchImpl(`${PUBCHEM_SMILES_URL}/property/SMILES,MolecularFormula/JSON`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `smiles=${encodeURIComponent(fallbackSmiles)}`,
            signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const smiles = firstSmiles(await res.json());
        return smiles ? { smiles, verified: false } : null;
    } catch {
        return null;
    }
}

/**
 * 화학 카드를 그릴 수 있는가 — SMILES 가 있거나, 큰 분자라 SMILES 없이 영어 이름(`name`)만 쓴 블록(카드가 PubChem 에서 구조를 받는다 —
 * 모델이 긴 SMILES 를 쓰다 생성 루프에 빠져서, PLAN_SMILES_LOOP_GUARD_261212). 둘 다 없으면 카드를 만들지 않는다 — 결정 질문에
 * GPT-6 luna 가 `smiles` 도 이름도 빈 블록을 낸 적이 있다(DEV_261211, 빈 카드에 "AI 생성" 배지만 남음).
 */
export const hasDrawableSmiles = (data: unknown): boolean => {
    const d = data as { smiles?: unknown; name?: unknown } | null;
    const v = d?.smiles, n = d?.name;
    return (typeof v === 'string' && v.trim().length > 0) || (typeof n === 'string' && n.trim().length > 0);
};
