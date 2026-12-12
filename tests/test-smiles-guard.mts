/**
 * 깨진 json:smiles 블록 걷어내기 하니스 — `npx tsx tests/test-smiles-guard.mts`
 *
 * SMILES 생성 루프(닫히지 않음·1만 자 넘음)는 보내지도 저장하지도 않는다(PLAN_SMILES_LOOP_GUARD_261212).
 * 정상 SMILES 실측 최대 607자, 루프 최소 9,817자 — 상한 1,500자.
 */
import { readFileSync } from 'node:fs';
import { dropBrokenSmilesBlocks, SMILES_MAX_CHARS } from '../server/agent/smiles-guard';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)?.slice(0, 200)}`}`); };

const block = (smiles: string) => '```json:smiles\n{ "smiles": "' + smiles + '", "text": "x", "name": "X" }\n```';
const loop = 'CC1C(C(C(=O)' + 'NC(C(=O)'.repeat(1300);

{
    const t = '반코마이신은 글리코펩타이드입니다.\n\n```json:smiles\n{ "smiles": "' + loop;
    const r = dropBrokenSmilesBlocks(t);
    check('닫히지 않은 루프 블록 → 블록부터 끝까지 제거, 앞 글은 남음', r.dropped === 1 && r.text === '반코마이신은 글리코펩타이드입니다.', r);
}
{
    const t = '앞\n\n' + block(loop) + '\n\n뒤 설명';
    const r = dropBrokenSmilesBlocks(t);
    check('닫혔지만 SMILES 가 상한 초과 → 그 블록만 제거, 앞뒤 글 유지', r.dropped === 1 && r.text.startsWith('앞') && r.text.endsWith('뒤 설명') && !r.text.includes('json:smiles'), r.text.length);
}
{
    const vanco = 'CC1C(C(CC(O1)OC2C(C(C(OC2OC3=C4C=C5C=C3OC6=C(C=C(C=C6)C(C(C(=O)NC(C(=O)NC5C(=O)NC7C8=CC(=C(C=C8)O)C9=C(C=C(C=C9O)O)C(NC(=O)C(C(C1=CC(=C(O4)C=C1)Cl)O)NC7=O)C(=O)O)CC(=O)N)NC(=O)C(CC(C)C)NC)O)Cl)CO)O)O)(C)N)O';
    const t = '설명\n\n' + block(vanco) + '\n\n' + block('CCO') + '\n끝';
    const r = dropBrokenSmilesBlocks(t);
    check('정상 긴 SMILES(반코마이신)·짧은 SMILES 는 그대로', r.dropped === 0 && r.text === t);
}
check('이름만 있는 큰 분자 블록(smiles "")은 그대로', dropBrokenSmilesBlocks('x\n' + block('') + '\ny').dropped === 0);
check('smiles 블록 없으면 그대로', dropBrokenSmilesBlocks('그냥 글 ```json:chart\n{}\n```').dropped === 0);
check('상한은 1,500자(정상 최대 607 · 루프 최소 9,817)', SMILES_MAX_CHARS === 1500);
check('상한 바로 아래는 남김', dropBrokenSmilesBlocks(block('C'.repeat(1500))).dropped === 0 && dropBrokenSmilesBlocks(block('C'.repeat(1501))).dropped === 1);

const src = readFileSync(new URL('../server/agent/stream-dispatch.ts', import.meta.url), 'utf8');
check('배선: 최종 메시지(OpenAI·LangChain)와 SDK 완성본 콜백 둘 다', (src.match(/dropBrokenSmilesBlocks\(/g) ?? []).length === 2);

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
