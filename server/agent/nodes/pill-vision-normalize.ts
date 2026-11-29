/**
 * 비전 판독 결과 정규화 — 면별 상태·혼동 글자 대안·사진 품질(PLAN_PILL_IDENTIFY_261128 P1-3·4).
 * 같은 비전 호출 한 번에 필드만 늘린 것이라 추가 지연이 없다. 기존 `imprint_front/back` 은 그대로 쓴다.
 */

type FaceStatus = 'readable' | 'logo' | 'no_imprint' | 'unreadable' | 'not_photographed';
const FACE_STATUSES: FaceStatus[] = ['readable', 'logo', 'no_imprint', 'unreadable', 'not_photographed'];
const QUALITIES = ['good', 'partial', 'poor'] as const;

const hasText = (v: unknown) => /[a-z0-9]/i.test(String(v ?? ''));

const faceStatus = (status: unknown, imprint: unknown): FaceStatus => {
    const s = FACE_STATUSES.includes(status as FaceStatus) ? (status as FaceStatus) : null;
    // 글자를 냈는데 "각인 없음"이라 하면 글자를 믿는다 — 버리면 검색 키를 잃는다
    if (hasText(imprint) && (s === null || s === 'no_imprint')) return 'readable';
    return s ?? (String(imprint ?? '').trim() ? 'readable' : 'no_imprint');
};

export function normalizePillVision(raw: any) {
    const front_status = faceStatus(raw?.front_status, raw?.imprint_front);
    const back_status = faceStatus(raw?.back_status, raw?.imprint_back);
    // 찍히지 않은 면은 검색 조건에서 뺀다 — 모델이 반대 면 글자를 복사하거나 추측한 값일 수 있다
    const imprint_front = front_status === 'not_photographed' ? null : (raw?.imprint_front ?? null);
    const imprint_back = back_status === 'not_photographed' ? null : (raw?.imprint_back ?? null);

    const read = new Set([imprint_front, imprint_back].flatMap(v => String(v ?? '').toUpperCase().split(/[\s/|,·]+/)));
    const imprint_alternatives = (Array.isArray(raw?.imprint_alternatives) ? raw.imprint_alternatives : [])
        .map((v: unknown) => String(v ?? '').trim())
        .filter((v: string) => hasText(v) && v.length <= 12 && !read.has(v.toUpperCase()))
        .slice(0, 3);

    const image_quality = QUALITIES.includes(raw?.image_quality) ? raw.image_quality : 'good';
    return { ...raw, imprint_front, imprint_back, front_status, back_status, imprint_alternatives, image_quality };
}

/**
 * 재촬영 요청 — 읽은 글자 각인이 하나도 없고, 사진이 나쁘거나 읽지 못한 면이 있을 때만.
 * 각인이 하나라도 읽히면 `partial`·`poor` 여도 검색한다(재촬영은 사용자 수고라 꼭 필요할 때만).
 * 무각인 약(`no_imprint`)은 다시 찍어도 같으니 색상·모양 검색으로 간다.
 */
export const pillNeedsRetake = (p: any): boolean => {
    if (!p || hasText(p.imprint_front) || hasText(p.imprint_back)) return false;
    return p.image_quality === 'poor' || p.front_status === 'unreadable' || p.back_status === 'unreadable';
};

/** 카드는 내되 확인 못 한 면을 밝힐 때 — 그 면 이름. 둘 다 확인했으면 null. */
export const pillUnverifiedFace = (p: any): string | null => {
    const unseen = (s: unknown) => s === 'not_photographed' || s === 'unreadable';
    if (unseen(p?.back_status)) return '뒷면';
    if (unseen(p?.front_status)) return '앞면';
    return null;
};

export const pillRetakeMessage =
    '사진에서 각인을 읽지 못했습니다. 밝은 곳에서 각인이 보이게 가까이 다시 찍어 주시거나, 각인·색상·모양을 직접 알려주세요.';
