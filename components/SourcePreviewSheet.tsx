import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GroundingSource, Language } from '../types';
import { resolveSourceDisplay } from '../lib/source-meta';
import { useSourceDialog } from '../src/hooks/useSourceDialog';
import { SourceFavicon } from './SourceBar';
import SourcePreviewList, { allSourcesLabel, kindSummary, relatedTitle } from './SourcePreviewList';

const NO_GROUP: readonly GroundingSource[] = [];

const i18n = {
  ko: {
    sourceTitle: (n?: number, paper?: boolean) => [paper ? '논문' : '출처', n].filter(Boolean).join(' '),
    openOriginal: '원문 보기',
    close: '닫기',
  },
  en: {
    sourceTitle: (n?: number, paper?: boolean) => [paper ? 'Paper' : 'Source', n].filter(Boolean).join(' '),
    openOriginal: 'View original',
    close: 'Close',
  },
  es: {
    sourceTitle: (n?: number, paper?: boolean) => [paper ? 'Artículo' : 'Fuente', n].filter(Boolean).join(' '),
    openOriginal: 'Ver original',
    close: 'Cerrar',
  },
  fr: {
    sourceTitle: (n?: number, paper?: boolean) => [paper ? 'Article' : 'Source', n].filter(Boolean).join(' '),
    openOriginal: 'Voir la source',
    close: 'Fermer',
  },
};

const SWIPE_CLOSE_PX = 60;

interface SourcePreviewSheetProps {
  id?: string;
  source: GroundingSource | null;
  /** 한 자리에 붙은 출처들 — 둘 이상이면 목록으로 */
  group?: readonly GroundingSource[];
  webOnly?: boolean;
  language?: Language;
  totalCount?: number;
  onClose: () => void;
  onRestoreFocus?: () => void;
  onOpenAll?: () => void;
}

/**
 * 모바일 인라인 숫자 인용 칩 탭 시 여는 미니 바텀시트.
 * 기존 대화 스크롤 위치를 유지하면서 도메인·제목·선택 발췌문을 먼저 보여주고, 원문 이동은 사용자가 선택한다.
 */
