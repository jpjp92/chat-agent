/** 330m · 1.2km — 10m 단위까지만(좌표가 건물 하나라 그보다 정확하지 않다) */
export const formatDistance = (m: number): string => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : `${(m / 1000).toFixed(1)}km`;
