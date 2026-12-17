/**
 * 결정구조 계산 하니스 — `npx tsx tests/test-crystal.mts`
 *
 * `json:crystal` 은 LLM 이 유형·원소만 내고 좌표·결합·배위수는 코드가 계산한다(PLAN_CRYSTAL_VIZ_261211).
 * 교과서 값(배위수·Z·최근접 거리)과 그림 원자 수, PDB 형식, 입력 검증, 프롬프트 배선을 본다. 네트워크 없음.
 */
import { buildCrystal, nearestNeighbor, cellContents, formulaOf, CRYSTAL_TYPES, CRYSTAL_DEFS } from '../lib/crystal/structure';
import { normalizeCrystal, LATTICE_TABLE } from '../lib/crystal/params';
import { crystalToPdb } from '../lib/crystal/pdb';
import { CRYSTAL_SAMPLES as S, CRYSTAL_STORED_BLOCKS } from '../lib/crystal/samples';
import { HumanMessage } from '@langchain/core/messages';
import { getSystemInstruction } from '../server/agent/prompt';
import { assemblePrompt } from '../server/agent/prompt-assembly';
import { readFileSync } from 'node:fs';
import { splitMessageParts } from '../lib/message-parts';
import { BLOCK_TYPES } from '../lib/chat-blocks';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};
const near = (x: number, y: number, tol = 1e-3) => Math.abs(x - y) < tol;

console.log('── 배위수·최근접 거리 (교과서 값) ──');
const a = 4;
const nn = (t: any, r: string) => nearestNeighbor(t, r, a);
check('페로브스카이트 B: 6배위(BX₆ 팔면체), 거리 a/2', nn('perovskite', 'B').count === 6 && near(nn('perovskite', 'B').distance, a / 2), JSON.stringify(nn('perovskite', 'B')));
check('페로브스카이트 A: 12배위, 거리 a/√2', nn('perovskite', 'A').count === 12 && near(nn('perovskite', 'A').distance, a / Math.SQRT2), JSON.stringify(nn('perovskite', 'A')));
check('암염 M·X: 6배위, 거리 a/2', nn('rocksalt', 'M').count === 6 && nn('rocksalt', 'X').count === 6 && near(nn('rocksalt', 'M').distance, a / 2));
check('CsCl M: 8배위, 거리 a√3/2', nn('cesium-chloride', 'M').count === 8 && near(nn('cesium-chloride', 'M').distance, a * Math.sqrt(3) / 2));
check('fcc: 12배위, 거리 a/√2', nn('fcc', 'M').count === 12 && near(nn('fcc', 'M').distance, a / Math.SQRT2));
check('bcc: 8배위, 거리 a√3/2', nn('bcc', 'M').count === 8 && near(nn('bcc', 'M').distance, a * Math.sqrt(3) / 2));

console.log('\n── 단위격자 내용·화학식 ──');
const F = (t: any, el: any) => formulaOf(t, el);
check('SrTiO3, Z=1', JSON.stringify(F('perovskite', S.srtio3.elements)) === '{"formula":"SrTiO3","z":1}', JSON.stringify(F('perovskite', S.srtio3.elements)));
check('NaCl, Z=4', JSON.stringify(F('rocksalt', S.nacl.elements)) === '{"formula":"NaCl","z":4}');
check('CsCl, Z=1', JSON.stringify(F('cesium-chloride', S.cscl.elements)) === '{"formula":"CsCl","z":1}');
check('fcc Z=4 · bcc Z=2', F('fcc', S.cu.elements).z === 4 && F('bcc', S.fe.elements).z === 2);
check('페로브스카이트 칸 내용 A1·B1·X3', JSON.stringify(cellContents('perovskite')) === '{"A":1,"B":1,"X":3}');

