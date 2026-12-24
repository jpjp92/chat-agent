import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getValidSources, isSafeHttpUrl, faviconDomain, resolveSourceDisplay, sourceBadge, SOURCE_BADGE_TONES } from '../lib/source-meta';

// 1. 안전한 HTTP(S) URL 판별
assert.equal(isSafeHttpUrl('https://developers.openai.com/api/docs/models'), true);
assert.equal(isSafeHttpUrl('http://example.com/path'), true);
assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
assert.equal(isSafeHttpUrl('data:text/html,<h1>x</h1>'), false);
assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
assert.equal(isSafeHttpUrl('not a url'), false);

// 2. Gemini vertexaisearch 리다이렉트 도메인 보정
assert.equal(
  faviconDomain({
    title: 'chosun.com',
    uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/ABC123',
  }),
  'chosun.com',
);
assert.equal(
  faviconDomain({
    title: 'Models | OpenAI Developers',
    uri: 'https://developers.openai.com/api/docs/models',
  }),
  'developers.openai.com',
);

// 2-1. 출처 아이콘 = 이니셜 + 고정 색 — 외부 파비콘 요청 없음(PLAN_IMPROVEMENT_ORDER_261218 §2-1)
assert.equal(sourceBadge('news.naver.com')?.letter, 'N');
assert.equal(sourceBadge('www.bbc.co.uk')?.letter, 'B');
assert.equal(sourceBadge('snu.ac.kr')?.letter, 'S');
assert.equal(sourceBadge('ko.wikipedia.org')?.letter, 'W');
assert.equal(sourceBadge('connectdi.com')?.letter, 'C');
assert.equal(sourceBadge('123rf.com')?.letter, '1');
assert.equal(sourceBadge('news.naver.com')?.tone, sourceBadge('m.naver.com')?.tone, '같은 사이트 하위 도메인은 같은 색');
assert.equal(sourceBadge(''), null);
assert.equal(sourceBadge('localhost'), null);
assert.equal(sourceBadge('xn--3e0b707e.kr'), null, '퓨니코드는 지구본');
const tones = new Set(['a.com', 'b.com', 'chosun.com', 'yna.co.kr', 'nature.com', 'nih.gov', 'who.int', 'naver.com', 'kma.go.kr', 'openai.com']
  .map(d => sourceBadge(d)!.tone));
assert.ok(tones.size >= 4 && [...tones].every(t => t >= 0 && t < SOURCE_BADGE_TONES), `색이 고루 갈린다: ${[...tones]}`);
// 화면 쪽 색 표 길이 = 색 개수, 코드 어디에도 구글 파비콘 서비스 없음
const bar = readFileSync(new URL('../components/SourceBar.tsx', import.meta.url), 'utf8');
const toneTable = bar.match(/const BADGE_TONES = \[([\s\S]*?)\];/)?.[1] ?? '';
assert.equal((toneTable.match(/'bg-[a-z]+-\d+'/g) ?? []).length, SOURCE_BADGE_TONES);
for (const f of ['../components/SourceBar.tsx', '../components/ChatMessage.tsx', '../components/SourcePreviewSheet.tsx',
  '../components/SourcePreviewPopover.tsx', '../lib/source-meta.ts']) {
  assert.ok(!/s2\/favicons/.test(readFileSync(new URL(f, import.meta.url), 'utf8')), `${f} 에 구글 파비콘 요청`);
}

// 3. 표시 메타: 제목 = 도메인 중복 숨김(Gemini), www 무시
const geminiMeta = resolveSourceDisplay({
  title: 'chosun.com',
  uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/ABC123',
});
assert.equal(geminiMeta.domain, 'chosun.com');
assert.equal(geminiMeta.title, 'chosun.com');
assert.equal(geminiMeta.showDomain, false);
assert.equal(geminiMeta.snippet, null);
assert.equal(geminiMeta.safeUri, 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/ABC123');

const wwwMeta = resolveSourceDisplay({
  title: 'example.com',
  uri: 'https://www.example.com/news',
});
assert.equal(wwwMeta.showDomain, false);

// 4. OpenAI 스타일 + 발췌문 정제(HTML 태그·공백·제목 중복 제거·200자 상한)
const openaiMeta = resolveSourceDisplay({
  title: 'Models | OpenAI Developers',
  uri: 'https://developers.openai.com/api/docs/models',
  snippet: 'Models | OpenAI Developers — <p>If you are not sure where to start,&nbsp;  use GPT-6.3 Astra.</p>',
});
assert.equal(openaiMeta.showDomain, true);
assert.equal(openaiMeta.snippet, 'If you are not sure where to start, use GPT-6.3 Astra.');

const longSnippet = resolveSourceDisplay({
  title: 'Long Article',
  uri: 'https://example.org/long',
  snippet: '가'.repeat(260),
});
assert.ok(longSnippet.snippet && longSnippet.snippet.length <= 200 && longSnippet.snippet.endsWith('…'));

// 5. 위험 스킴은 safeUri = null
const unsafeMeta = resolveSourceDisplay({
  title: 'XSS',
  uri: 'javascript:alert(1)',
});
assert.equal(unsafeMeta.safeUri, null);


const originalSources = [
  { title: 'first', uri: 'https://example.com/one', citationNumber: 3 },
  { title: 'unsafe', uri: 'javascript:alert(1)', citationNumber: 4 },
  { title: 'second', uri: 'https://example.com/two', citationNumber: 7 },
];
assert.deepEqual(getValidSources(originalSources).map(s => s.citationNumber), [3, 7]);
assert.equal(originalSources.length, 3);
assert.deepEqual(getValidSources(), []);

// 6. getValidSources: DB null·undefined·비정상 원소에서도 크래시 없이 빈 배열/유효 항목만 반환
assert.deepEqual(getValidSources(null), []);
assert.deepEqual(getValidSources(undefined), []);
assert.equal(getValidSources([null as unknown as any, { title: 'ok', uri: 'https://example.com' }]).length, 1);

// line-clamp 는 display: -webkit-box 로 돈다 — `block` 이 같이 있으면 덮여 줄 수 제한이 풀린다(12-24 제목 3줄)
for (const f of ['SourcePreviewList', 'SourcePreviewPopover', 'SourcePreviewSheet', 'SourceBar']) {
  const src = readFileSync(new URL(`../components/${f}.tsx`, import.meta.url), 'utf8');
  for (const cls of src.match(/(["`])[^"`\n]*line-clamp-\d[^"`\n]*\1/g) ?? []) assert.ok(!/(^|[\s"`])block(?=[\s"`])/.test(cls), `${f}: line-clamp 와 block 을 같이 쓰지 않는다 → ${cls.slice(0, 80)}`);
}

console.log('출처 메타·보안·발췌문 정제 회귀 통과');
