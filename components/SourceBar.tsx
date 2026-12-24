import { useSourceDialog } from '../src/hooks/useSourceDialog';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GroundingSource, Language } from '../types';
import { sourceKindOf, type SourceKind } from '../lib/source-kind';
import { faviconDomain, getValidSources, resolveSourceDisplay, sourceBadge, sourceHref } from '../lib/source-meta';

// tailwind 가 lib/ 를 훑지 않아 색 클래스는 여기에. 흰 글자가 작은 크기에서도 읽히는 진한 색만 — 순서를 바꾸면 사이트별 색이 바뀐다
const BADGE_TONES = [
  'bg-indigo-600', 'bg-violet-600', 'bg-sky-700', 'bg-teal-700',
  'bg-emerald-700', 'bg-amber-700', 'bg-rose-600', 'bg-slate-600',
];  // 길이 = SOURCE_BADGE_TONES(test-source-meta 가 확인)

/** 출처 아이콘 — 이니셜 원(외부 파비콘 요청 없음), 도메인이 없거나 글자를 못 고르면 지구본. */
export const SourceFavicon: React.FC<{ domain: string; className?: string; iconClassName?: string; textClassName?: string }> = ({
  domain,
  className = 'w-4 h-4',
  iconClassName = 'text-[12px] text-slate-400',
  textClassName = 'text-[9px]',
}) => {
  const badge = domain ? sourceBadge(domain) : null;
  if (!badge) {
    return <i className={`fa-solid fa-globe ${iconClassName}`} aria-hidden="true" />;
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 rounded-full font-bold leading-none text-white select-none ${BADGE_TONES[badge.tone]} ${textClassName} ${className}`}
    >
      {badge.letter}
    </span>
  );
};

/** 이 개수부터 칩 나열 대신 접힌 바 하나로 보여준다(실측 10-19: 답변의 약 40%가 3개 이상, 최대 14). */
const COLLAPSE_AT = 3;

const i18n = {
  ko: { sources: (n: number) => `출처 ${n}개`, extra: '참고한 출처', close: '닫기', official: (n: number) => `공식 ${n}`,
    kind: { official: '정부·공식 통계', secondary: '언론·2차 자료', other: '기타 출처' } },
  en: { sources: (n: number) => `${n} sources`, extra: 'Also consulted', close: 'Close', official: (n: number) => `${n} official`,
    kind: { official: 'Government/official', secondary: 'News/secondary', other: 'Other source' } },
  es: { sources: (n: number) => `${n} fuentes`, extra: 'También consultadas', close: 'Cerrar', official: (n: number) => `${n} oficiales`,
    kind: { official: 'Gobierno/oficial', secondary: 'Prensa/secundaria', other: 'Otra fuente' } },
  fr: { sources: (n: number) => `${n} sources`, extra: 'Également consultées', close: 'Fermer', official: (n: number) => `${n} officielles`,
    kind: { official: 'Gouvernement/officiel', secondary: 'Presse/secondaire', other: 'Autre source' } },
};
type KindLabels = Record<SourceKind, string>;

/** 출처 사이트의 성격 표시일 뿐 수치 확인이 아니다 — 체크 아이콘·강조색을 쓰지 않는다(PLAN_CHART_SOURCE_261106 §5-1) */
const KindTag: React.FC<{ source: GroundingSource; labels: KindLabels }> = ({ source, labels }) => (
  <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-[10px] font-medium text-slate-500 dark:text-slate-300 whitespace-nowrap">
    {labels[sourceKindOf(source.title)]}
  </span>
);

// 칩도 접힌 바·닫기 버튼과 같은 44px — 출처 개수(2개↔3개)에 따라 출처 줄 높이가 달라지지 않게, 터치 목표도 맞춘다(PLAN_UI_MEASURE_261115)
const SourceChip: React.FC<{ source: GroundingSource; kinds?: KindLabels }> = ({ source, kinds }) => (
  <a
    href={sourceHref(source)}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center min-h-[44px] px-4 py-2 rounded-full bg-slate-50 dark:bg-white/[0.07] border border-slate-200 dark:border-white/10 hover:border-primary-500 dark:hover:border-primary-400/60 transition-all group"
  >
    <span className="mr-2 inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
      <SourceFavicon domain={faviconDomain(source)} className="w-3.5 h-3.5" iconClassName="text-[11px] text-slate-400" textClassName="text-[8px]" />
    </span>
    {source.citationNumber && (
      <span className="mr-1.5 text-[10px] font-black text-primary-600 dark:text-primary-400">[{source.citationNumber}]</span>
    )}
    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[150px]">{resolveSourceDisplay(source).title}</span>
    {kinds && <span className="ml-2"><KindTag source={source} labels={kinds} /></span>}
  </a>
);

const SourceRow: React.FC<{ source: GroundingSource; numbered: boolean; kinds?: KindLabels }> = ({ source, numbered, kinds }) => {
  const { domain, title, showDomain } = resolveSourceDisplay(source);
  return (
    <a
      href={sourceHref(source)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors"
    >
      {/* 번호 칸은 목록에 인용 번호가 하나라도 있을 때만 — 전부 없으면 빈 칸만 남는다 */}
      {numbered && (
        <span className="w-7 shrink-0 text-[11px] font-black text-primary-600 dark:text-primary-300">
          {source.citationNumber ? `[${source.citationNumber}]` : ''}
        </span>
      )}
      <span className="flex items-center justify-center w-6 h-6 shrink-0 rounded-md dark:bg-white/90">
        <SourceFavicon domain={domain} className="w-4 h-4" iconClassName="text-[12px] text-slate-500" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-slate-700 dark:text-slate-100 line-clamp-2" style={{ overflowWrap: 'anywhere' }}>{title}</span>
        {showDomain && <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{domain}</span>}
      </span>
      {kinds && <KindTag source={source} labels={kinds} />}
      <i className="fa-solid fa-arrow-up-right-from-square shrink-0 text-[11px] text-slate-400" aria-hidden="true" />
    </a>
  );
};

/**
 * 답변 아래 출처 표시. 1~2개는 칩, 3개 이상은 접힌 바 하나 → 누르면 전체 목록
 * (모바일 하단 시트 · 데스크톱 가운데 창). 인용 번호는 원래 citationNumber 를 쓰고 새로 매기지 않는다.
 */
const SourceBar: React.FC<{
  sources: GroundingSource[];
  language?: Language;
  showKinds?: boolean;
  /** 외부(예: 미니 미리보기 시트의 "전체 출처 보기")에서 전체 목록 시트를 열 때 증가시킨다. */
  openAllSignal?: number;
  onRestoreFocus?: () => void;
}> = ({ sources, language = 'ko', showKinds = false, openAllSignal = 0, onRestoreFocus }) => {
  const titleId = useId();
  const t = i18n[language as keyof typeof i18n] || i18n.ko;
  const kinds = showKinds ? t.kind : undefined;
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const valid = getValidSources(sources);
  const openedExternally = useRef(false);
  const consumedSignal = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const effectiveOpen = open || (openAllSignal > consumedSignal.current && valid.length > 0);
  const closeDialog = () => setOpen(false);
  useSourceDialog(effectiveOpen, panelRef, closeDialog, () => {
    if (openedExternally.current && onRestoreFocus) onRestoreFocus();
    else barRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => {
    if (openAllSignal > consumedSignal.current && valid.length > 0) {
      consumedSignal.current = openAllSignal; openedExternally.current = true; setOpen(true);
    }
  }, [openAllSignal, valid.length]);

  if (valid.length === 0) return null;

  const cited = valid.filter(s => s.citationNumber).sort((a, b) => a.citationNumber! - b.citationNumber!);
  const uncited = valid.filter(s => !s.citationNumber);
  // 바에는 서로 다른 도메인 favicon 3개 — 같은 사이트가 여럿이면(실측 답변의 1/4) 아이콘이 겹쳐 보인다.
  const officialN = kinds ? valid.filter(s => sourceKindOf(s.title) === 'official').length : 0;
  const icons = [...new Set([...cited, ...uncited].map(faviconDomain).filter(Boolean))].slice(0, 3);

  const sheetModal = effectiveOpen && typeof document !== 'undefined' && createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end md:items-center justify-center md:p-6">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm modal-backdrop-in" onClick={() => setOpen(false)} />
      {/* 85dvh 만으로는 출처 10개 이상일 때 창이 화면을 거의 덮는다 — 6줄 남짓에서 끊고 안에서 스크롤 */}
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full md:max-w-md max-h-[min(85dvh,30rem)] flex flex-col bg-white dark:bg-[#1c2238] rounded-t-2xl md:rounded-2xl border border-slate-200 dark:border-white/[0.12] shadow-[0_20px_50px_rgba(0,0,0,0.35)] modal-panel-in"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300 dark:bg-white/20 md:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between px-5 pt-3 pb-2">
          <h2 id={titleId} className="text-[15px] font-bold text-slate-800 dark:text-white">{t.sources(valid.length)}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.close}
            className="flex items-center justify-center w-11 h-11 -mr-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <i className="fa-solid fa-xmark text-[16px]" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-2 pb-3">
          {cited.map((s, i) => <SourceRow key={`${s.uri}-${i}`} source={s} numbered kinds={kinds} />)}
          {uncited.length > 0 && (
            <>
              {cited.length > 0 && <div className="px-3 pt-3 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t.extra}</div>}
              {uncited.map((s, i) => <SourceRow key={`${s.uri}-u${i}`} source={s} numbered={cited.length > 0} kinds={kinds} />)}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );

  if (valid.length < COLLAPSE_AT) {
    return (
      <>
        {valid.map((s, i) => <SourceChip key={`${s.uri}-${i}`} source={s} kinds={kinds} />)}
        {sheetModal}
      </>
    );
  }

  return (
    <>
      <button
        ref={barRef}
        type="button"
        onClick={() => { openedExternally.current = false; setOpen(true); }}
        aria-haspopup="dialog"
        aria-expanded={effectiveOpen}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-full bg-slate-50 dark:bg-white/[0.07] border border-slate-200 dark:border-white/10 hover:border-primary-500 dark:hover:border-primary-400/60 dark:hover:bg-white/[0.1] transition-all"
      >
        <span className="flex -space-x-1.5">
          {icons.map(d => (
            <SourceFavicon key={d} domain={d} className="w-4 h-4 ring-2 ring-slate-50 dark:ring-slate-700" iconClassName="text-[12px] text-slate-400" />
          ))}
        </span>
        <span className="text-[12px] font-medium text-slate-600 dark:text-slate-200">{t.sources(valid.length)}{officialN > 0 && ` · ${t.official(officialN)}`}</span>
        <i className="fa-solid fa-chevron-down text-[10px] text-slate-400" aria-hidden="true" />
      </button>
      {sheetModal}
    </>
  );
};

export default SourceBar;
