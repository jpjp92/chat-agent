/**
 * MFDS 각인 면별 대조 — 검색은 코드를 합쳐 `overlaps`(OR)로 넓게 받고, `exact` 판정만 여기서 좁힌다.
 * 추가 쿼리 없이 받은 행만 거른다 — 지연을 늘리지 않는다.
 * - OR 결과 1건을 그대로 exact 로 보면 앞 `ABC`/뒤 `123` 사진에 `ABC` 만 가진 다른 약이 카드로 나갔다(PLAN_PILL_IDENTIFY_261128 G9).
 * - 토큰 하나로 맞다고 보면 "5 N" 이 1글자 코드 `N` 으로 칼브록정 exact 가 됐다(DEV_261129 §13).
 */

/**
 * 읽은 한 면이 행의 코드와 맞는가. 면 전체 코드(2글자 이상)가 있거나, 2글자 이상 토큰이 **전부** 있으면 맞다
 * (DB 는 "Kowa 203" 을 KOWA·203 으로 따로 둔다). 1글자 토큰이 남는 면은 전체 코드로만. 읽은 글자가 없는 면은 확인하지 않는다.
 */
export function faceMatchesCodes(markCodes: string[] | null | undefined, face: string | null | undefined, wholeCodes: (face: string) => string[]): boolean {
    if (!face || !/[a-z0-9]/i.test(face)) return true;
    const have = new Set((markCodes ?? []).map(c => c.toUpperCase()));
    if (wholeCodes(face).some(c => c.length >= 2 && have.has(c.toUpperCase()))) return true;
    const tokens = face.replace(/마크|분할선/g, ' ').split(/[\s/|,·]+/).map(t => t.replace(/[^a-z0-9]/gi, '').toUpperCase()).filter(Boolean);
    return tokens.length > 1 && tokens.every(t => t.length >= 2 && have.has(t));
}
