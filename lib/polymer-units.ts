// 많이 쓰는 고분자의 확인된 반복 단위 — 블록의 영어 이름(`name`)으로 찾으면 모델 SMILES 대신 이 구조를 그린다.
// 고분자는 PubChem 에 화합물(CID)이 없어 분자 카드처럼 검증할 곳이 없고, 실측에서 GPT 는 복잡한 고분자의 반복 단위를
// 자주 틀렸다(케블라·PLA·아밀로스 — PLAN_POLYMER_REPEAT_UNIT_261212 §8). 표 밖의 고분자는 모델 SMILES + "AI 생성".
// 두 글자 약어(PE·PS·PC·PP·PA)와 다른 물질과 겹치는 약어(PAN 과산화아세틸질산염, PGA 엽산)는 키로 쓰지 않는다 —
// 인지질(포스파티딜에탄올아민 등) 같은 분자 카드가 고분자로 바뀌면 안 된다.
// 각 SMILES 는 `*` 를 수소로 바꾼 분자식을 PubChem 으로 대조했다(당류는 PubChem α/β-D-포도당 입체 SMILES 에서 출발).

/** 이름 비교용 — 소문자, 글자·숫자만("Poly(methyl methacrylate)" → "polymethylmethacrylate", "Nylon 6,6" → "nylon66") */
export const normPolymerName = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

const UNITS: { smiles: string; names: string[] }[] = [
    { smiles: '*CC*', names: ['polyethylene', 'polyethene', 'hdpe', 'ldpe', 'lldpe'] },
    { smiles: '*CC(C)*', names: ['polypropylene', 'polypropene'] },
    { smiles: '*CC(c1ccccc1)*', names: ['polystyrene'] },
    { smiles: '*CC(Cl)*', names: ['polyvinylchloride', 'pvc'] },
    { smiles: '*C(F)(F)C(F)(F)*', names: ['polytetrafluoroethylene', 'ptfe', 'teflon'] },
    { smiles: '*CC(F)(F)*', names: ['polyvinylidenefluoride', 'polyvinylidenedifluoride', 'pvdf'] },
    { smiles: '*CC(C)(C(=O)OC)*', names: ['polymethylmethacrylate', 'pmma', 'plexiglass', 'plexiglas', 'acrylicglass'] },
    { smiles: '*CC(C#N)*', names: ['polyacrylonitrile'] },
    { smiles: '*CC(O)*', names: ['polyvinylalcohol', 'pvoh', 'pva'] },
    { smiles: '*CC(OC(C)=O)*', names: ['polyvinylacetate', 'pvac'] },
    { smiles: '*CC(C(=O)O)*', names: ['polyacrylicacid'] },
    { smiles: '*CC(C(N)=O)*', names: ['polyacrylamide'] },
    { smiles: '*OCCOC(=O)c1ccc(cc1)C(=O)*', names: ['polyethyleneterephthalate', 'pet', 'pete'] },
    { smiles: '*OCCCCOC(=O)c1ccc(cc1)C(=O)*', names: ['polybutyleneterephthalate', 'pbt'] },
    { smiles: '*NCCCCCCNC(=O)CCCCC(=O)*', names: ['nylon66', 'nylon6,6', 'polyhexamethyleneadipamide', 'pa66'] },
    { smiles: '*NCCCCCC(=O)*', names: ['nylon6', 'polycaprolactam', 'pa6'] },
    { smiles: '*Nc1ccc(cc1)NC(=O)c1ccc(cc1)C(=O)*', names: ['kevlar', 'polyparaphenyleneterephthalamide', 'ppta'] },
    { smiles: '*Nc1cccc(c1)NC(=O)c1cccc(c1)C(=O)*', names: ['nomex', 'polymetaphenyleneisophthalamide'] },
    { smiles: '*Oc1ccc(cc1)C(C)(C)c1ccc(cc1)OC(=O)*', names: ['polycarbonate', 'bisphenolapolycarbonate'] },
    { smiles: '*OC(C)C(=O)*', names: ['polylacticacid', 'polylactide', 'pla'] },
    { smiles: '*OCC(=O)*', names: ['polyglycolicacid', 'polyglycolide'] },
    { smiles: '*OCCCCCC(=O)*', names: ['polycaprolactone', 'pcl'] },
    { smiles: '*OCC*', names: ['polyethyleneglycol', 'polyethyleneoxide', 'peg', 'peo'] },
    { smiles: '*OC*', names: ['polyoxymethylene', 'polyacetal', 'polyformaldehyde', 'pom'] },
    { smiles: '*O[Si](C)(C)*', names: ['polydimethylsiloxane', 'pdms', 'silicone', 'siliconerubber'] },
    { smiles: '*C/C(C)=C\\C*', names: ['naturalrubber', 'polyisoprene', 'cispolyisoprene', 'cis14polyisoprene'] },
    { smiles: '*C/C(C)=C/C*', names: ['guttapercha', 'transpolyisoprene', 'trans14polyisoprene'] },
    { smiles: '*CC=CC*', names: ['polybutadiene'] },
    { smiles: '*CC(Cl)=CC*', names: ['polychloroprene', 'neoprene'] },
    // 당류: β/α-D-포도당(PubChem)의 아노머 OH 자리를 `*`(다음 단위의 O4), O4 에 `*` — 1→4 결합
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)O)O)O*)O', names: ['cellulose'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@H](O1)*)O)O)O*)O', names: ['amylose', 'starch'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)NC(C)=O)O)O*)O', names: ['chitin'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)N)O)O*)O', names: ['chitosan'] },
];

const BY_NAME = new Map<string, string>();
for (const u of UNITS) for (const n of u.names) BY_NAME.set(normPolymerName(n), u.smiles);

/** 이름 후보(영어 조회명 → 표시명 괄호 안 영문명 → 표시명) 중 표에 있는 첫 반복 단위 */
export function lookupPolymerUnit(names: (string | undefined)[]): string | null {
    for (const raw of names) {
        if (!raw?.trim()) continue;
        const inParen = raw.match(/\(([A-Za-z][^)]*)\)/)?.[1];
        for (const cand of [raw, inParen]) {
            if (!cand) continue;
            const hit = BY_NAME.get(normPolymerName(cand));
            if (hit) return hit;
        }
    }
    return null;
}

/** 하니스·검증 스크립트용 */
export const POLYMER_UNITS = UNITS;
