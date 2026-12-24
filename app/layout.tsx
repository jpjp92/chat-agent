import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  // 공유 이미지(app/opengraph-image.jpg) 같은 상대 주소의 기준 — 운영 주소는 하나다(REF_CICD 「도메인」)
  metadataBase: new URL('https://axvi.app'),
  title: 'AXVI Agent',
  description: 'AXVI Agent — Reasoning Beyond Conversation.',
  applicationName: 'AXVI Agent',
  openGraph: {
    title: 'AXVI Agent',
    description: 'Reasoning Beyond Conversation.',
    siteName: 'AXVI Agent',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Inter 폰트 */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap"
        />

        {/* FontAwesome */}
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/fontawesome.min.css"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/solid.min.css"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/regular.min.css"
          crossOrigin="anonymous"
        />

        {/* KaTeX */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css"
          crossOrigin="anonymous"
        />
      </head>
      <body className="text-slate-900 dark:text-[#e3e3e3] antialiased">
        {/* 다크 모드 초기화 — 페인트 전에 실행해 FOUC 방지 */}
        <Script id="theme-init" strategy="beforeInteractive">
          {`try{if(localStorage.theme==='dark'||(!('theme' in localStorage)&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}else{document.documentElement.classList.remove('dark')}}catch(_){}`}
        </Script>
        {/* process.env 를 확인하는 브라우저 패키지용 process 폴리필 */}
        <Script id="process-polyfill" strategy="beforeInteractive">
          {`window.process={env:{}};`}
        </Script>

        {children}
      </body>
    </html>
  );
}
