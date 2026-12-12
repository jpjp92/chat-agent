// 많이 쓰는 고분자의 확인된 반복 단위 — 블록의 영어 이름(`name`)으로 찾으면 모델 SMILES 대신 이 구조를 그린다.
// 고분자는 PubChem 에 화합물(CID)이 없어 분자 카드처럼 검증할 곳이 없고, 실측에서 GPT 는 복잡한 고분자의 반복 단위를
// 자주 틀렸다(케블라·PLA·아밀로스 — PLAN_POLYMER_REPEAT_UNIT_261212 §8). 표 밖의 고분자는 모델 SMILES + "AI 생성".
// 두 글자 약어(PE·PS·PC·PP·PA)와 다른 물질과 겹치는 약어(PAN 과산화아세틸질산염, PGA 엽산)는 키로 쓰지 않는다 —
// 인지질(포스파티딜에탄올아민 등) 같은 분자 카드가 고분자로 바뀌면 안 된다. 한국어 "실리콘"도 원소 규소(silicon)를 가리켜 키로 쓰지 않는다.
// 각 SMILES 는 `*` 를 수소로 바꾼 분자식을 PubChem 으로 대조했다(당류는 PubChem α/β-D-포도당 입체 SMILES 에서 출발).
// 한국어 이름도 키로 둔다 — 모델의 영어 이름이 표기 변형("Poly(p-phenylene …)")으로 어긋나도 표시명(`text`)으로 찾게.

/** 이름 비교용 — 소문자, 영문·숫자·한글만("Poly(methyl methacrylate)" → "polymethylmethacrylate", "Nylon 6,6" → "nylon66", "나일론-6,6" → "나일론66") */
export const normPolymerName = (s: string): string => s.toLowerCase().normalize('NFC').replace(/[^a-z0-9가-힣]/g, '');

