/**
 * 채팅 답 마크다운 하니스 — `npx tsx tests/test-chat-markdown.mts`
 *
 * 렌더러와 같은 remark 플러그인 목록(`CHAT_REMARK_PLUGINS`)으로 파싱해 mdast 를 본다.
 *
 * 실측(2026-12-17, GPT-5.6 luna): 답 원문 "`0.01~0.99` 범위를 넘어 0~1 전체 범위" 가 화면에 `0.01&#126;0.99` 로 보였다.
 * 렌더 직전 `(\d)~(\d)` → `&#126;` 치환이 코드 표기 안까지 바꿨고, 코드 안에선 엔티티가 풀리지 않는다.
 * 치환은 "물결표 하나도 취소선"(remark-gfm 기본) 때문이었다 → singleTilde: false 로 대체 (DEV_261217 §5).
 */
import fs from 'node:fs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { CHAT_REMARK_PLUGINS } from '../utils/chatMarkdown.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};

type Node = { type: string; value?: string; children?: Node[] };
const parse = (md: string): Node => {
    const proc = unified().use(remarkParse).use(CHAT_REMARK_PLUGINS);
    return proc.runSync(proc.parse(md)) as Node;
};
const all = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap(all)];
const ofType = (md: string, type: string) => all(parse(md)).filter(n => n.type === type);
const text = (md: string) => all(parse(md)).filter(n => n.type === 'text').map(n => n.value).join('');

// ① 실제 답 문장 — 코드 표기 값이 원문 그대로
const real = '특히 예/아니오 확률이 기존의 `0.01~0.99` 범위를 넘어 0~1 전체 범위로 반환될 수 있으므로';
check('코드 표기 안 물결표 원문 유지', ofType(real, 'inlineCode')[0]?.value === '0.01~0.99', JSON.stringify(ofType(real, 'inlineCode')));
check('같은 문장 일반 글자 범위도 그대로', text(real).includes('0~1 전체') && ofType(real, 'delete').length === 0);

// ② 치환이 막으려던 것 — 한 문단에 범위 둘이면 기본 설정은 그 사이를 취소선으로 만든다
const twoRanges = '기온 3~5도, 습도 40~60%, 지연 약 120~170밀리초';
check('범위 여러 개 — 취소선 없음', ofType(twoRanges, 'delete').length === 0);
check('범위 여러 개 — 글자 그대로', text(twoRanges) === twoRanges, text(twoRanges));
check('표 셀 범위 — 취소선 없음', ofType('| 항목 | 값 |\n|---|---|\n| 지연 | 약 120~170밀리초 |\n| 범위 | 0.01~0.99 |', 'delete').length === 0);

// ③ 의도한 취소선(`~~`)은 유지
check('~~두 개~~ 는 취소선', ofType('가격 ~~10,000원~~ 8,000원', 'delete').length === 1);

// ④ 코드 블록·굵게 안
check('코드 블록 안 물결표 원문', ofType('```\nseq 1~10\n```', 'code')[0]?.value === 'seq 1~10');
check('굵게 안 범위', text('**0~1 전체 범위**로') === '0~1 전체 범위로');

// ⑤ 렌더러가 엔티티 치환으로 되돌아가지 않았는지 — 같은 플러그인 목록을 쓰는지
const src = fs.readFileSync(new URL('../components/ChatMessage.tsx', import.meta.url), 'utf8');
check('ChatMessage 에 &#126; 치환 없음', !src.includes('&#126;'));
check('ChatMessage 가 CHAT_REMARK_PLUGINS 사용', /remarkPlugins=\{CHAT_REMARK_PLUGINS\}/.test(src));
// 말풍선 틀의 break-all 은 카드가 물려받아 영어 단어를 넘치지 않아도 중간에서 갈랐다(DEV_261219 §6) — 넘칠 때만 끊는 overflowWrap 만
check('말풍선에 word-break: break-all 없음(카드 영어 단어 갈림)', !/wordBreak:\s*'break-all'/.test(src) && /overflowWrap: 'anywhere', touchAction/.test(src));

console.log(`\n${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