console.log('\n── 그림(경계 원자 포함) ──');
const count = (t: any, el: any, cells: number) => buildCrystal(t, el, a, cells).atoms.length;
check('페로브스카이트 1칸 = 꼭짓점 8 + 중심 1 + 면 6 = 15', count('perovskite', { A: 'Sr', B: 'Ti', X: 'O' }, 1) === 15);
check('페로브스카이트 2칸 = 27 + 8 + 36 = 71', count('perovskite', { A: 'Sr', B: 'Ti', X: 'O' }, 2) === 71, String(count('perovskite', { A: 'Sr', B: 'Ti', X: 'O' }, 2)));
check('암염 1칸 = 27 (Na 14 + Cl 13)', count('rocksalt', { M: 'Na', X: 'Cl' }, 1) === 27);
check('CsCl 1칸 = 9 · fcc 14 · bcc 9', count('cesium-chloride', { M: 'Cs', X: 'Cl' }, 1) === 9 && count('fcc', { M: 'Cu' }, 1) === 14 && count('bcc', { M: 'Fe' }, 1) === 9);
const per = buildCrystal('perovskite', { A: 'Sr', B: 'Ti', X: 'O' }, 3.905, 1);
check('페로브스카이트 1칸 결합 6 = 중심 Ti 의 TiO₆', per.bonds.length === 6 && per.bonds.every(([i, j]) => [per.atoms[i].role, per.atoms[j].role].sort().join() === 'B,X'));
const per2 = buildCrystal('perovskite', { A: 'Sr', B: 'Ti', X: 'O' }, 3.905, 2);
check('페로브스카이트 2칸 결합 48 = Ti 8 × 6', per2.bonds.length === 48, String(per2.bonds.length));
check('결합 길이가 모두 a/2', per2.bonds.every(([i, j]) => near(Math.hypot(per2.atoms[i].x - per2.atoms[j].x, per2.atoms[i].y - per2.atoms[j].y, per2.atoms[i].z - per2.atoms[j].z), 3.905 / 2)));
const keys = per2.atoms.map(t => `${t.x.toFixed(3)},${t.y.toFixed(3)},${t.z.toFixed(3)}`);
check('같은 자리에 원자가 겹치지 않는다', new Set(keys).size === keys.length);
check('금속은 결합을 그리지 않는다', buildCrystal('fcc', { M: 'Cu' }, 3.615, 1).bonds.length === 0);
const rs = buildCrystal('rocksalt', { M: 'Na', X: 'Cl' }, 5.64, 1);
check('암염 결합은 Na–Cl 만, 최근접(a/2)', rs.bonds.length > 0 && rs.bonds.every(([i, j]) => rs.atoms[i].role !== rs.atoms[j].role));

console.log('\n── PDB (NGL 입력) ──');
const pdb = crystalToPdb(per);
const lines = pdb.trim().split('\n');
check('CRYST1 가 첫 줄, 단위격자 a', /^CRYST1    3\.905    3\.905    3\.905  90\.00  90\.00  90\.00 P 1/.test(lines[0]), lines[0]);
check('HETATM 15줄, 원소 칸(77-78) 오른쪽 정렬', lines.filter(l => l.startsWith('HETATM')).length === 15 && lines[1].slice(76, 78) === 'SR', JSON.stringify(lines[1].slice(76, 78)));
check('좌표 칸(31-54) 고정 폭', lines[2].slice(30, 54) === '   0.000   0.000   3.905', JSON.stringify(lines[2].slice(30, 54)));
const conect = lines.filter(l => l.startsWith('CONECT'));
check('CONECT: 결합 6 → 양쪽 끝 12 칸', conect.reduce((s, l) => s + (l.length - 11) / 5, 0) === 12, conect.join(' | '));
check('CONECT 한 줄에 이웃 4개까지', conect.every(l => (l.length - 11) / 5 <= 4));
check('END 로 끝난다', lines.at(-1) === 'END');

