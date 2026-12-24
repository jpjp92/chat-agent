import React from 'react';
import type { GroundingSource, Language } from '../types';
import { resolveSourceDisplay } from '../lib/source-meta';
import { CHIP, PAPER_ICON, PAPER_TONE, WEB_TONE } from './chat-message/PaperNumber';

const T = {
  ko: { related: (n: number) => `관련 출처 ${n}개`, paper: '논문', web: '웹', all: (n: number) => `답변 전체 출처 ${n}개 보기`, allWeb: (n: number) => `답변 웹 출처 ${n}개 보기` },
  en: { related: (n: number) => `${n} related sources`, paper: 'Papers', web: 'Web', all: (n: number) => `All ${n} sources in this answer`, allWeb: (n: number) => `All ${n} web sources in this answer` },
  es: { related: (n: number) => `${n} fuentes relacionadas`, paper: 'Artículos', web: 'Web', all: (n: number) => `Las ${n} fuentes de la respuesta`, allWeb: (n: number) => `Las ${n} fuentes web de la respuesta` },
  fr: { related: (n: number) => `${n} sources liées`, paper: 'Articles', web: 'Web', all: (n: number) => `Les ${n} sources de la réponse`, allWeb: (n: number) => `Les ${n} sources web de la réponse` },
};

/** 묶음 제목 — "관련 출처 3개" 는 그 문장의 출처다. 답변 전체 출처와 헷갈리지 않게 말을 나눈다 */
export const relatedTitle = (language: Language, n: number) => (T[language] ?? T.ko).related(n);
export const allSourcesLabel = (language: Language, n: number, webOnly: boolean) => { const t = T[language] ?? T.ko; return webOnly ? t.allWeb(n) : t.all(n); };
/** "논문 1 · 웹 2" — 한 종류뿐이면 제목의 개수와 같아 비운다 */
export const kindSummary = (language: Language, sources: readonly GroundingSource[]): string => {
  const t = T[language] ?? T.ko;
  const papers = sources.filter(s => s.isPaper).length;
  return papers && papers < sources.length ? `${t.paper} ${papers} · ${t.web} ${sources.length - papers}` : '';
};

/** 한 자리에 붙은 출처 목록 — PC 팝오버와 모바일 시트가 같이 쓰고 겉(상자·제목)만 다르다. */
const SourcePreviewList: React.FC<{ sources: readonly GroundingSource[]; large?: boolean }> = ({ sources, large = false }) => (
  <ul className="divide-y divide-indigo-200/45 dark:divide-indigo-200/10">
    {sources.map(source => {
      const { domain, title, showDomain, snippet, safeUri } = resolveSourceDisplay(source);
      // 웹 출처 제목이 도메인뿐이면(Gemini) 둘째 줄에 같은 말을 되풀이하지 않는다
      const meta = source.isPaper ? source.siteName : showDomain ? domain : null;
      const body = (
        <>
          {/* 논문 칩이 아이콘만큼 넓다 — 칸 폭을 고정해 제목 줄을 맞춘다 */}
          <span className="mt-0.5 w-8 shrink-0"><span className={`${CHIP} ${source.isPaper ? PAPER_TONE : WEB_TONE}`}>{source.isPaper && PAPER_ICON}{source.citationNumber}</span></span>
          <span className="min-w-0 flex-1" style={{ overflowWrap: 'anywhere' }}>
            <span className={`block font-semibold leading-snug line-clamp-2 text-slate-800 dark:text-slate-100 group-hover:text-violet-700 dark:group-hover:text-violet-300 ${large ? 'text-[15px]' : 'text-[13.5px]'}`}>{title}</span>
            {meta && <span className={`mt-0.5 block truncate text-slate-500 dark:text-slate-400 ${large ? 'text-[12.5px]' : 'text-[11.5px]'}`}>{meta}</span>}
            {snippet && <span className={`mt-0.5 block line-clamp-2 leading-normal text-slate-600 dark:text-slate-300 ${large ? 'text-[13.5px]' : 'text-[12px]'}`}>{snippet}</span>}
          </span>
          {safeUri && <i className="fa-solid fa-arrow-up-right-from-square mt-1 shrink-0 text-[10px] text-violet-600 dark:text-violet-300" aria-hidden="true" />}
        </>
      );
      const row = `group flex items-start gap-2.5 ${large ? 'min-h-[44px] py-3' : 'py-2'}`;
      return (
        <li key={`${source.citationNumber}-${source.uri}`}>
          {safeUri ? <a href={safeUri} target="_blank" rel="noopener noreferrer" className={row}>{body}</a> : <div className={row}>{body}</div>}
        </li>
      );
    })}
  </ul>
);

export default SourcePreviewList;
