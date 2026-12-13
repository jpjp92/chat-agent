/**
 * 이미지 프록시·URL 본문 캐시·응답 캐시 헤더 보안 하니스 — `npx tsx tests/test-security-cache.mts`
 *
 * PLAN_SECURITY_CACHE_261204 §3 A~C: 프록시는 바이트로 형식을 정하고(SVG·HTML 거부) 10MB·10초 상한, 리다이렉트 뒤 최종 호스트도
 * 허용 목록 · fetch-url 공유 캐시는 토큰·서명·계정이 붙은 URL 을 읽지도 쓰지도 않음 · 인증 API 응답은 private, no-store.
 * 네트워크 호출 없음.
 */
import { readFileSync } from 'node:fs';
import { ImageTooLargeError, readCapped, sniffImageType } from '../lib/image-bytes';
import { isShareableCacheUrl } from '../lib/url-cache-policy';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const bytes = (...v: number[]) => new Uint8Array(v);
const text = (s: string) => new TextEncoder().encode(s);

// A-1. 형식은 바이트로
check('JPEG', sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0)) === 'image/jpeg');
check('PNG', sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)) === 'image/png');
check('GIF', sniffImageType(text('GIF89a....')) === 'image/gif');
check('WebP', sniffImageType(text('RIFF\0\0\0\0WEBPVP8 ')) === 'image/webp');
check('SVG 거부', sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')) === null);
check('HTML 위장 거부', sniffImageType(text('<!doctype html><script>x</script>')) === null);
check('빈 본문 거부', sniffImageType(bytes()) === null);

// A-2. 크기 상한
const big = async (res: Response, max: number) => { try { await readCapped(res, max); return 'read'; } catch (e) { return e instanceof ImageTooLargeError ? 'too-large' : String(e); } };
check('Content-Length 가 넘으면 읽지 않음', await big(new Response(bytes(1, 2, 3), { headers: { 'content-length': '999' } }), 10) === 'too-large');
const stream = new ReadableStream({ start(c) { for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(4)); c.close(); } });
check('길이 헤더 없이 스트림이 넘으면 끊음', await big(new Response(stream), 10) === 'too-large');
const ok = await readCapped(new Response(bytes(0xff, 0xd8, 0xff, 1)), 10);
check('상한 안이면 그대로', ok.length === 4 && ok[0] === 0xff);

// A-3. 프록시 배선
const proxy = read('app/api/proxy-image/route.ts');
check('프록시: drugFetch(리다이렉트 최종 호스트 검사)', /await drugFetch\(finalUrl/.test(proxy) && !/safeFetch\(/.test(proxy));
check('프록시: 상류 Content-Type 안 씀, 바이트 판별로 다시 씀', /const contentType = sniffImageType\(bytes\)/.test(proxy) && !/headers\.get\('content-type'\)/.test(proxy));
check('프록시: 10초 타이머가 본문 읽기 뒤에 풀림', /bytes = await readCapped\(response\);\s*\} finally \{\s*clearTimeout\(timeout\);/.test(proxy));
check('프록시: nosniff·크기 초과 413', /'X-Content-Type-Options': 'nosniff'/.test(proxy) && /ImageTooLargeError\) return NextResponse\.json\(\{ error: 'Image too large' \}, \{ status: 413 \}\)/.test(proxy));
const sync = read('app/api/sync-drug-image/route.ts');
check('sync-drug-image: 공용 drugFetch·readCapped(arrayBuffer 통째 읽기 없음)', /from '..\/..\/..\/server\/drug-image-hosts'/.test(sync) && !/async function drugFetch/.test(sync) && !/\.arrayBuffer\(\)/.test(sync));

// B. 공유 캐시 적격성
for (const [u, want] of [
    ['https://example.com/article?id=3', true],
    ['https://example.com/a#frag', true],
    ['https://docs.example.com/file?token=abc', false],
    ['https://s3.amazonaws.com/b/k?X-Amz-Signature=abc&X-Amz-Credential=x', false],
    ['https://storage.googleapis.com/b/o?X-Goog-Signature=abc', false],
    ['https://cdn.example.com/v?Expires=1&Signature=abc', false],
    ['https://user:pass@example.com/', false],
    ['https://example.com/cb?code=xyz', false],
    ['not a url', false],
] as const) check(`캐시 적격 ${u} → ${want}`, isShareableCacheUrl(u) === want);
const fu = read('app/api/fetch-url/route.ts');
check('fetch-url: 부적격이면 키 없음(읽기·쓰기 둘 다 건너뜀)', /const cacheKey = isShareableCacheUrl\(targetUrl\) \? normalizeKey\(targetUrl\) : null;/.test(fu) && /getCached = async \(key: string \| null\)[\s\S]{0,60}if \(!key\) return null;/.test(fu) && /setCached = async \(key: string \| null[\s\S]{0,80}if \(!key\) return;/.test(fu));
check('fetch-url: 만료 행 가끔 정리', /\.delete\(\)\.lt\('fetched_at', cutoff\)/.test(fu));

// C. 캐시 헤더
const cfg = read('next.config.ts');
check('next.config: /api/* private, no-store(프록시·지도 키 제외)', /source: '\/api\/\(\(\?!proxy-image\|map-key\)\.\*\)'/.test(cfg) && /value: 'private, no-store'/.test(cfg));
check('chat SSE·speech 도 private, no-store', /'Cache-Control': 'private, no-store'/.test(read('app/api/chat/route.ts')) && /'Cache-Control': 'private, no-store'/.test(read('app/api/speech/route.ts')));

// D. 오류 응답에 내부 원문을 싣지 않는다(설정 이름·상류 응답 조각·파서 내부)
const st = read('app/api/showtimes/route.ts'), pd = read('app/api/parse-document/route.ts');
check('showtimes: 예외 원문은 로그에만, 응답은 짧은 문구', !/error: e\?\.message/.test(st) && /error: '잠시 후 다시 시도해 주세요'/.test(st));
check('parse-document: 저장소·예외 원문을 응답에 넣지 않음', !/Storage download failed: \$\{/.test(pd) && !/error: err\?\.message/.test(pd));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
