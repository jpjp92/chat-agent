/**
 * 계산한 결정 → PDB 문자열(NGL 이 읽는다). `CRYST1` 이 단위격자 상자(`unitcell` 표현)를, `CONECT` 가 결합을 정한다 —
 * 결합을 넘기지 않으면 NGL 이 거리로 추측하거나 아예 잇지 않는다.
 */
import type { Crystal } from './structure';

const f = (v: number, w: number, d: number) => v.toFixed(d).padStart(w);

export const crystalToPdb = (c: Crystal): string => {
    const lines: string[] = [];
    // 상자는 단위격자 하나(2×2×2 를 그려도 기준 칸 하나를 보인다)
    lines.push(`CRYST1${f(c.a, 9, 3)}${f(c.a, 9, 3)}${f(c.a, 9, 3)}${f(90, 7, 2)}${f(90, 7, 2)}${f(90, 7, 2)} P 1           1`);
    c.atoms.forEach((at, i) => {
        const serial = String(i + 1).padStart(5);
        const el = at.element.toUpperCase();
        const name = el.padEnd(4).slice(0, 4);
        const res = el.padStart(3).slice(-3);
        const seq = String((i + 1) % 10000).padStart(4);
        lines.push(`HETATM${serial} ${name} ${res} A${seq}    ${f(at.x, 8, 3)}${f(at.y, 8, 3)}${f(at.z, 8, 3)}  1.00  0.00          ${el.padStart(2)}`);
    });
    const adj = new Map<number, number[]>();
    for (const [i, j] of c.bonds) {
        (adj.get(i) ?? adj.set(i, []).get(i)!).push(j);
        (adj.get(j) ?? adj.set(j, []).get(j)!).push(i);
    }
    for (const [i, ns] of [...adj.entries()].sort((p, q) => p[0] - q[0])) {
        // CONECT 한 줄은 이웃 4개까지
        for (let k = 0; k < ns.length; k += 4) {
            lines.push(`CONECT${String(i + 1).padStart(5)}${ns.slice(k, k + 4).map(n => String(n + 1).padStart(5)).join('')}`);
        }
    }
    lines.push('END');
    return lines.join('\n') + '\n';
};
