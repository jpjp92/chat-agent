/**
 * 고분자 반복 단위 카드 하니스 — `npx tsx tests/test-polymer.mts`
 *
 * SMILES 에 `*` 가 정확히 2개면 반복 단위 — 카드가 괄호 + n 을 긋고 PubChem 은 조회하지 않는다(PLAN_POLYMER_REPEAT_UNIT_261212).
 */
import { readFileSync } from 'node:fs';
import { isRepeatUnit, bracketAt, chooseBracketMode, wrapBrackets } from '../lib/polymer';
import { lookupPolymerUnit, normPolymerName, POLYMER_UNITS } from '../lib/polymer-units';
// @ts-expect-error 타입 선언이 없는 패키지
import SmilesDrawer from 'smiles-drawer';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };

check('`*` 2개 → 반복 단위', isRepeatUnit('*CC*') && isRepeatUnit('*CC(*)c1ccccc1') && isRepeatUnit('*OC1C(O)C(O)C(O*)C(CO)O1'));
check('`*` 0·1·3개 → 일반 분자', !isRepeatUnit('CCO') && !isRepeatUnit('*CC') && !isRepeatUnit('*C(*)C*'));

const h = bracketAt({ x: 0, y: 0 }, { x: 10, y: 0 }, 14, 5)!;
check('가로 결합: 괄호는 결합의 55% 지점에서 세로', h.path === 'M0.5,14 L5.5,14 L5.5,-14 L0.5,-14', h.path);
check('갈고리는 안쪽(이웃 원자 쪽)으로', h.path.startsWith('M0.5') && h.path.endsWith('L0.5,-14'), h.path);
check('n 자리는 아래쪽 끝', h.low.y === 14 && h.out.x === 1, h);
check('길이 0 결합은 그리지 않음', bracketAt({ x: 1, y: 1 }, { x: 1, y: 1 }) === null);

// 괄호 방식: 두 연결 결합이 바깥 가로(60° 이내)면 결합 위, 아니면 전체 감싸기 — 12-12 미리보기 6종에서 폴리에틸렌만 결합 위
const st = (x: number, ox: number, oy: number) => ({ pos: { x, y: 0 }, out: { x: ox, y: oy } });
check('양쪽 바깥 가로 → 결합 위 괄호(폴리에틸렌)', chooseBracketMode([st(0, -0.87, -0.5), st(50, 0.87, -0.5)]) === 'bond');
check('한쪽이 아래로 꺾임 → 감싸기(테플론·나일론)', chooseBracketMode([st(0, -0.87, 0.5), st(50, 0, 1)]) === 'wrap');
check('60° 보다 가파름 → 감싸기(셀룰로오스 위로 비스듬한 O)', chooseBracketMode([st(0, -0.45, -0.89), st(50, 0.45, -0.89)]) === 'wrap');
check('안쪽을 향함 → 감싸기', chooseBracketMode([st(0, 1, 0), st(50, -1, 0)]) === 'wrap');
check('순서 무관(오른쪽 것이 먼저 와도)', chooseBracketMode([st(50, 0.87, -0.5), st(0, -0.87, -0.5)]) === 'bond');
const w = wrapBrackets({ minX: 0, minY: 0, maxX: 100, maxY: 40 });
check('감싸기 괄호: 원자 범위 + 여백, 갈고리 안쪽', w.left === 'M-8,-10 L-14,-10 L-14,50 L-8,50' && w.right === 'M108,-10 L114,-10 L114,50 L108,50' && w.low.x === 114 && w.low.y === 50, w);

