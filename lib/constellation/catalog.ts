/**
 * 별자리 카드의 별 좌표를 이름으로 바로잡기 — 모델은 밝은 별 좌표를 외워 쓰는데, 같은 별자리 안에서 좌표를 뒤섞는다
 * (오리온: Bellatrix 에 Alnilam 좌표, Saiph 엉뚱한 자리 — 12-11·12-20 답이 숫자까지 같아 프롬프트로는 안 고쳐진다).
 * 이름이 표(data/bright-stars.json, d3-celestial BSD-3)에 있으면 RA·Dec·등급을 표 값으로 — 모델 호출·지연 없이.
 * 표에 없는 이름·이름 없는 별은 모델 값 그대로(어두운 별·성운은 표 밖).
 */
import table from '../../data/bright-stars.json';

type Row = [number, number, number, ...string[]];

/** 대소문자·악센트·공백·하이픈·따옴표 차이를 지운다("Betelgeuse" = "betelgeuse" = "Bételgeuse") */
export const starKey = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s\-'’‘.·]/g, '');

let index: Map<string, Row> | null = null;
const lookup = () => {
    if (index) return index;
    index = new Map();
    // 표는 밝은 순 — 이름이 겹치면 밝은 별이 이긴다
    for (const row of (table as unknown as { stars: Row[] }).stars) for (const n of row.slice(3) as string[]) {
        const k = starKey(n);
        if (k && !index.has(k)) index.set(k, row);
    }
    return index;
};

/** "베텔게우스 (Betelgeuse)"·"Rigel / 리겔" 처럼 두 표기를 섞어 써도 어느 하나로 찾는다 */
export const findStar = (name: string | undefined): { ra: number; dec: number; mag: number } | null => {
    if (!name) return null;
    const idx = lookup();
    for (const part of [name, ...name.split(/[()/,]/)]) {
        const row = idx.get(starKey(part));
        if (row) return { ra: row[0], dec: row[1], mag: row[2] };
    }
    return null;
};

export const withCatalogStars = <S extends { name?: string; ra: number; dec: number; mag: number }>(stars: S[]): S[] =>
    stars.map(s => {
        const hit = findStar(s.name);
        return hit ? { ...s, ...hit } : s;
    });
