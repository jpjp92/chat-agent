/**
 * 생물 3D 블록 pdbId 형식 검사 하니스 — `npx tsx tests/test-pdb-id.mts`
 *
 * 모델이 쓴 pdbId 가 RCSB 주소(`rcsb://<id>`, `files.rcsb.org/download/<id>.cif`)에 그대로 들어갔다 — 형식이 맞을 때만 불러온다.
 * 형식이 틀리면 로딩을 켜지 않고 오류 문구(스피너가 멈추지 않던 경로 방지). DB 저장 블록 15개는 모두 4자리 대문자였다(DEV_261211).
 */
import { readFileSync } from 'node:fs';
import { normalizePdbId } from '../lib/pdb-id';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };

check('4자리 그대로', normalizePdbId('1BNA') === '1BNA', normalizePdbId('1BNA'));
check('소문자·공백 → 대문자', normalizePdbId(' 4hhb ') === '4HHB', normalizePdbId(' 4hhb '));
check('wwPDB 확장 ID 허용(소문자로)', normalizePdbId('PDB_00001BNA') === 'pdb_00001bna', normalizePdbId('PDB_00001BNA'));
for (const bad of ['', 'ABCD', '1BN', '1BNA5', '../1BNA', '1BNA?x=1', '1BNA/../x', 'pdb_1bna', 'Hemoglobin', '1 BNA']) {
    check(`거부: ${JSON.stringify(bad)}`, normalizePdbId(bad) === null, normalizePdbId(bad));
}
check('문자열 아니면 거부', normalizePdbId(1234) === null && normalizePdbId(undefined) === null && normalizePdbId({}) === null);

const src = readFileSync(new URL('../components/BioRenderer.tsx', import.meta.url), 'utf8');
check('렌더러: 주소에는 검사한 pdbId 만', /rcsb:\/\/\$\{pdbId\}/.test(src) && /download\/\$\{pdbId\}\.cif/.test(src) && !/\$\{data\.pdbId\}/.test(src));
check('렌더러: 틀린 ID 는 로딩 없이 오류 문구', /useState\(type === 'pdb' && !!pdbId\)/.test(src) && /error \|\| badPdbId/.test(src));

check('렌더러: 첫 시점 주축·범위·중심은 사슬(polymer)만으로(결정 물·이온 제외 — 인슐린 4INS 세로)', /new NGL\.Selection\('polymer'\)/.test(src) && /full\.getView\(sel\)/.test(src) && /comp\.getCenter\('polymer'\)/.test(src));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
