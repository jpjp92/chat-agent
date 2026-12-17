/**
 * 화학 카드 "PubChem 검증" 배지 하니스 — `npx tsx tests/test-pubchem-badge.mts`
 *
 * 배지는 **이름으로 찾았을 때만** 붙는다. SMILES 를 PubChem 에 그대로 보내 되찾는 경로는 표기만 표준형으로 바꾼다 —
 * 페로브스카이트 질문에 모델이 낸 자리채움 `[B]`(붕소)가 그 경로로 "PubChem 검증"을 달았다(CHEM-CRYSTAL-01, DEV_261211).
 * 네트워크 없이 가짜 fetch 로 돈다. 프롬프트 쪽 방어(결정·고체엔 json:smiles 금지)도 같이 본다.
 */
import { readFileSync } from 'node:fs';
import { splitMessageParts } from '../lib/message-parts';
import { lookupPubChemSmiles, pubchemQueryName, hasDrawableSmiles, cachedPubChemSmiles, resetPubChemCache } from '../lib/pubchem';
import { HumanMessage } from '@langchain/core/messages';
import { getSystemInstruction } from '../server/agent/prompt';
import { assemblePrompt } from '../server/agent/prompt-assembly';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};
const resp = (smiles: string | null, ok = true) => ({ ok, json: async () => (smiles ? { PropertyTable: { Properties: [{ SMILES: smiles }] } } : {}) });

/** 이름 조회·SMILES 조회 각각의 응답을 정하는 가짜 fetch — 어느 경로를 탔는지도 기록한다 */
const fake = (byName: string | null, bySmiles: string | null) => {
    resetPubChemCache(); // 검증 캐시가 사례 사이에 남지 않게
    const calls: string[] = [];
    const f = async (url: string) => {
        if (url.includes('/compound/name/')) { calls.push('name'); return resp(byName, byName !== null); }
        calls.push('smiles'); return resp(bySmiles);
    };
    return { f, calls };
};

