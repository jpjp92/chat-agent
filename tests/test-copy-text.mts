/** 답 복사 글(lib/copy-text.ts) — 카드 데이터·구글 경유 주소 없이 본문 + 번호별 출처. 실행: npx tsx tests/test-copy-text.mts */
import { readFileSync } from 'node:fs';
import { answerCopyText } from '../lib/copy-text';
import { paperCitations } from '../lib/paper-markers';

let fail = 0;
const eq = (name: string, got: string, want: string) => { const ok = got === want; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `\n--- 나온 것\n${got}\n--- 기대\n${want}`}`); if (!ok) fail++; };
const R = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';
const card = (kind: string, d: object) => '```json:' + kind + '\n' + JSON.stringify(d) + '\n```';
const papers = [{ title: '논문 A', url: 'https://pubmed.ncbi.nlm.nih.gov/1/', journal: 'Nature', year: '2026' }, { title: '논문 B', url: 'https://pubmed.ncbi.nlm.nih.gov/2/' }];
const web = [{ title: 'a.com', uri: R + 'x', citationNumber: 3, pageUrl: 'https://a.com/1', pageTitle: '기사' }, { title: 'b.com', uri: R + 'y', citationNumber: 4 }, { title: 'GPT 글', uri: 'https://c.com/z', citationNumber: 5 }];

eq('논문·웹 출처 — 카드 JSON 없이 번호순 목록',
    answerCopyText(`결과 [1][3](${R}x)[4](${R}y).\n\n또 [5](https://c.com/z), 다시 [3](${R}x).\n\n${card('paper', { papers })}`, web, paperCitations(papers, 'ko'), 'ko'),
    '결과 [1][3][4].\n\n또 [5], 다시 [3].\n\n출처\n[1] 논문 A — Nature · 2026 — https://pubmed.ncbi.nlm.nih.gov/1/\n[3] 기사 — https://a.com/1\n[4] b.com\n[5] GPT 글 — https://c.com/z');
eq('출처 없는 답은 원문 그대로(표·굵게·수식)', answerCopyText('**굵게** $$[1]$$\n\n| a |\n|---|\n| b |', [], paperCitations(papers, 'ko'), 'ko'), '**굵게** $$[1]$$\n\n| a |\n|---|\n| b |');
eq('코드 안은 건드리지 않는다', answerCopyText('`a[1]` 과\n```js\nx[1](https://a.com)\n```', [], paperCitations(papers, 'ko'), 'ko'), '`a[1]` 과\n```js\nx[1](https://a.com)\n```');
eq('범위 번호의 논문도 출처 목록에', answerCopyText('결과 [1–2]', [], paperCitations(papers, 'ko'), 'ko'), '결과 [1–2]\n\n출처\n[1] 논문 A — Nature · 2026 — https://pubmed.ncbi.nlm.nih.gov/1/\n[2] 논문 B — https://pubmed.ncbi.nlm.nih.gov/2/');
const arxiv = [{ title: '논문 C', url: 'https://arxiv.org/abs/2412.07841', journal: 'Quantum', year: '2024' }, { title: '논문 D', url: 'https://arxiv.org/abs/2503.10988', journal: '', year: '2025' }];
eq('arXiv 연도는 처음 올린 해임을 밝힌다', answerCopyText('결과 [1][2]', [], paperCitations(arxiv, 'ko'), 'ko'), '결과 [1][2]\n\n출처\n[1] 논문 C — Quantum · 2024년 arXiv 공개 — https://arxiv.org/abs/2412.07841\n[2] 논문 D — 2025년 arXiv 공개 — https://arxiv.org/abs/2503.10988');
eq('arXiv 연도 — 다른 언어', paperCitations(arxiv, 'fr').map(c => c.siteName).join('|'), 'Quantum · arXiv 2024|arXiv 2025');
eq('연도가 없으면 비운다', String(paperCitations([{ title: 'x', url: 'https://arxiv.org/abs/1' }], 'ko')[0].siteName), 'undefined');
eq('카드에 없는 번호는 글자 그대로', answerCopyText('값 [7]', [], paperCitations(papers, 'ko'), 'ko'), '값 [7]');
eq('일반 링크는 두고, 경유 주소 링크는 글자만', answerCopyText(`[문서](https://a.com) [기사](${R}q)`, [], [], 'ko'), '[문서](https://a.com) 기사');
eq('덜 온 카드도 빼고', answerCopyText('글\n\n```json:chart\n{"a":', [], [], 'ko'), '글');
eq('카드뿐 — 병원', answerCopyText(card('hospital', { hospitals: [{ name: '가병원', address: '서울', phone: '02-1', lat: 1 }] }), [], [], 'ko'), '- 가병원 · 서울 · 02-1');
eq('카드뿐 — 법령', answerCopyText(card('law', { law: { name: '민법', sourceUrl: 'https://law.go.kr/1' }, articles: [{ number: '제1조', title: '법원', text: '제1조(법원) 민사에…' }] }), [], [], 'ko'), '민법\n\n제1조(법원) 민사에…\n\nhttps://law.go.kr/1');
eq('카드뿐 — 날씨', answerCopyText(card('weather', { location: { name: '서울' }, current: { temp: 0, condition: 'clear' }, daily: [{ date: '2026-12-25', condition: 'snow', minTemp: -5, maxTemp: 1 }] }), [], [], 'ko'), '서울 · 0°C · 맑음\n- 2026-12-25 · 눈 · -5~1°C');
eq('카드뿐 — 제목만 있는 그림', answerCopyText(card('chart', { title: '인구', type: 'bar', data: {} }), [], [], 'ko'), '인구');
const actions = readFileSync(new URL('../components/chat-message/useMessageActions.ts', import.meta.url), 'utf8');
eq('내 질문은 원문 그대로 복사', String(/\(!isUser && copyText\?\.\(\)\) \|\| content/.test(actions)), 'true');

console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과');
process.exit(fail ? 1 : 0);
