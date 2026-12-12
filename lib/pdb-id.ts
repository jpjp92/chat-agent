// 생물 3D 블록의 pdbId 는 모델이 쓴 값이라 RCSB 주소에 넣기 전에 형식만 확인한다 — 호스트는 고정이지만
// URL 본문 등으로 유도된 이상한 경로가 요청되지 않게. 4자리(1BNA)와 wwPDB 확장 ID(pdb_00001bna), 대소문자 무관.
const CLASSIC = /^[0-9][A-Z0-9]{3}$/;
const EXTENDED = /^PDB_[0-9][A-Z0-9]{7}$/;

export function normalizePdbId(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const id = raw.trim().toUpperCase();
    if (CLASSIC.test(id)) return id;
    if (EXTENDED.test(id)) return id.toLowerCase();
    return null;
}