const UNITS: { smiles: string; names: string[] }[] = [
    { smiles: '*CC*', names: ['polyethylene', 'polyethene', '폴리에틸렌', 'hdpe', 'ldpe', 'lldpe'] },
    { smiles: '*CC(C)*', names: ['polypropylene', 'polypropene', '폴리프로필렌'] },
    { smiles: '*CC(c1ccccc1)*', names: ['polystyrene', '폴리스타이렌', '폴리스티렌'] },
    { smiles: '*CC(Cl)*', names: ['polyvinylchloride', 'pvc', '폴리염화비닐', '폴리비닐클로라이드'] },
    { smiles: '*C(F)(F)C(F)(F)*', names: ['polytetrafluoroethylene', 'ptfe', 'teflon', '폴리테트라플루오로에틸렌', '테플론'] },
    { smiles: '*CC(F)(F)*', names: ['polyvinylidenefluoride', 'polyvinylidenedifluoride', 'pvdf', '폴리비닐리덴플루오라이드'] },
    { smiles: '*CC(C)(C(=O)OC)*', names: ['polymethylmethacrylate', 'pmma', 'plexiglass', 'plexiglas', 'acrylicglass', '폴리메틸메타크릴레이트', '아크릴수지'] },
    { smiles: '*CC(C#N)*', names: ['polyacrylonitrile', '폴리아크릴로니트릴'] },
    { smiles: '*CC(O)*', names: ['polyvinylalcohol', 'pvoh', 'pva', '폴리비닐알코올', '폴리비닐알콜'] },
    { smiles: '*CC(OC(C)=O)*', names: ['polyvinylacetate', 'pvac', '폴리비닐아세테이트'] },
    { smiles: '*CC(C(=O)O)*', names: ['polyacrylicacid', '폴리아크릴산'] },
    { smiles: '*CC(C(N)=O)*', names: ['polyacrylamide', '폴리아크릴아마이드', '폴리아크릴아미드'] },
    { smiles: '*OCCOC(=O)c1ccc(cc1)C(=O)*', names: ['polyethyleneterephthalate', 'pet', 'pete', '폴리에틸렌테레프탈레이트'] },
    { smiles: '*OCCCCOC(=O)c1ccc(cc1)C(=O)*', names: ['polybutyleneterephthalate', 'pbt', '폴리뷰틸렌테레프탈레이트', '폴리부틸렌테레프탈레이트'] },
    { smiles: '*NCCCCCCNC(=O)CCCCC(=O)*', names: ['nylon66', 'nylon6,6', 'polyhexamethyleneadipamide', 'pa66', '나일론66', '나일론6,6'] },
    { smiles: '*NCCCCCC(=O)*', names: ['nylon6', 'polycaprolactam', 'pa6', '나일론6'] },
    { smiles: '*Nc1ccc(cc1)NC(=O)c1ccc(cc1)C(=O)*', names: ['kevlar', 'polyparaphenyleneterephthalamide', 'ppta', 'polypphenyleneterephthalamide', 'poly14phenyleneterephthalamide', '케블라'] },
    { smiles: '*Nc1cccc(c1)NC(=O)c1cccc(c1)C(=O)*', names: ['nomex', 'polymetaphenyleneisophthalamide', 'polymphenyleneisophthalamide', 'poly13phenyleneisophthalamide', '노멕스'] },
    { smiles: '*Oc1ccc(cc1)C(C)(C)c1ccc(cc1)OC(=O)*', names: ['polycarbonate', 'bisphenolapolycarbonate', '폴리카보네이트'] },
    { smiles: '*OC(C)C(=O)*', names: ['polylacticacid', 'polylactide', 'pla', '폴리락트산', '폴리젖산'] },
    { smiles: '*OCC(=O)*', names: ['polyglycolicacid', 'polyglycolide', '폴리글리콜산'] },
    { smiles: '*OCCCCCC(=O)*', names: ['polycaprolactone', 'pcl', '폴리카프로락톤'] },
    { smiles: '*OCC*', names: ['polyethyleneglycol', 'polyethyleneoxide', 'peg', 'peo', '폴리에틸렌글리콜', '폴리에틸렌옥사이드'] },
    { smiles: '*OC*', names: ['polyoxymethylene', 'polyacetal', 'polyformaldehyde', 'pom', '폴리옥시메틸렌', '폴리아세탈'] },
    { smiles: '*O[Si](C)(C)*', names: ['polydimethylsiloxane', 'pdms', 'silicone', 'siliconerubber', '폴리다이메틸실록세인', '폴리디메틸실록산'] },
    { smiles: '*C/C(C)=C\\C*', names: ['naturalrubber', 'polyisoprene', 'cispolyisoprene', 'cis14polyisoprene', '천연고무', '폴리아이소프렌', '폴리이소프렌'] },
    { smiles: '*C/C(C)=C/C*', names: ['guttapercha', 'transpolyisoprene', 'trans14polyisoprene', '구타페르카'] },
    { smiles: '*CC=CC*', names: ['polybutadiene', '폴리뷰타다이엔', '폴리부타디엔'] },
    { smiles: '*CC(Cl)=CC*', names: ['polychloroprene', 'neoprene', '폴리클로로프렌', '네오프렌'] },
    // 당류: β/α-D-포도당(PubChem)의 아노머 OH 자리를 `*`(다음 단위의 O4), O4 에 `*` — 1→4 결합
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)O)O)O*)O', names: ['cellulose', '셀룰로오스', '셀룰로스'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@H](O1)*)O)O)O*)O', names: ['amylose', 'starch', '아밀로스', '녹말', '전분'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)NC(C)=O)O)O*)O', names: ['chitin', '키틴'] },
    { smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)*)N)O)O*)O', names: ['chitosan', '키토산'] },
];

const BY_NAME = new Map<string, string>();
for (const u of UNITS) for (const n of u.names) BY_NAME.set(normPolymerName(n), u.smiles);

/** 이름 후보(영어 조회명 → 표시명 괄호 안 영문명 → 표시명) 중 표에 있는 첫 반복 단위 */
export function lookupPolymerUnit(names: (string | undefined)[]): string | null {
    for (const raw of names) {
        if (!raw?.trim()) continue;
        // "폴리염화비닐(PVC)" → 괄호 안 약어, "폴리에틸렌(PE)" → 괄호 밖 한국어 이름(두 글자 약어는 키가 아니다)
        const paren = raw.match(/\(([^)]*)\)/);
        const inParen = paren?.[1];
        const outside = paren ? raw.replace(paren[0], '') : undefined;
        for (const cand of [raw, inParen, outside]) {
            if (!cand) continue;
            const hit = BY_NAME.get(normPolymerName(cand));
            if (hit) return hit;
        }
    }
    return null;
}

/** 하니스·검증 스크립트용 */
export const POLYMER_UNITS = UNITS;
