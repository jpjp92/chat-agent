import { NextRequest, NextResponse } from 'next/server';
import { BROWSER_UA } from '../../../server/browser-ua';
import { assertPublicUrl } from '../../../server/ssrf';
import { drugFetch, isDrugImageHost } from '../../../server/drug-image-hosts';
import { ImageTooLargeError, readCapped, sniffImageType } from '../../../lib/image-bytes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
    const url = req.nextUrl.searchParams.get('url');
    if (!url) return NextResponse.json({ error: 'Image URL is required' }, { status: 400 });

    try {
        // URL 자동 보정
        let repairedUrl = url;
        const secondHttpsIndex = url.indexOf('https://', 8);
        if (secondHttpsIndex > -1) {
            repairedUrl = url.substring(secondHttpsIndex);
        } else if (url.includes('pstatic.net')) {
            const pstaticMatch = url.match(/((?:fdb|d)bscthumb-phinf\.pstatic\.net\/[^?\s]+|dthumb-phinf\.pstatic\.net\/[^?\s]+)/i);
            if (pstaticMatch) {
                const candidate = 'https://' + pstaticMatch[1];
                try {
                    const originalUrlObj = new URL(url);
                    if (!originalUrlObj.hostname.includes('pstatic.net')) repairedUrl = candidate;
                } catch { repairedUrl = candidate; }
            }
        }

        let finalUrl = repairedUrl;
        if (url.includes('dthumb-phinf.pstatic.net') && url.includes('src=')) {
            try {
                const urlObj = new URL(url);
                const srcParam = urlObj.searchParams.get('src');
                if (srcParam) finalUrl = decodeURIComponent(srcParam.replace(/^"|"$/g, ''));
            } catch {}
        }

        const targetUrl = new URL(finalUrl);
        // 내부 주소 차단 — 리다이렉트 대상까지 safeFetch 가 hop 마다 다시 검사한다(server/ssrf.ts).
        try { await assertPublicUrl(targetUrl); }
        catch { return NextResponse.json({ error: 'URL not allowed' }, { status: 400 }); }
        // <img src> 로 불려 토큰을 붙일 수 없다 → 인증 대신 약품 이미지 호스트로 묶어 오픈 프록시를 닫는다.
        // `?src=` 를 푼 **최종 URL** 로 검사한다 — 처음 URL 만 보면 src 로 아무 호스트나 우회된다.
        if (!isDrugImageHost(targetUrl)) {
            console.error('[proxy-image] host not allowed:', targetUrl.hostname);
            return NextResponse.json({ error: 'Host not allowed' }, { status: 403 });
        }

        let referer = targetUrl.origin + '/';
        if (targetUrl.hostname.includes('pstatic.net') || targetUrl.hostname.includes('naver.com')) {
            referer = 'https://terms.naver.com/';
        } else if (targetUrl.hostname.includes('connectdi.com')) {
            referer = 'https://www.connectdi.com/';
        } else if (targetUrl.hostname.includes('nedrug.mfds.go.kr')) {
            referer = 'https://nedrug.mfds.go.kr/';
        }

        // 10초 상한이 본문 읽기까지 덮게 타이머는 읽은 뒤에 푼다 — 헤더만 빨리 주고 본문을 끄는 상류에 함수가 묶이지 않게
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        let bytes: Uint8Array;
        try {
            // 리다이렉트 뒤 최종 호스트도 약품 허용 목록이어야 한다(drugFetch)
            const response = await drugFetch(finalUrl, {
                signal: controller.signal,
                headers: {
                    Referer: referer,
                    'User-Agent': BROWSER_UA,
                },
            });
            if (!response.ok) {
                await response.body?.cancel().catch(() => {});
                return NextResponse.json({ error: 'Failed to fetch external image' }, { status: response.status });
            }
            bytes = await readCapped(response);
        } finally {
            clearTimeout(timeout);
        }

        // 형식은 바이트로 정하고 Content-Type 도 그것으로 다시 쓴다 — 상류가 image/svg+xml·text/html 을 주면
        // 우리 도메인에서 스크립트가 도는 문서가 된다(PLAN_SECURITY_CACHE_261204 §3 A)
        const contentType = sniffImageType(bytes);
        if (!contentType) {
            return NextResponse.json({ error: 'URL did not return an image' }, { status: 422 });
        }

        return new Response(bytes as BodyInit, {
            headers: {
                'Content-Type': contentType,
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'public, max-age=86400, s-maxage=86400',
            },
        });
    } catch (error: any) {
        if (error instanceof ImageTooLargeError) return NextResponse.json({ error: 'Image too large' }, { status: 413 });
        if (/redirected outside/.test(String(error?.message))) return NextResponse.json({ error: 'Host not allowed' }, { status: 403 });
        console.error('[Proxy] Error:', error.message);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
