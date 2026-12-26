import type { GroundingSource, Language } from '../types';
import { GROUNDING_REDIRECT, GROUNDING_REDIRECT_PATTERN } from './grounding-redirect';
import { resolveSourceDisplay } from './source-meta';
import { splitMessageParts, type MessagePart } from './message-parts';
import { blockFenceRegex, INCOMPLETE_BLOCK_RE } from './chat-blocks';
import { MARKER_GROUP, markerNumbers } from './marker-group';
import { COND_LABEL, type WeatherConditionCode } from './weather-labels';

/**
 * 답 복사 — 본문과 번호별 출처 목록만. 원문을 그대로 복사하면 카드 데이터(JSON)와 수백 자짜리 구글 경유 주소가 섞인다.
 * 마크다운(표·굵게·수식)은 그대로 둔다. 카드뿐인 답(병원·법령·날씨…)은 빈 내용이 되지 않게 카드를 글로 옮긴다.
 */
const SOURCES_LABEL: Record<Language, string> = { ko: '출처', en: 'Sources', es: 'Fuentes', fr: 'Sources' };
// 코드·수식 안의 대괄호는 인용이 아니다
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`|\$\$[\s\S]*?(?:\$\$|$))/;
const CITE_LINK = /\[(\d{1,3})\]\((https?:\/\/[^)\s]+)\)/g;
const PAPER_MARK = new RegExp(`${MARKER_GROUP}(?![(:])`, 'g');
const REDIRECT_LINK = new RegExp(String.raw`\[([^[\]\n]{1,300})\]\(https?://${GROUNDING_REDIRECT_PATTERN}[^)\s]+\)`, 'g');

const refLine = (n: number, source: GroundingSource): string => {
    const { title, domain, showDomain, safeUri } = resolveSourceDisplay(source);
    // 실제 주소를 못 구한 Gemini 출처는 도메인까지만 — 경유 주소는 길고 한 달이면 끊긴다
    const url = safeUri && !safeUri.includes(GROUNDING_REDIRECT) ? safeUri : showDomain ? domain : '';
    return [`[${n}] ${title}`, source.isPaper ? source.siteName : '', url].filter(Boolean).join(' — ');
};

const str = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const list = (v: unknown) => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') as Record<string, unknown>[] : [];
const join = (sep: string, ...v: unknown[]) => v.map(str).filter(Boolean).join(sep);

const cardText = ({ type, data }: MessagePart, language: Language): string => {
    if (!data || typeof data !== 'object') return '';
    const places = list(data.hospitals ?? data.pharmacies ?? data.vets);
    if (places.length) return places.map(p => `- ${join(' · ', p.name, p.address, p.phone, p.hours_today)}`).join('\n');
    if (type === 'law') {
        const articles = list(data.articles);
        return articles.length
            ? [join(' ', data.law?.name), ...articles.map(a => join('\n', a.text) || join(' ', a.number, a.title)), join('', data.law?.sourceUrl)].filter(Boolean).join('\n\n')
            : list(data.laws).map(l => `- ${join(' · ', l.name, l.type, l.department)}`).join('\n') || join('\n', data.notice);
    }
    if (type === 'weather' && data.current) {
        const cond = (c: unknown) => COND_LABEL[c as WeatherConditionCode]?.[language] ?? '';
        return [join(' · ', data.location?.name, `${str(data.current.temp)}°C`, cond(data.current.condition)),
            ...list(data.daily).map(d => `- ${join(' · ', d.date, cond(d.condition), `${str(d.minTemp)}~${str(d.maxTemp)}°C`)}`)].join('\n');
    }
    return join(' · ', data.title ?? data.name ?? data.region ?? data.query, data.smiles, data.notice);
};

export const answerCopyText = (content: string, webSources: readonly GroundingSource[], paperCites: readonly GroundingSource[], language: Language): string => {
    const refs = new Map<string, [number, GroundingSource]>();
    const add = (n: number, source: GroundingSource) => { refs.set(`${n} ${source.uri}`, [n, source]); };
    const prose = content.replace(blockFenceRegex(), '\n\n').split(INCOMPLETE_BLOCK_RE)[0];
    const text = prose.split(CODE).map((seg, i) => {
        if (i % 2) return seg;
        for (const m of seg.matchAll(PAPER_MARK)) {
            const cites = (markerNumbers(m[1], seg.slice(Math.max(0, m.index - 20), m.index)) ?? []).map(n => paperCites.find(p => p.citationNumber === n));
            // 카드에 없는 번호가 섞인 묶음은 화면에서도 인용이 아니다(linkPaperMarkers)
            if (cites.every(Boolean)) for (const c of cites) add(c!.citationNumber!, c!);
        }
        return seg.replace(CITE_LINK, (_, n: string, uri: string) => {
            add(Number(n), [...webSources, ...paperCites].find(s => s.uri === uri) ?? { title: '', uri });
            return `[${n}]`;
        }).replace(REDIRECT_LINK, '$1');
    }).join('').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) return splitMessageParts(content, false).map(p => p.type === 'text' ? '' : cardText(p, language)).filter(Boolean).join('\n\n');
    if (!refs.size) return text;
    return `${text}\n\n${SOURCES_LABEL[language] ?? SOURCES_LABEL.ko}\n${[...refs.values()].sort((a, b) => a[0] - b[0]).map(([n, s]) => refLine(n, s)).join('\n')}`;
};