console.log('── 배지 판정 ──');
{
    const { f, calls } = fake('CCO', null);
    const r = await lookupPubChemSmiles('Ethanol', 'OCC', f);
    check('이름으로 찾으면 verified', r?.verified === true && r.smiles === 'CCO', JSON.stringify(r));
    check('이름으로 찾으면 SMILES 조회는 안 한다', JSON.stringify(calls) === '["name"]', JSON.stringify(calls));
}
{
    // 실측 재현: name 이 없어 text(설명 문장)로 조회 → 실패 → [B] 를 그대로 보내 붕소로 되찾음
    const { f, calls } = fake(null, '[B]');
    const r = await lookupPubChemSmiles('페로브스카이트 구조는 조성에 따라 달라져 단일 분자 스마일스로 정확히 표현할 수 없습니다.', '[B]', f);
    check('🔴 SMILES 로 되찾은 것은 verified 가 아니다 ([B] 사례)', r?.verified === false, JSON.stringify(r));
    check('이름 → SMILES 순으로 탄다', JSON.stringify(calls) === '["name","smiles"]', JSON.stringify(calls));
}
{
    const { f } = fake(null, 'C1=CC=CC=C1');
    const r = await lookupPubChemSmiles('없는 이름', 'c1ccccc1', f);
    check('표준 표기는 받아 쓴다(그리기는 표준형으로)', r?.smiles === 'C1=CC=CC=C1' && r.verified === false);
}
{
    const { f } = fake(null, null);
    check('둘 다 실패하면 null(모델 SMILES 그대로, AI 생성)', (await lookupPubChemSmiles('x', 'C', f)) === null);
    check('대체 SMILES 가 없으면 이름 실패로 끝', (await lookupPubChemSmiles('x', undefined, fake(null, 'C').f)) === null);
}
{
    const { f, calls } = fake('CCO', null);
    const long = 'X'.repeat(301);
    const r = await lookupPubChemSmiles([long, 'Ethanol'], 'CCO', f);
    check('300자 넘는 이름은 자르지 않고 건너뛰고 다음 후보로', r?.verified === true && JSON.stringify(calls) === '["name"]', JSON.stringify(calls));
    const r2 = await lookupPubChemSmiles(['X'.repeat(301)], 'C', fake(null, 'C').f);
    check('긴 이름뿐이면 이름 조회 없이 SMILES 표준화(AI 생성)', r2?.verified === false, JSON.stringify(r2));
}
console.log('── 검증 캐시·검증 전 로딩 ──');
const rendererSrc = readFileSync(new URL('../components/ChemicalRenderer.tsx', import.meta.url), 'utf8');
{
    const { f, calls } = fake('CCO', null);
    await lookupPubChemSmiles(['Ethanol'], 'OCC', f);
    check('검증된 구조는 캐시 — 다음엔 동기로 바로(대소문자 무관)', cachedPubChemSmiles(['ETHANOL']) === 'CCO' && cachedPubChemSmiles([undefined, '에탄올 (Ethanol)']) === 'CCO');
    const before = calls.length;
    const r = await lookupPubChemSmiles(['Ethanol'], 'OCC', f);
    check('캐시에 있으면 PubChem 을 다시 부르지 않음', r?.verified === true && calls.length === before, JSON.stringify(calls));
    check('검증 안 된 것(SMILES 표준화)은 캐시하지 않음', (resetPubChemCache(), cachedPubChemSmiles(['없는 이름'])) === null);
}
{
    resetPubChemCache();
    const calls: string[] = [];
    const f404 = async (url: string) => { calls.push(url.includes('/compound/name/') ? 'name' : 'smiles'); return { ok: false, status: 404, json: async () => ({}) }; };
    await lookupPubChemSmiles(['Nothingane'], undefined, f404);
    await lookupPubChemSmiles(['Nothingane'], undefined, f404);
    check('404(이름 없음)는 세션 동안 다시 조회하지 않음', calls.filter(c => c === 'name').length === 1, JSON.stringify(calls));
}
check('렌더러: 검증 전엔 그리지 않고(로딩) 배지도 숨김, 캐시에 있으면 바로', /if \(!drawer \|\| !svgRef\.current \|\| !activeSmiles \|\| pending\) return;/.test(rendererSrc)
    && /\{name && !pending && \(/.test(rendererSrc) && /cachedPubChemSmiles\(\[lookupName, name\]\)/.test(rendererSrc));
check('렌더러: PubChem 이 멈추면 상한 뒤 모델 SMILES 로(이름만 블록은 응답까지)', /const PUBCHEM_WAIT_MS = 3000;/.test(rendererSrc) && /const timer = nameOnly \? null : setTimeout\(/.test(rendererSrc));

check('한국어 혼합명은 괄호 안 영문명으로', pubchemQueryName('아스피린 (Aspirin)') === 'Aspirin');
check('🔴 괄호 밖이 라틴 문자뿐이면 이름 전체로(Poly(p-phenylene …) 에서 단량체 쪽 이름을 꺼내 다른 물질이 "검증"됨 — 케블라)', pubchemQueryName('Poly(p-phenylene terephthalamide)') === 'Poly(p-phenylene terephthalamide)' && pubchemQueryName('Poly(methyl methacrylate)') === 'Poly(methyl methacrylate)' && pubchemQueryName('Poly(ethylene glycol)') === 'Poly(ethylene glycol)');
check('띄어 쓴 영문 별칭은 괄호 안으로(Vitamin C (ascorbic acid))', pubchemQueryName('Vitamin C (ascorbic acid)') === 'ascorbic acid' && pubchemQueryName('폴리염화비닐(PVC)') === 'PVC');
{
    // 한국어 표시명만으론 PubChem 이 못 찾는다 — 블록의 영어 조회명이 먼저(PLAN_PUBCHEM_ENGLISH_NAME_261211)
    const seen: string[] = [];
    const f = async (url: string) => {
        if (url.includes('/compound/name/')) { const q = decodeURIComponent(url.split('/compound/name/')[1].split('/')[0]); seen.push(q); return resp(q === 'Cholesterol' ? 'CC(C)CCCC(C)C1CCC2C1(CCC3C2CC=C4C3(CCC(C4)O)C)C' : null, q === 'Cholesterol'); }
        seen.push('smiles'); return resp(null);
    };
    const r = await lookupPubChemSmiles(['Cholesterol', '콜레스테롤'], 'CC1CCC', f);
    check('영어 조회명으로 찾으면 verified·PubChem 구조', r?.verified === true && r.smiles.startsWith('CC(C)CCCC'), JSON.stringify(r));
    check('영어 조회명이 먼저, 찾으면 표시명은 조회 안 함', JSON.stringify(seen) === '["Cholesterol"]', JSON.stringify(seen));
    seen.length = 0;
    await lookupPubChemSmiles([undefined, '콜레스테롤'], 'C', f);
    check('조회명이 없으면 표시명으로(옛 블록 호환)', JSON.stringify(seen) === '["콜레스테롤","smiles"]', JSON.stringify(seen));
}

console.log('\n── 빈 SMILES 카드는 만들지 않는다 (GPT-6 luna SrTiO₃ 1/5) ──');
check('빈 문자열·공백·없음·문자열 아님 → 그리지 않음', [{ smiles: '' }, { smiles: '  ' }, {}, { smiles: 3 }, null].every(d => !hasDrawableSmiles(d)));
check('정상 SMILES·원자 하나는 그린다(원소일 수 있다)', hasDrawableSmiles({ smiles: 'CCO' }) && hasDrawableSmiles({ smiles: '[B]' }));
// 블록 배선은 lib/chat-blocks.ts 목록 하나(PLAN_CHATMESSAGE_REFACTOR_261217 1단계) — 파트 나누기 결과로 본다
const smilesBlock = (j: string) => splitMessageParts('```json:smiles\n' + j + '\n```', false).map(x => x.type).join(',');
check('배선: 파트 나누기가 빈 SMILES 블록을 거른다', smilesBlock('{"smiles":"","name":""}') === '' && smilesBlock('{"smiles":"CCO"}') === 'chemical');

console.log('\n── 렌더러 배선 ──');
const renderer = readFileSync(new URL('../components/ChemicalRenderer.tsx', import.meta.url), 'utf8');
check('렌더러가 영어 조회명 → 표시명 순으로 조회(SMILES 없으면 대체 없이)', /lookupPubChemSmiles\(\[lookupName, name\], smiles\.trim\(\) \|\| undefined\)/.test(renderer));
check('큰 분자: SMILES 없이 영어 이름만 있어도 카드(PubChem 이 구조)', hasDrawableSmiles({ smiles: '', name: 'Vancomycin' }) && hasDrawableSmiles({ name: 'Daptomycin' }) && !hasDrawableSmiles({ smiles: '', name: '  ' }));
check('렌더러: 이름만 온 블록을 PubChem 에서 못 찾으면 카드를 숨김', /if \(!found\) \{ if \(nameOnly\) setNotFound\(true\); setPending\(false\); return; \}/.test(renderer) && /if \(notFound\) return null;/.test(renderer));
check('프롬프트: 큰 분자는 smiles 비우고 name 만(약 이름 예시 없음)', /For a large molecule \(more than about 60 non-hydrogen atoms\), write "smiles": "" and give its exact English "name"/.test(readFileSync(new URL('../server/agent/prompt.ts', import.meta.url), 'utf8')));
check('배선: 표시는 text, 조회는 name', /name=\{part\.data\.text \|\| part\.data\.name\} lookupName=\{part\.data\.name\}/.test(readFileSync(new URL('../components/ChatMessage.tsx', import.meta.url), 'utf8')));
check('🔴 배지는 verified 일 때만', /if \(found\.verified\) setSmilesSource\('pubchem'\)/.test(renderer));
check('옛 조회 함수가 남아 있지 않다', !/fetchPubChemSmiles/.test(renderer));

console.log('\n── 프롬프트 — 결정·고체엔 블록을 만들지 않는다 ──');
// 실제 턴처럼 조립한다 — smiles 조각은 의도별 조립에서만 붙는다
const chem = assemblePrompt({
    base: getSystemInstruction('Korean'),
    state: { intent: 'chemistry', messages: [new HumanMessage('페로브스카이트 구조 시각화')], webContent: '', contextInfo: '', needsSearch: false,
        cardFollowup: '', cardContexts: {}, paperFollowup: false, reformatTurn: false, movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false } as any,
    langName: 'Korean', latestUserText: '페로브스카이트 구조 시각화', now: new Date('2026-12-11T10:00:00+09:00'), tz: 'Asia/Seoul',
    currentDateStr: '2026년 12월 11일', cardEntity: { namedEntity: undefined, namedAddress: '' }, hospitalStatus: null,
} as any);
check('SMILES 는 분자 하나라고 밝힌다', /SMILES describes ONE discrete molecule/.test(chem));
check('결정·고체엔 json:smiles 금지 + 자리채움 원자 금지', /output NO json:smiles block for them, never a placeholder atom/.test(chem));
check('text 는 이름만', /"text" is the compound's name only/.test(chem));
check('name 은 항상 영어(PubChem 조회명)', /"name" is the compound's English common or IUPAC name[\s\S]{0,60}always English/.test(chem));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