const SourcePreviewSheet: React.FC<SourcePreviewSheetProps> = ({
  id,
  source,
  group = NO_GROUP,
  webOnly = false,
  language = 'ko',
  totalCount = 0,
  onClose,
  onRestoreFocus,
  onOpenAll,
}) => {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const touchStartYRef = useRef<number | null>(null);
  const dragRef = useRef(0);
  const closingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dragY, setDragY] = useState(0);
  const [phase, setPhase] = useState<'open' | 'dragging' | 'closing'>('open');
  const finishRef = useRef<() => void>(() => {});
  const finishClose = () => {
    if (!closingRef.current) return;
    closingRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    finishRef.current();
  };
  const requestClose = (next = onClose) => {
    if (closingRef.current) return;
    closingRef.current = true;
    finishRef.current = next;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finishClose(); return; }
    setPhase('closing');
    setDragY(window.innerHeight);
    timerRef.current = setTimeout(finishClose, 220);
  };
  useSourceDialog(Boolean(source), panelRef, () => requestClose(), onRestoreFocus);
  useEffect(() => {
    setDragY(0); dragRef.current = 0; setPhase('open'); closingRef.current = false;
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [source]);

  if (!source || typeof document === 'undefined') return null;

  const t = i18n[language as keyof typeof i18n] || i18n.ko;
  const { domain, title, showDomain, snippet, safeUri } = resolveSourceDisplay(source);
  const titled = showDomain || source.isPaper || !!source.siteName;

  const resetDrag = () => {
    if (closingRef.current) return;
    touchStartYRef.current = null; dragRef.current = 0;
    setDragY(0); setPhase('open');
  };
  const handleTouchStart = (e: React.TouchEvent) => {
    if (closingRef.current) return;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
    setPhase('dragging');
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null || closingRef.current) return;
    dragRef.current = Math.max(0, Math.min((e.touches[0]?.clientY ?? touchStartYRef.current) - touchStartYRef.current, 180));
    setDragY(dragRef.current);
  };
  const handleTouchEnd = () => {
    if (closingRef.current) return;
    if (dragRef.current >= SWIPE_CLOSE_PX) requestClose();
    else resetDrag();
    touchStartYRef.current = null;
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center md:items-center md:p-6">
      <div
        className="fixed inset-0 bg-slate-950/25 dark:bg-slate-950/45 backdrop-blur-[2px] modal-backdrop-in"
        onClick={() => requestClose()}
        aria-hidden="true"
      />
      <div className="source-sheet-enter relative w-full md:max-w-md">
      <div
        id={id}
        ref={panelRef}
        tabIndex={-1}
        onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === 'transform') finishClose(); }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: phase === 'dragging' ? 'none' : `transform ${phase === 'closing' ? 180 : 200}ms ease-out`,
        }}
        className="relative w-full md:max-w-md source-preview-panel flex flex-col bg-white dark:bg-[#1c2238] rounded-t-[24px] md:rounded-2xl border border-slate-200/80 dark:border-white/[0.12] shadow-[0_16px_48px_rgba(15,23,42,0.22)] dark:shadow-[0_16px_48px_rgba(2,6,23,0.45)] motion-reduce:!transition-none"
      >
        {/* 상단 핸들·헤더 영역을 아래로 스와이프해 닫는다 */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={resetDrag}
          className="touch-none select-none"
        >
          <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-slate-300 dark:bg-white/20 md:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between px-5 pt-2.5 pb-1.5">
            <h2 id={titleId} className="text-[16px] font-semibold text-slate-800 dark:text-slate-100">
              {group.length > 1 ? relatedTitle(language, group.length) : t.sourceTitle(source.citationNumber, source.isPaper)}
              {group.length > 1 && <span className="ml-2 text-[12.5px] font-normal text-slate-500 dark:text-slate-400">{kindSummary(language, group)}</span>}
            </h2>
            <button
              ref={closeRef}
              type="button"
              onClick={() => requestClose()}
              aria-label={t.close}
              className="flex items-center justify-center w-11 h-11 -mr-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <i className="fa-solid fa-xmark text-[16px]" aria-hidden="true" />
            </button>
          </div>
        </div>

        {group.length > 1 ? (
          <div className="overflow-y-auto overscroll-contain px-5 pb-1"><SourcePreviewList sources={group} large /></div>
        ) : (
        <div className="overflow-y-auto overscroll-contain px-5 pt-1 pb-2 space-y-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center justify-center w-[22px] h-[22px] shrink-0 rounded-md bg-slate-100 dark:bg-white/90">
              <SourceFavicon domain={domain} className="w-[18px] h-[18px]" iconClassName="text-[12px] text-slate-500" textClassName="text-[10px]" />
            </span>
            <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400 truncate">
              {source.isPaper && source.siteName ? source.siteName : showDomain ? domain : (source.siteName || domain)}
            </span>
          </div>

          {titled && (safeUri ? (
            <a
              href={safeUri}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-[15px] font-semibold leading-snug text-slate-800 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-300 line-clamp-2"
              style={{ overflowWrap: 'anywhere' }}
            >
              {title}
            </a>
          ) : (
            <p className="text-[15px] font-semibold leading-snug text-slate-800 dark:text-slate-100 line-clamp-2" style={{ overflowWrap: 'anywhere' }}>
              {title}
            </p>
          ))}

          {snippet && (
            <p className="text-[14px] font-normal leading-normal text-slate-600 dark:text-slate-300 line-clamp-3" style={{ overflowWrap: 'anywhere' }}>
              {snippet}
            </p>
          )}
        </div>
        )}

        <div className="flex items-center justify-between gap-2 px-5 pt-2">
          {totalCount > 1 && onOpenAll ? (
            <button
              type="button"
              onClick={() => requestClose(() => { onClose(); onOpenAll(); })}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-2 text-[13px] font-semibold text-violet-700 dark:text-violet-300 ${group.length > 1 ? 'mx-auto' : '-ml-2'}`}
            >
              {allSourcesLabel(language, totalCount, webOnly)}
              <i className="fa-solid fa-arrow-right text-[10px]" aria-hidden="true" />
            </button>
          ) : <span />}

          {safeUri && group.length < 2 && (
            <a
              href={safeUri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-violet-600/10 dark:bg-violet-400/15 text-[14px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-600/15 dark:hover:bg-violet-400/25 transition-colors"
            >
              <span>{t.openOriginal}</span>
              <i className="fa-solid fa-arrow-up-right-from-square text-[11px]" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
      </div>
    </div>,
    document.body,
  );
};

export default SourcePreviewSheet;
