/**
 * GPT 스트리밍 미리보기의 출처 링크 숨김 — `npx tsx tests/test-stream-preview.mts` · lib/stream-preview.ts (DEV_261223 §4)
 * 흐르는 동안 "(nobelprize.org)" 링크가 보였다가 끝에 번호 칩으로 바뀌던 깜빡임을 막는다.
 */
import fs from 'node:fs';
import { previewWithoutSourceLinks as p } from '../lib/stream-preview.js';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `  — ${detail}` : ''}`); if (!ok) fail++; };
const URL1 = 'https://www.nobelprize.org/prizes/chemistry/2008/summary/?utm_source=openai';

console.log('── 완성된 출처 링크는 뺀다 ──');
check('괄호로 감싼 링크', p(`수여됐습니다. ([nobelprize.org](${URL1}))\n\n다음`) === '수여됐습니다. \n\n다음', JSON.stringify(p(`수여됐습니다. ([nobelprize.org](${URL1}))\n\n다음`)));
check('맨 도메인 링크', p(`봤어요 [kva.se](https://www.kva.se/x) 끝`) === '봤어요  끝');
check('여러 개', p(`가 ([a.org](https://a.org/1)) 나 ([b.com](https://b.com/2))`) === '가  나 ');

console.log('\n── 덜 온 링크는 닫힐 때까지 보류 ──');
for (const tail of ['(', '([', '([nobel', '([nobelprize.org]', '([nobelprize.org](', '([nobelprize.org](https://www.nob', '[kva.se](https://']) {
    check(`끝이 ${JSON.stringify(tail)}`, p(`수여됐습니다. ${tail}`) === '수여됐습니다. ', JSON.stringify(p(`수여됐습니다. ${tail}`)));
}

console.log('\n── 출처가 아닌 글은 그대로 ──');
check('일반 대괄호', p('[중요] 확인하세요') === '[중요] 확인하세요');
check('라벨이 도메인이 아닌 링크는 남긴다', p('[공식 문서](https://x.org/doc) 참고') === '[공식 문서](https://x.org/doc) 참고');
check('괄호 문장', p('GFP(녹색형광단백질)를') === 'GFP(녹색형광단백질)를');
check('줄을 넘는 배열은 보류하지 않는다', p('```json:chart\n{"data": [1,\n2]}') === '```json:chart\n{"data": [1,\n2]}');

console.log('\n── 앞부분만 늘어난다(이미 보낸 글을 되돌리지 않음) ──');
const full = `수여됐습니다. ([nobelprize.org](${URL1}))\n\n그리고 2008년`;
let sent = '', mono = true;
for (let i = 1; i <= full.length; i++) {
    const shown = p(full.slice(0, i));
    if (shown.length > sent.length) { if (!shown.startsWith(sent)) mono = false; sent = shown; }
}
check('조각마다 이어 붙이기만', mono && sent === '수여됐습니다. \n\n그리고 2008년', JSON.stringify(sent));

const samples = [
    `GFP(녹색형광단백질)는 [중요] 도구다. ([nobelprize.org](${URL1})) 그리고 [kva.se](https://www.kva.se/a) 끝 [1][2]`,
    `논문 [공식 문서](https://x.org/doc)와 ([a.org](https://a.org/1))([b.org](https://b.org/2)) 비교`,
    '```json:chart\n{"x": [1, 2], "y": [3]}\n```\n본문 (괄호) 끝',
];
const monotone = (t: string) => { let sent = ''; for (let i = 1; i <= t.length; i++) { const sh = p(t.slice(0, i)); if (sh.length > sent.length) { if (!sh.startsWith(sent)) return false; sent = sh; } } return sent === p(t); };
check('섞인 글 3종 — 끝까지 이어 붙이기만, 마지막은 전체 결과와 같다', samples.every(monotone));

console.log('\n── 배선 ──');
const dispatch = fs.readFileSync('server/agent/stream-dispatch.ts', 'utf8');
check('디스패치가 원문을 모아 숨긴 글의 차이만 보낸다', /st\.previewRaw \+= data\.textDelta/.test(dispatch) && /previewWithoutSourceLinks\(st\.previewRaw\)/.test(dispatch) && /shown\.startsWith\(st\.previewText\)/.test(dispatch));
const route = fs.readFileSync('app/api/chat/route.ts', 'utf8');
const svc = fs.readFileSync('services/geminiService.ts', 'utf8');
check('🔴 조각 미리보기는 streamText 를 보낸 앱에만(옛 탭은 replaceText 를 몰라 미리보기가 남았다)', /streamText === true\s*\n?\s*\? dispatch\.trackingEvent/.test(route) && /typeof data\?\.textDelta === 'string'\) return;/.test(route) && /cardContexts, streamText: true \}\)/.test(svc));

console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
