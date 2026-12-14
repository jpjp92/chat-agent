import { notFound } from 'next/navigation';
import HomePreview from './HomePreview';

export default function Page() {
    if (process.env.NODE_ENV === 'production') notFound();
    return <HomePreview />;
}