console.log('\n── 입력 검증 ──');
const ok = normalizeCrystal(S.srtio3);
check('표에 있는 물질은 표 값(실측) — SrTiO3 3.905', ok?.a === 3.905 && ok.aSource === 'table', JSON.stringify(ok));
check('표가 모델 값보다 우선', normalizeCrystal({ type: 'rocksalt', elements: { M: 'Na', X: 'Cl' }, a: 9 })?.a === 5.64);
const m = normalizeCrystal({ type: 'rocksalt', elements: { M: 'Rb', X: 'Cl' }, a: 6.58 });
check('표에 없으면 모델 값(근사)', m?.a === 6.58 && m.aSource === 'model');
check('모델 값은 범위로 자른다(2~10 Å)', normalizeCrystal({ type: 'bcc', elements: { M: 'Ba' }, a: 50 })?.a === 10);
check('둘 다 없으면 기본값', normalizeCrystal({ type: 'fcc', elements: { M: 'Ir' } })?.aSource === 'default');
check('🔴 모르는 type 은 거부(지어낸 type)', normalizeCrystal({ type: 'spinel', elements: { A: 'Mg' } }) === null);
check('🔴 원소 기호가 아니면 거부 (MA·ABX3·소문자)', [
    { type: 'perovskite', elements: { A: 'MA', B: 'Pb', X: 'I' } },
    { type: 'perovskite', elements: { A: 'ABX3', B: 'B', X: 'X' } },
    { type: 'bcc', elements: { M: 'fe' } },
].every(d => normalizeCrystal(d) === null));
check('역할이 빠지면 거부', normalizeCrystal({ type: 'perovskite', elements: { A: 'Sr', B: 'Ti' } }) === null);
check('표의 키가 모두 원소 기호·역할 순서와 맞는다', CRYSTAL_TYPES.every(t => Object.keys(LATTICE_TABLE[t]).every(k =>
    normalizeCrystal({ type: t, elements: Object.fromEntries(k.split(',').map((e, i) => [CRYSTAL_DEFS[t].roles[i], e])) })?.aSource === 'table')));

check('대표 표본 6개(미리보기와 공용)는 5유형 전부·모두 표 값으로 풀린다',
    new Set(Object.values(S).map(d => d.type)).size === CRYSTAL_TYPES.length && Object.values(S).every(d => normalizeCrystal(d)?.aSource === 'table'));
check('저장 블록 원문(모델 출력)이 JSON·형식 판정을 통과', Object.values(CRYSTAL_STORED_BLOCKS).every(t => normalizeCrystal(JSON.parse(t)) !== null));

console.log('\n── 프롬프트·화면 배선 ──');
const promptFor = (intent: string) => assemblePrompt({
    base: getSystemInstruction('Korean'),
    state: { intent, messages: [new HumanMessage('q')], webContent: '', contextInfo: '', needsSearch: false, cardFollowup: '', cardContexts: {},
        paperFollowup: false, reformatTurn: false, movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false } as any,
    langName: 'Korean', latestUserText: 'q', now: new Date('2026-12-11T10:00:00+09:00'), tz: 'Asia/Seoul', currentDateStr: '2026-12-11',
    cardEntity: { namedEntity: undefined, namedAddress: '' }, hospitalStatus: null,
} as any) as string;
const chemP = promptFor('chemistry');
const listed = [...chemP.matchAll(/^  ([a-z-]+) — /gm)].map(m => m[1]);
check('프롬프트 지원 유형 = 코드 CRYSTAL_TYPES (어긋나면 모델이 못 그리는 type 을 낸다)', JSON.stringify(listed) === JSON.stringify([...CRYSTAL_TYPES]), JSON.stringify(listed));
// 조각 머리줄로 본다 — smiles 조각이 "[CRYSTAL STRUCTURES] 가 있으면 따르라"며 이름만 언급한다
const HEAD = '[CRYSTAL STRUCTURES]\n- For a crystal';
check('crystal 조각은 chemistry 에만 — biology·physics·general 엔 없다', !['biology', 'physics', 'general'].some(i => promptFor(i).includes(HEAD)) && chemP.includes(HEAD));
check('지원 밖 구조는 블록 없이 글로', /Structures outside these types[\s\S]{0,120}NO json:crystal block/.test(chemP));
check('이상적 모형임을 본문에 밝히게 한다', /IDEAL cubic model/.test(chemP));
check('smiles 조각: 결정엔 SMILES 금지 유지', /output NO json:smiles block for them/.test(chemP));
// 블록 배선은 lib/chat-blocks.ts 목록 하나(PLAN_CHATMESSAGE_REFACTOR_261217 1단계) — 파트 나누기 결과로 본다
const crystalBlock = (j: string) => splitMessageParts('```json:crystal\n' + j + '\n```', false).map(x => x.type).join(',');
check('배선: 형식 판정을 통과한 블록만 카드로', crystalBlock(JSON.stringify(S.srtio3)) === 'crystal' && crystalBlock('{"type":"unknown"}') === '');
check('배선: crystal 은 목록에 형식 판정·고정 폭과 함께', BLOCK_TYPES.crystal.normalize === normalizeCrystal && BLOCK_TYPES.crystal.fixedWidth);

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
