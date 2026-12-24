/**
 * Gemini 출처의 실제 주소·페이지 제목(server/source-page-meta.ts)과 늦게 오는 출처 스트림. 네트워크는 가짜.
 * 실행: npx tsx --tsconfig tests/tsconfig.probe.json tests/test-source-page-meta.mts
 */
import { readFileSync } from 'node:fs';
import { fetchPageMeta, fillPageMeta, needsPageMeta, pageTitleOf, titleLookupOf } from '../server/source-page-meta';
import { faviconDomain, resolveSourceDisplay, sourceHref } from '../lib/source-meta';

let fail = 0;
const alive = setInterval(() => {}, 1000); // AbortSignal.timeout 은 프로세스를 붙잡지 않는다
const check = (name: string, ok: boolean, detail?: unknown) => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` → ${JSON.stringify(detail)}`}`); if (!ok) fail++; };
const R = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';
const src = (id: string, n?: number) => ({ uri: R + id, title: 'a.com', ...(n ? { citationNumber: n } : {}) });
const html = (body: string | Uint8Array<ArrayBuffer>, type = 'text/html; charset=utf-8', status = 200) => new Response(body, { status, headers: { 'content-type': type } });

// 1. 제목 고르기
check('og:title 먼저, 속성 순서가 바뀌어도', pageTitleOf('<meta content="기사 제목" property="og:title"><title>기사 제목 - 신문</title>') === '기사 제목');
check('og 가 없으면 title', pageTitleOf('<title>\n A &amp; B </title>') === 'A & B');
check('두 번 감싼 엔티티', pageTitleOf('<title>Japan&amp;#8217;s</title>') === 'Japan’s');
check('확인·차단·오류 화면 제목은 버린다', ['Just a moment...', 'Un attimo…', '브라우저 확인 중 - reCAPTCHA', 'Access Denied', '404 Not Found'].every(t => pageTitleOf(`<title>${t}</title>`) === undefined));
check('정상 제목은 걸리지 않는다', ['Robotics in 2026', '401(k) plans', '500 Days of Summer', 'Error analysis in medicine', 'Verify a claim'].every(t => pageTitleOf(`<title>${t}</title>`) === t));
check('도메인뿐이면 버린다', pageTitleOf('<title>www.a.com</title>', 'a.com') === undefined);
check('긴 제목은 200자', pageTitleOf(`<title>${'가'.repeat(500)}</title>`)?.length === 200);

// 2. 공식 조회 — 호스트가 정확히 맞을 때만
check('YouTube·PubMed·PMC', [titleLookupOf('https://www.youtube.com/watch?v=x')?.url.includes('oembed'), titleLookupOf('https://pubmed.ncbi.nlm.nih.gov/39753110/')?.url.includes('db=pubmed&id=39753110'), titleLookupOf('https://pmc.ncbi.nlm.nih.gov/articles/PMC12095070/')?.url.includes('db=pmc&id=12095070')].every(Boolean));
check('비슷한 이름은 아니다', titleLookupOf('https://youtube.com.evil.example/x') === null);

// 3. 가져오기
const realFetch = globalThis.fetch;
const pages: Record<string, () => Promise<Response>> = {
    'https://site.example/ok': async () => html('<head><title>좋은 글</title></head>'),
    'https://site.example/403': async () => html('<title>Forbidden</title>', undefined, 403),
    'https://site.example/pdf': async () => html('%PDF', 'application/pdf'),
    'https://site.example/euckr': async () => html(new Uint8Array([...Buffer.from('<meta charset="euc-kr"><title>'), 0xb0, 0xa1, 0xb3, 0xaa, ...Buffer.from('</title></head>')]), 'text/html'),
    'https://site.example/throw': async () => { throw new Error('blocked host'); },
};
const go: Record<string, string> = { ok: 'https://site.example/ok', f: 'https://site.example/403', pdf: 'https://site.example/pdf', kr: 'https://site.example/euckr', thr: 'https://site.example/throw', js: 'javascript:alert(1)' };
let hops = 0;
globalThis.fetch = (async (u: string) => { hops++; const to = go[String(u).slice(R.length)]; return new Response(null, { status: to ? 302 : 404, headers: to ? { location: to } : {} }); }) as typeof fetch;
const fetchPage = async (u: string) => pages[u]();
check('인용된 Gemini 경유 주소만 대상', needsPageMeta(src('ok', 1)) && !needsPageMeta(src('ok')) && !needsPageMeta({ uri: 'https://a.com', citationNumber: 1 }) && !needsPageMeta({ ...src('ok', 1), pageUrl: 'https://x' }));
const got = await fetchPageMeta([src('ok', 1), src('ok', 2), src('f', 3), src('pdf', 4), src('kr', 5), src('thr', 6), src('js', 7), src('gone', 8), src('ok')], { fetchPage });
check('같은 주소는 한 번만 조회', hops === 7, hops);
check('제목과 실제 주소', got.get(R + 'ok')?.pageTitle === '좋은 글' && got.get(R + 'ok')?.pageUrl === go.ok);
check('막힌 페이지·PDF·차단 주소도 실제 주소는 남는다', ['f', 'pdf', 'thr'].every(k => got.get(R + k)?.pageUrl === go[k] && !got.get(R + k)?.pageTitle));
check('euc-kr', got.get(R + 'kr')?.pageTitle === '가나', got.get(R + 'kr'));
check('http 가 아닌 주소·끊긴 링크는 비움', !got.has(R + 'js') && !got.has(R + 'gone'));
let active = 0, peak = 0;
globalThis.fetch = (async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 20)); active--; return new Response(null, { status: 404 }); }) as typeof fetch;
await fetchPageMeta(Array.from({ length: 20 }, (_, i) => src(`n${i}`, i + 1)));
check('동시에 6개까지', peak === 6, peak);
globalThis.fetch = ((_: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abort'))))) as typeof fetch;
const t1 = Date.now();
await fetchPageMeta([src('slow', 1)], { totalMs: 150 });
check('전체 시간 상한', Date.now() - t1 < 1000);
globalThis.fetch = realFetch;

// 4. 채우기 — 화면 먼저, 저장, 실패는 조용히
{
    const log: string[] = []; const realLog = console.log, realWarn = console.warn; console.log = console.warn = () => {};
    let rows: { uri: string; title?: string; pageTitle?: string }[] = [];
    const meta = new Map([[R + 'ok', { pageUrl: go.ok, pageTitle: '좋은 글' }]]);
    const run = (over: object = {}) => fillPageMeta({ sources: [src('ok', 1), src('f', 2)], traceId: 't', send: () => { log.push('send'); }, save: async s => { log.push('save'); rows = s; return { error: null }; }, fetchMeta: async () => meta, ...over });
    await run();
    const order = log.join();
    await run({ fetchMeta: async () => new Map() });
    const quiet = log.length;
    const threw = await run({ save: async () => { throw new Error('db'); } }).then(() => false, () => true);
    console.log = realLog; console.warn = realWarn;
    check('화면에 먼저, 그다음 저장', order === 'send,save');
    check('uri·title 은 그대로, 두 칸만 더한다', rows[0].uri === R + 'ok' && rows[0].title === 'a.com' && rows[0].pageTitle === '좋은 글' && rows[1].pageTitle === undefined && rows.length === 2);
    check('채운 게 없으면 저장하지 않는다', quiet === 2);
    check('저장 실패도 밖으로 던지지 않는다', !threw);
}

// 5. 화면
const filled = { ...src('ok', 1), pageUrl: 'https://news.b.com/1', pageTitle: '좋은 글' };
const shown = resolveSourceDisplay(filled);
check('제목·도메인·여는 주소는 실제 페이지 것', shown.title === '좋은 글' && shown.domain === 'news.b.com' && shown.safeUri === filled.pageUrl && shown.showDomain);
check('안 채워진 출처는 전과 같다', sourceHref(src('ok', 1)) === R + 'ok' && faviconDomain(src('ok', 1)) === 'a.com');
check('위험한 pageUrl 은 쓰지 않는다', sourceHref({ uri: 'https://a.com', pageUrl: 'javascript:1' }) === 'https://a.com');

// 6. 클라이언트 — `done` 에서 끝나고 제목은 뒤에서 받는다(입력칸이 제목을 기다리지 않는다)
{
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x';
    const { streamChatResponse } = await import('../services/geminiService');
    const { getSupabaseClient } = await import('../lib/supabase/client');
    getSupabaseClient().auth.getSession = (async () => ({ data: { session: { access_token: 't' } }, error: null })) as unknown as ReturnType<typeof getSupabaseClient>['auth']['getSession'];
    const enc = new TextEncoder(); let sent: { lateSources?: boolean } = {};
    globalThis.fetch = (async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response(new ReadableStream({ async start(c) {
        const ev = (d: object) => c.enqueue(enc.encode(`data: ${JSON.stringify(d)}\n\n`));
        ev({ text: '답' }); ev({ done: true }); await new Promise(r => setTimeout(r, 300)); ev({ sourceMeta: { u: { pageTitle: 'T' } } }); c.close();
    } }), { headers: { 'content-type': 'text/event-stream' } }); }) as typeof fetch;
    let late: unknown = null, cut = false; const at = Date.now();
    const args = ['q', [], () => {}, 'ko', undefined, undefined, 'text', undefined, undefined, undefined, 'gpt-6-luna', () => { cut = true; }, undefined, undefined, undefined, undefined, undefined, undefined, (m: unknown) => { late = m; }] as unknown as Parameters<typeof streamChatResponse>;
    await streamChatResponse(...args);
    const ms = Date.now() - at;
    check('done 에서 바로 끝난다', ms < 250 && late === null && !cut, { ms, late, cut });
    await new Promise(r => setTimeout(r, 400));
    check('제목은 뒤늦게 온다', JSON.stringify(late) === '{"u":{"pageTitle":"T"}}', late);
    check('늦은 출처를 받는다고 서버에 알린다', sent.lateSources === true);
    globalThis.fetch = realFetch;
}

// 7. 배선
const route = readFileSync(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
check('🔴 옛 탭은 스트림을 붙잡지 않는다', /if \(lateSources === true\) await job;/.test(route) && /if \(lateSources === true\) sendEvent\(\{ sourceMeta \}\)/.test(route));
check('답 저장·done 뒤에 시작', route.indexOf('sendEvent({ done: true });\n\n        // Gemini') < route.indexOf('pageMetaJob = fillPageMeta') && route.includes('sendEvent({ done: true });\n\n        // Gemini'));
check('사용자 페이지 요청은 SSRF 방어를 거친다', /fetchPage = safeFetch/.test(readFileSync(new URL('../server/source-page-meta.ts', import.meta.url), 'utf8')));

clearInterval(alive);
console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과');
process.exit(fail ? 1 : 0);
