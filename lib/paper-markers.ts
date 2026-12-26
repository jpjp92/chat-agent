import type { GroundingSource } from '../types';
import { decodeHtmlEntities } from './html-entities';
import { MARKER_GROUP, markerNumbers } from './marker-group';

/**
 * 본문의 논문 번호 `[n]`(= 카드의 n번째 논문)을 웹 출처와 같은 인용 칩으로 — 한 답에 `[1]` 글자와 칩이 섞여 보였다.
 * 저장된 답은 맨 번호 그대로 두고 화면에서만 바꾼다(서버의 번호 계약·옛 대화가 그대로 쓰인다).
 */
type PaperLike = { title?: unknown; url?: unknown; summary?: unknown; journal?: unknown; year?: unknown };

/** 논문 목록 → 번호 붙은 출처. 순서가 곧 번호라 주소가 없는 논문은 자리만 비운다. */
export const paperCitations = (papers: unknown): GroundingSource[] =>
    (Array.isArray(papers) ? papers as PaperLike[] : []).flatMap((p, i) => typeof p?.url === 'string' && /^https?:\/\//.test(p.url)
        ? [{ title: decodeHtmlEntities(String(p.title ?? '')), uri: p.url, citationNumber: i + 1, isPaper: true, siteName: [p.journal, p.year].filter(v => typeof v === 'string' && v).map(v => decodeHtmlEntities(v as string)).join(' · ') || undefined, ...(typeof p.summary === 'string' && p.summary ? { snippet: decodeHtmlEntities(p.summary) } : {}) }]
        : []);

/** 답 안의 논문 카드 원문(JSON) — 카드가 다 왔을 때만. 문자열이라 메모 키로 쓴다. */
export const paperCardJson = (content: string): string => content.match(/```json\s*:\s*paper\s*\n([\s\S]*?)\n```/i)?.[1] ?? '';

// 코드·수식 안의 대괄호는 인용이 아니다
const SKIP = /(```[\s\S]*?(?:```|$)|`[^`\n]*`|\$\$[\s\S]*?(?:\$\$|$))/;
const MARKER = new RegExp(`${MARKER_GROUP}(?![(:])`, 'g');

/** `[2]`·`[1, 3]`·`[2–4]` → 번호마다 링크. 목록에 없는 번호가 섞이면 그 묶음은 글자 그대로 둔다. */
export const linkPaperMarkers = (text: string, cites: readonly GroundingSource[]): string => {
    if (!cites.length) return text;
    const uri = new Map(cites.map(c => [c.citationNumber, c.uri]));
    return text.split(SKIP).map((seg, i) => i % 2 ? seg : seg.replace(MARKER, (whole, group: string, at: number) => {
        const nums = markerNumbers(group, seg.slice(Math.max(0, at - 20), at));
        return nums?.every(n => uri.has(n)) ? nums.map(n => `[${n}](${uri.get(n)})`).join('') : whole;
    })).join('');
};