// 확인된 반복 단위 표(분자식은 PubChem 으로 대조 — lib/polymer-units 머리 주석)
check('표: 모든 항목이 `*` 2개', POLYMER_UNITS.every(u => isRepeatUnit(u.smiles)), POLYMER_UNITS.filter(u => !isRepeatUnit(u.smiles)).map(u => u.names[0]));
{
    const bad: string[] = [];
    for (const u of POLYMER_UNITS) SmilesDrawer.parse(u.smiles, () => {}, () => bad.push(u.names[0]));
    check('표: 모든 SMILES 를 smiles-drawer 가 읽음', bad.length === 0, bad);
}
check('이름 정규화', normPolymerName('Poly(methyl methacrylate)') === 'polymethylmethacrylate' && normPolymerName('Nylon 6,6') === 'nylon66');
check('영어 이름으로 찾음(대소문자·괄호·쉼표·하이픈 무관)', lookupPolymerUnit(['Poly(methyl methacrylate)']) === '*CC(C)(C(=O)OC)*' && lookupPolymerUnit(['nylon-6,6']) === '*NCCCCCCNC(=O)CCCCC(=O)*' && lookupPolymerUnit(['Kevlar']) !== null);
check('표시명 괄호 안 영문 약어로도(폴리염화비닐(PVC))', lookupPolymerUnit([undefined, '폴리염화비닐(PVC)']) === '*CC(Cl)*');
check('영어 이름이 먼저', lookupPolymerUnit(['Polystyrene', '폴리에틸렌(PVC)']) === '*CC(c1ccccc1)*');
check('🔴 두 글자·겹치는 약어는 고분자로 안 바꿈(PE·PS·PC·PP·PA·PAN·PGA — 인지질·대기화학·엽산)', ['PE', 'PS', 'PC', 'PP', 'PA', 'PAN', 'PGA'].every(n => lookupPolymerUnit([n]) === null));
check('분자 이름은 그대로(Aspirin·Ethylene·Glucose·Styrene)', ['Aspirin', 'Ethylene', 'Glucose', 'Styrene', '아스피린 (Aspirin)'].every(n => lookupPolymerUnit([n]) === null));
// 12-12 실화면 케블라: 모델이 name "Poly(p-phenylene terephthalamide)"·smiles "" — 표의 "para" 표기만 있어 빠짐(POLY-2)
const KEVLAR = '*Nc1ccc(cc1)NC(=O)c1ccc(cc1)C(=O)*';
check('케블라 표기 변형(p-·1,4-·para)으로도 찾음', ['Poly(p-phenylene terephthalamide)', 'Poly(1,4-phenylene terephthalamide)', 'Poly-paraphenylene terephthalamide'].every(n => lookupPolymerUnit([n]) === KEVLAR));
check('한국어 표시명으로도 찾음(영어 이름이 어긋나도)', lookupPolymerUnit(['Poly(whatever)', '케블라']) === KEVLAR && lookupPolymerUnit([undefined, '나일론-6,6']) === '*NCCCCCCNC(=O)CCCCC(=O)*' && lookupPolymerUnit([undefined, '셀룰로스']) !== null);
check('괄호 밖 한국어 이름(폴리에틸렌(PE) — PE 는 키 아님)', lookupPolymerUnit([undefined, '폴리에틸렌(PE)']) === '*CC*');
check('🔴 "실리콘"·"Silicon"(원소 규소)은 고분자로 안 바꿈', lookupPolymerUnit(['실리콘']) === null && lookupPolymerUnit(['Silicon']) === null && lookupPolymerUnit(['Silicone']) !== null);
check('셀룰로오스 β·아밀로스 α 는 다른 SMILES(입체)', lookupPolymerUnit(['Cellulose']) !== lookupPolymerUnit(['Amylose']) && lookupPolymerUnit(['Starch']) === lookupPolymerUnit(['Amylose']));

const src = readFileSync(new URL('../components/ChemicalRenderer.tsx', import.meta.url), 'utf8');
check('렌더러: 반복 단위·표 고분자면 PubChem 조회 안 함', /const needsLookup = !!\(name \|\| lookupName\) && !repeatUnit && !tableUnit;/.test(src) && /if \(!needsLookup \|\| cached\) return;/.test(src));
check('렌더러: 괄호는 여백 자르기 전, 저장 이미지에도', /drawRepeatBrackets\(svgRef\.current/.test(src) && /drawRepeatBrackets\(tempSvg/.test(src)
    && src.indexOf('drawRepeatBrackets(svgRef.current') < src.indexOf('svg?.getBBox()'));
check('렌더러: 표 고분자는 "확인된 반복 단위"(4개 언어), 표 밖은 "AI 생성"', ["repeat: '확인된 반복 단위'", "repeat: 'Verified repeat unit'", "repeat: 'Unidad repetitiva verificada'", "repeat: 'Motif répétitif vérifié'"].every(k => src.includes(k))
    && /\{tableUnit \? t\.repeat : smilesSource === 'pubchem' \? t\.pubchem : t\.llm\}/.test(src));
check('렌더러: 표 SMILES 로 그리고 반복 단위 판정도 표 기준', /useState\(tableUnit \?\? cached \?\? smiles\)/.test(src) && /isRepeatUnit\(tableUnit \?\? smiles\)/.test(src));

check('렌더러: * 가 2개가 아니면 괄호 없이 "*" 글자만 지움(화면·저장 둘 다)', (src.match(/else if \([^)]*includes\('\*'\)\) removeStarLabels/g) ?? []).length === 2);
check('렌더러: 괄호를 못 그리면(`*` 에 곁가지) "*" 글자만 지움(화면·저장)', (src.match(/if \(!drawRepeatBrackets\([^)]*\)\) removeStarLabels/g) ?? []).length === 2);
const prompt = readFileSync(new URL('../server/agent/prompt.ts', import.meta.url), 'utf8');
check('프롬프트: 고분자는 정의로(분자식이 정해지지 않는 사슬) — 예시 목록이 아니라 처음 보는 고분자에도', /Only when the compound is a polymer — a chain material with no fixed molecular formula[^\n]*\*CC\*[^\n]*brackets and n/.test(prompt));
check('프롬프트: 분자식이 정해진 화합물은 크기와 상관없이 * 없는 보통 SMILES(약 이름 예시 없음 — 반코마이신 회귀·루프)', /A compound with a fixed molecular formula, however large, is a normal SMILES with no/.test(prompt) && !/Only when the compound is a polymer[^\n]*vancomycin/.test(prompt));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
