import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GroundingSource, Language } from '../types';
import { resolveSourceDisplay } from '../lib/source-meta';
import { SourceFavicon } from './SourceBar';

const i18n = {
  ko: {
    sourceTitle: (n?: number) => (n ? `출처 ${n}` : '출처'),
    openOriginal: '원문 보기',
    allSources: (n: number) => `전체 출처 ${n}개`,
    close: '닫기',
  },
  en: {
    sourceTitle: (n?: number) => (n ? `Source ${n}` : 'Source'),
    openOriginal: 'View original',
    allSources: (n: number) => `All ${n} sources`,
    close: 'Close',
  },
  es: {
    sourceTitle: (n?: number) => (n ? `Fuente ${n}` : 'Fuente'),
    openOriginal: 'Ver original',
    allSources: (n: number) => `Todas (${n})`,
    close: 'Cerrar',
  },
  fr: {
    sourceTitle: (n?: number) => (n ? `Source ${n}` : 'Source'),
    openOriginal: 'Voir la source',
    allSources: (n: number) => `Toutes (${n})`,
    close: 'Fermer',
  },
};

const SWIPE_CLOSE_PX = 60;

interface SourcePreviewSheetProps {
  source: GroundingSource | null;
  language?: Language;
  totalCount?: number;
  onClose: () => void;
  onOpenAll?: () => void;
}

/**
 * 모바일 인라인 숫자 인용 칩 탭 시 여는 미니 바텀시트.
 * 기존 대화 스크롤 위치를 유지하면서 도메인·제목·선택 발췌문을 먼저 보여주고, 원문 이동은 사용자가 선택한다.
 */
const SourcePreviewSheet: React.FC<SourcePreviewSheetProps> = ({
  source,
  language = 'ko',
  totalCount = 0,
  onClose,
  onOpenAll,
}) => {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

  useEffect(() => {
    if (!source) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [source, onClose]);

  if (!source || typeof document === 'undefined') return null;

  const t = i18n[language as keyof typeof i18n] || i18n.ko;
  const { domain, title, showDomain, snippet, safeUri } = resolveSourceDisplay(source);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const delta = (e.touches[0]?.clientY ?? 0) - touchStartYRef.current;
    if (delta > 0) setDragY(Math.min(delta, 180));
  };
  const handleTouchEnd = () => {
    if (dragY >= SWIPE_CLOSE_PX) {
      setDragY(0);
      touchStartYRef.current = null;
      onClose();
      return;
    }
    setDragY(0);
    touchStartYRef.current = null;
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center sm:items-center sm:p-6">
      <div
        className="fixed inset-0 bg-slate-950/25 dark:bg-slate-950/45 backdrop-blur-[2px] modal-backdrop-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragY > 0 ? 'none' : 'transform 160ms ease-in',
        }}
        className="relative w-full sm:max-w-md max-h-[55dvh] flex flex-col bg-white dark:bg-[#1c2238] rounded-t-[24px] sm:rounded-2xl border border-slate-200/80 dark:border-white/[0.12] shadow-[0_16px_48px_rgba(15,23,42,0.22)] dark:shadow-[0_16px_48px_rgba(2,6,23,0.45)] modal-panel-in"
      >
        {/* 상단 핸들·헤더 영역을 아래로 스와이프해 닫는다 */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="touch-none select-none"
        >
          <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-slate-300 dark:bg-white/20 sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between px-5 pt-2.5 pb-1.5">
            <h2 id={titleId} className="text-[16px] font-semibold text-slate-800 dark:text-slate-100">
              {t.sourceTitle(source.citationNumber)}
            </h2>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="flex items-center justify-center w-11 h-11 -mr-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <i className="fa-solid fa-xmark text-[16px]" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto overscroll-contain px-5 pt-1 pb-2 space-y-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center justify-center w-[22px] h-[22px] shrink-0 rounded-md bg-slate-100 dark:bg-white/90">
              <SourceFavicon domain={domain} className="w-[18px] h-[18px]" iconClassName="text-[12px] text-slate-500" />
            </span>
            <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400 truncate">
              {showDomain ? domain : (source.siteName || domain)}
            </span>
          </div>

          {safeUri ? (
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
          )}

          {snippet && (
            <p className="text-[14px] font-normal leading-normal text-slate-600 dark:text-slate-300 line-clamp-3" style={{ overflowWrap: 'anywhere' }}>
              {snippet}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 pt-2">
          {totalCount > 1 && onOpenAll ? (
            <button
              type="button"
              onClick={() => { onClose(); onOpenAll(); }}
              className="inline-flex items-center min-h-[44px] px-2 -ml-2 text-[13px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
            >
              {t.allSources(totalCount)}
            </button>
          ) : <span />}

          {safeUri && (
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
    </div>,
    document.body,
  );
};

export default SourcePreviewSheet;
