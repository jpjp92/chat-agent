'use client';

import dynamic from 'next/dynamic';
import ErrorBoundary, { AppErrorFallback } from '../components/ErrorBoundary';

// ssr: false — App 트리는 localStorage·document·AudioContext·canvas 등을 쓴다.
// 브라우저 전용 API 는 전부 이 페이지 경계에서 막는다.
const App = dynamic(() => import('../App'), { ssr: false });

/** `/` 와 `/c/[sessionId]` 가 같은 셸을 그린다 — 어느 대화인지는 App 이 주소에서 읽는다(lib/chat-route.ts). */
export default function AppShell() {
  return (
    <ErrorBoundary fallback={<AppErrorFallback />}>
      <App />
    </ErrorBoundary>
  );
}
