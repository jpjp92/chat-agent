import type { MetadataRoute } from 'next';

/**
 * 웹 앱 manifest — 안드로이드 "홈 화면에 추가" 아이콘·이름. 없으면 런처가 파비콘을 흰 바탕에 작게 넣는다.
 * display 는 browser: standalone 은 카카오 로그인(다른 페이지로 갔다 오는 방식)이 앱 밖 브라우저로 튀고
 * iOS 키보드 보정(12-18)도 다시 봐야 해서, PWA 전환은 따로 시험한 뒤에.
 * `any` 512px 은 SVG 원본이 오면 — 256 PNG 를 키우면 흐리다(REF_Brand §3).
 */
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'AXVI Agent',
        short_name: 'AXVI',
        description: 'AXVI Agent — Reasoning Beyond Conversation.',
        start_url: '/',
        display: 'browser',
        background_color: '#060738',
        theme_color: '#0F1029',
        icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            // 런처가 원·물방울 등으로 잘라도 심볼이 남게 심볼을 폭 65% 로 둔 버전
            { src: '/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
            { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
    };
}
