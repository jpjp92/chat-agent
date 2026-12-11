/**
 * 이상적 입방정 결정 — 유형별 자리(분율 좌표)에서 원자 좌표·결합·배위수를 계산한다. 순수 함수.
 * LLM 은 유형과 원소만 낸다 — 좌표를 지어내지 않게(PLAN_CRYSTAL_VIZ_261211 §1).
 */

export const CRYSTAL_TYPES = ['perovskite', 'rocksalt', 'cesium-chloride', 'fcc', 'bcc'] as const;
export type CrystalType = (typeof CRYSTAL_TYPES)[number];

type Vec3 = readonly [number, number, number];
type Site = { role: string; frac: Vec3 };

/** 유형별 정의 — 자리·원소 역할·그릴 결합 쌍. 자리는 한 단위격자 몫(경계 공유 없이)이다 */
export const CRYSTAL_DEFS: Record<CrystalType, { roles: string[]; sites: Site[]; bonds: [string, string][] }> = {
    perovskite: {
        roles: ['A', 'B', 'X'],
        sites: [
            { role: 'A', frac: [0, 0, 0] },
            { role: 'B', frac: [0.5, 0.5, 0.5] },
            { role: 'X', frac: [0.5, 0.5, 0] }, { role: 'X', frac: [0.5, 0, 0.5] }, { role: 'X', frac: [0, 0.5, 0.5] },
        ],
        bonds: [['B', 'X']],
    },
    rocksalt: {
        roles: ['M', 'X'],
        sites: [
            ...([[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]] as Vec3[]).map(f => ({ role: 'M', frac: f })),
            ...([[0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.5], [0.5, 0.5, 0.5]] as Vec3[]).map(f => ({ role: 'X', frac: f })),
        ],
        bonds: [['M', 'X']],
    },
    'cesium-chloride': {
        roles: ['M', 'X'],
        sites: [{ role: 'X', frac: [0, 0, 0] }, { role: 'M', frac: [0.5, 0.5, 0.5] }],
        bonds: [['M', 'X']],
    },
    fcc: {
        roles: ['M'],
        sites: ([[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]] as Vec3[]).map(f => ({ role: 'M', frac: f })),
        bonds: [],
    },
    bcc: {
        roles: ['M'],
        sites: ([[0, 0, 0], [0.5, 0.5, 0.5]] as Vec3[]).map(f => ({ role: 'M', frac: f })),
        bonds: [],
    },
};

export type CrystalAtom = { role: string; element: string; x: number; y: number; z: number };
export type Crystal = { atoms: CrystalAtom[]; bonds: [number, number][]; a: number; cells: number };

const EPS = 1e-6;
const dist = (p: CrystalAtom, q: CrystalAtom) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

/**
 * cells×cells×cells 칸 — 경계 위 원자(꼭짓점·면 중심)까지 넣어 상자가 꽉 차 보이게 한다.
 * 결합은 그릴 쌍 중 최근접 거리인 것만(유형별 최근접 거리는 `nearestNeighbor` 로 구한다).
 */
export const buildCrystal = (type: CrystalType, elements: Record<string, string>, a: number, cells = 1): Crystal => {
    const def = CRYSTAL_DEFS[type];
    const atoms: CrystalAtom[] = [];
    for (const s of def.sites) {
        for (let i = 0; i <= cells; i++) for (let j = 0; j <= cells; j++) for (let k = 0; k <= cells; k++) {
            const f = [s.frac[0] + i, s.frac[1] + j, s.frac[2] + k];
            if (f.some(v => v > cells + EPS)) continue;
            atoms.push({ role: s.role, element: elements[s.role], x: f[0] * a, y: f[1] * a, z: f[2] * a });
        }
    }
    const bonds: [number, number][] = [];
    for (const [r1, r2] of def.bonds) {
        const d = nearestNeighbor(type, r1, a).distance;
        for (let i = 0; i < atoms.length; i++) for (let j = i + 1; j < atoms.length; j++) {
            const p = atoms[i], q = atoms[j];
            const pair = (p.role === r1 && q.role === r2) || (p.role === r2 && q.role === r1);
            if (pair && Math.abs(dist(p, q) - d) < 1e-4 * a) bonds.push([i, j]);
        }
    }
    return { atoms, bonds, a, cells };
};

/** 무한 격자에서 그 역할 원자 하나의 최근접 이웃(다른 모든 원자 기준) — 배위수·결합 길이 */
export const nearestNeighbor = (type: CrystalType, role: string, a: number): { count: number; distance: number } => {
    const def = CRYSTAL_DEFS[type];
    const center = def.sites.find(s => s.role === role);
    if (!center) return { count: 0, distance: 0 };
    const c = center.frac.map(v => v * a);
    const ds: number[] = [];
    for (const s of def.sites) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
        const d = Math.hypot((s.frac[0] + i) * a - c[0], (s.frac[1] + j) * a - c[1], (s.frac[2] + k) * a - c[2]);
        if (d > EPS) ds.push(d);
    }
    const min = Math.min(...ds);
    return { count: ds.filter(d => Math.abs(d - min) < 1e-4 * a).length, distance: min };
};

/** 단위격자 하나에 든 역할별 원자 수(경계 공유 반영) — 자리 정의가 한 칸 몫이라 그대로 센다 */
export const cellContents = (type: CrystalType): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const s of CRYSTAL_DEFS[type].sites) out[s.role] = (out[s.role] ?? 0) + 1;
    return out;
};

const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
/** 격자당 화학식 수 Z 와 화학식(역할 순서, 아래첨자 숫자) */
export const formulaOf = (type: CrystalType, elements: Record<string, string>): { formula: string; z: number } => {
    const counts = cellContents(type);
    const z = Object.values(counts).reduce(gcd);
    const formula = CRYSTAL_DEFS[type].roles
        .map(r => `${elements[r]}${counts[r] / z > 1 ? counts[r] / z : ''}`).join('');
    return { formula, z };
};
