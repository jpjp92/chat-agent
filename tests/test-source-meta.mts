import assert from 'node:assert/strict';
import { getValidSources, isSafeHttpUrl, faviconDomain, faviconUrl, resolveSourceDisplay } from '../lib/source-meta';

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
assert.match(faviconUrl('developers.openai.com'), /domain=developers\.openai\.com/);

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

console.log('출처 메타·보안·발췌문 정제 회귀 통과');
