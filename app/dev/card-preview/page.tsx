import { notFound } from 'next/navigation';
import CardPreview from './CardPreview';

// dev 전용 — json 블록이 든 답을 ChatMessage 로 그려 카드 폭·모바일 높이를 본문 길이·테마별로 확인한다(PLAN_CARD_PREVIEW_SHOTS_261211). 프로덕션 빌드에서는 404
export default function Page() {
    if (process.env.NODE_ENV === 'production') notFound();
    return <CardPreview />;
}
