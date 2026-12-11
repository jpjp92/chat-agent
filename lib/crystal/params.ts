/**
 * json:crystal 형식 판정 — 그릴 수 있으면 정규화한 값을, 모르는 type·원소·빠진 역할이면 null.
 * 격자 상수는 대표 물질 표가 우선이고, 표에 없으면 모델 값을 범위로 잘라 "근사"로 쓴다.
 */
import { CRYSTAL_DEFS, CRYSTAL_TYPES, type CrystalType } from './structure';

/** 원소 기호 — 모델이 `ABX3`·`MA` 같은 자리 이름이나 약어를 원소로 내면 거른다 */
const ELEMENTS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr '
    + 'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu '
    + 'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split(' '));

/** 격자 상수 범위(Å) — 입방정 단위격자로 그릴 수 있는 폭 */
const A_RANGE = [2, 10] as const;

/**
 * 대표 물질 격자 상수(Å, 실온 근처 문헌값). 키는 역할 순서대로 원소를 이은 것.
 * 페로브스카이트 몇몇은 상온에서 입방정이 아니다 — 입방상(고온) 또는 유사입방 값이고 카드가 "이상적 모형"이라 밝힌다.
 */
export const LATTICE_TABLE: Record<CrystalType, Record<string, number>> = {
    perovskite: { 'Sr,Ti,O': 3.905, 'Ba,Ti,O': 4.0, 'Ca,Ti,O': 3.84, 'Cs,Pb,Br': 5.87, 'Cs,Pb,I': 6.29, 'Cs,Pb,Cl': 5.61, 'K,Nb,O': 4.02, 'La,Al,O': 3.79 },
    rocksalt: { 'Na,Cl': 5.64, 'K,Cl': 6.29, 'Li,F': 4.03, 'Na,F': 4.63, 'K,Br': 6.6, 'Mg,O': 4.21, 'Ca,O': 4.81, 'Ag,Cl': 5.55, 'Pb,S': 5.94 },
    'cesium-chloride': { 'Cs,Cl': 4.12, 'Cs,Br': 4.29, 'Cs,I': 4.57, 'Tl,Cl': 3.84 },
    fcc: { Cu: 3.615, Al: 4.05, Au: 4.078, Ag: 4.086, Ni: 3.524, Pt: 3.924, Pb: 4.95 },
    bcc: { Fe: 2.866, Cr: 2.91, W: 3.165, Mo: 3.147, Na: 4.29, K: 5.33, Li: 3.51, V: 3.03 },
};
/** 표에도 없고 모델도 안 줬을 때 — 그림 비율만 맞으면 되는 자리 값 */
const A_DEFAULT: Record<CrystalType, number> = { perovskite: 4, rocksalt: 5.6, 'cesium-chloride': 4.1, fcc: 4, bcc: 3 };

export type CrystalData = {
    type: CrystalType; title?: string; elements: Record<string, string>;
    a: number; aSource: 'table' | 'model' | 'default';
};

export const normalizeCrystal = (data: unknown): CrystalData | null => {
    if (!data || typeof data !== 'object') return null;
    const d = data as { type?: unknown; title?: unknown; elements?: unknown; a?: unknown };
    if (!CRYSTAL_TYPES.includes(d.type as CrystalType)) return null;
    const type = d.type as CrystalType;
    const raw = (d.elements && typeof d.elements === 'object' ? d.elements : {}) as Record<string, unknown>;
    const elements: Record<string, string> = {};
    for (const role of CRYSTAL_DEFS[type].roles) {
        const v = typeof raw[role] === 'string' ? (raw[role] as string).trim() : '';
        if (!ELEMENTS.has(v)) return null;
        elements[role] = v;
    }
    const key = CRYSTAL_DEFS[type].roles.map(r => elements[r]).join(',');
    const fromTable = LATTICE_TABLE[type][key];
    const modelA = typeof d.a === 'number' && Number.isFinite(d.a) ? Math.min(A_RANGE[1], Math.max(A_RANGE[0], d.a)) : null;
    const [a, aSource] = fromTable !== undefined ? [fromTable, 'table' as const]
        : modelA !== null ? [modelA, 'model' as const] : [A_DEFAULT[type], 'default' as const];
    const title = typeof d.title === 'string' ? d.title.slice(0, 60) : undefined;
    return { type, title, elements, a, aSource };
};
