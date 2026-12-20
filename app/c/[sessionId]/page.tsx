import type { Metadata } from 'next';
import AppShell from '../../AppShell';

// 대화 주소는 본인만 열린다(RLS) — 검색에 남을 내용이 없고, 주소 자체도 색인되지 않게
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ChatPage() {
  return <AppShell />;
}
