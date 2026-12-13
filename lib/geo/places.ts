/** 지도에 찍을 장소 — 카드마다 모양이 달라 공통 형태로 맞춘다 */
export interface MapPlace {
    lat: number;
    lon: number;
    /** 핀 안 글자(번호·체인 머리글자) */
    label: string;
    /** 핀 아래 이름표·접근성 이름 */
    title: string;
    /** 핀 색(없으면 기본 인디고) */
    color?: string;
    /** 목록 쪽 항목과 짝을 맞출 키 */
    key: string;
}

/**
 * 지도에 찍을 수 있는 좌표인가 — 0·빈 값(API 가 좌표를 안 준 항목)과 한국 밖 값은 뺀다.
 * 범위는 제주·울릉·독도까지 넉넉히.
 */
export function isMappable(lat: unknown, lon: unknown): boolean {
    const la = Number(lat), lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= 33 && la <= 39 && lo >= 124 && lo <= 132;
}

/** 찍을 수 있는 것만 남긴다 */
export function mappable<T extends { lat?: unknown; lon?: unknown }>(items: T[]): T[] {
    return items.filter((it) => isMappable(it.lat, it.lon));
}
