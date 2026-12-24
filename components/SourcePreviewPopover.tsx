import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GroundingSource, Language } from '../types';
import { resolveSourceDisplay } from '../lib/source-meta';
import { SourceFavicon } from './SourceBar';
import SourcePreviewList, { allSourcesLabel, kindSummary, relatedTitle } from './SourcePreviewList';

const NO_GROUP: readonly GroundingSource[] = [];

const i18n = {
  ko: {
    badge: (n?: number, paper?: boolean) => [paper ? '논문' : '출처', n].filter(Boolean).join(' '),
    openOriginal: '원문 보기',
  },
  en: {
    badge: (n?: number, paper?: boolean) => [paper ? 'Paper' : 'Source', n].filter(Boolean).join(' '),
    openOriginal: 'View original',
  },
  es: {
    badge: (n?: number, paper?: boolean) => [paper ? 'Artículo' : 'Fuente', n].filter(Boolean).join(' '),
    openOriginal: 'Ver original',
  },
  fr: {
    badge: (n?: number, paper?: boolean) => [paper ? 'Article' : 'Source', n].filter(Boolean).join(' '),
    openOriginal: 'Voir la source',
  },
};

const SINGLE_WIDTH = 300;
const GROUP_WIDTH = 360;
const EDGE_PADDING = 12;
const GAP = 8;

interface SourcePreviewPopoverProps {
  onEscape?: () => void;
  id?: string;
  triggerRef?: React.RefObject<HTMLElement | null>;
  source: GroundingSource | null;
  /** 한 자리에 붙은 출처들 — 둘 이상이면 목록으로 */
  group?: readonly GroundingSource[];
  /** 전체 보기 목록에 웹 출처만 있다(논문은 카드에) */
  webOnly?: boolean;
  anchorRect: DOMRect | null;
  language?: Language;
  totalCount?: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
  onOpenAll?: () => void;
}

/**
 * PC 웹 인라인 숫자 인용 칩 Hover·포커스 시 띄우는 AXVI 테마 팝오버.
 * 칩 위쪽을 기본으로 하되 상단 공간이 부족하면 아래쪽으로 자동 전환하고, 좌우 화면 경계를 넘지 않게 보정한다.
 */
const SourcePreviewPopover: React.FC<SourcePreviewPopoverProps> = ({
  id,
  onEscape,
  triggerRef,
  source,
  group = NO_GROUP,
  webOnly = false,
  anchorRect,
  language = 'ko',
  totalCount = 0,
  onMouseEnter,
  onMouseLeave,
  onClose,
  onOpenAll,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const width = group.length > 1 ? GROUP_WIDTH : SINGLE_WIDTH;
  const [pos, setPos] = useState<{ left: number; top: number; placement: 'top' | 'bottom' } | null>(null);

  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { onClose(); onEscape?.(); } };
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && !cardRef.current?.contains(e.target) && !triggerRef?.current?.contains(e.target)) onClose();
    };
    const onResize = () => onClose();
    const onScroll = (event: Event) => { if (event.target instanceof Node && cardRef.current?.contains(event.target)) return; onClose(); };
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [source, onClose, triggerRef, onEscape]);

  useLayoutEffect(() => {
    if (!source || !anchorRect) {
      setPos(null);
      return;
    }
    const cardHeight = cardRef.current?.offsetHeight ?? 140;
    const cardWidth = Math.min(width, window.innerWidth - EDGE_PADDING * 2);
    const preferredLeft = anchorRect.left + anchorRect.width / 2 - cardWidth / 2;
    const left = Math.max(EDGE_PADDING, Math.min(preferredLeft, window.innerWidth - cardWidth - EDGE_PADDING));

    const canPlaceTop = anchorRect.top >= cardHeight + GAP + EDGE_PADDING;
    const placement: 'top' | 'bottom' = canPlaceTop ? 'top' : 'bottom';
    const top = placement === 'top'
      ? anchorRect.top - cardHeight - GAP
      : Math.min(anchorRect.bottom + GAP, window.innerHeight - cardHeight - EDGE_PADDING);

    setPos({ left, top, placement });
  }, [source, anchorRect, width]);

  if (!source || !anchorRect || typeof document === 'undefined') return null;

  const t = i18n[language as keyof typeof i18n] || i18n.ko;
  const { domain, title, showDomain, snippet, safeUri } = resolveSourceDisplay(source);
  const titled = showDomain || source.isPaper || !!source.siteName;

  return createPortal(
    <div
      ref={cardRef}
      id={id}
      role="dialog"
      aria-label={group.length > 1 ? relatedTitle(language, group.length) : t.badge(source.citationNumber, source.isPaper)}
      onFocus={onMouseEnter}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onMouseLeave(); }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        left: pos ? `${pos.left}px` : `${Math.max(EDGE_PADDING, anchorRect.left)}px`,
        top: pos ? `${pos.top}px` : `${anchorRect.bottom + GAP}px`,
        width: `min(${width}px, calc(100vw - ${EDGE_PADDING * 2}px))`,
        opacity: pos ? 1 : 0,
      }}
      className="fixed max-h-[calc(100dvh-24px)] overflow-y-auto z-[10000] rounded-2xl border border-indigo-200/70 dark:border-indigo-200/15 bg-[#f5f6ff]/95 dark:bg-[#1b2340]/95 text-slate-800 dark:text-slate-100 shadow-[0_12px_36px_rgba(49,46,129,0.16)] dark:shadow-[0_16px_40px_rgba(2,6,23,0.5)] backdrop-blur-xl p-3.5 transition-opacity duration-150"
    >
      {group.length > 1 ? (
        <>
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <span className="text-[14px] font-semibold">{relatedTitle(language, group.length)}</span>
            <span className="text-[11.5px] text-slate-500 dark:text-slate-400">{kindSummary(language, group)}</span>
          </div>
          <SourcePreviewList sources={group} />
        </>
      ) : (<>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center justify-center w-5 h-5 shrink-0 rounded-md bg-white/90 dark:bg-white/90 shadow-xs">
            <SourceFavicon domain={domain} className="w-3.5 h-3.5" iconClassName="text-[11px] text-slate-500" textClassName="text-[8px]" />
          </span>
          <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
            {source.isPaper && source.siteName ? source.siteName : showDomain ? domain : (source.siteName || domain)}
          </span>
        </div>
        <span className="shrink-0 rounded-md bg-primary-500/10 dark:bg-primary-400/15 px-1.5 py-0.5 text-[10px] font-bold text-primary-700 dark:text-primary-300">
          {t.badge(source.citationNumber, source.isPaper)}
        </span>
      </div>

      {/* 제목이 도메인뿐이면 위 줄과 같은 말이라 생략 */}
      {titled && (safeUri ? (
        <a
          href={safeUri}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-[13.5px] font-semibold leading-snug text-slate-800 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-300 line-clamp-2 transition-colors"
          style={{ overflowWrap: 'anywhere' }}
        >
          {title}
        </a>
      ) : (
        <p className="text-[13.5px] font-semibold leading-snug text-slate-800 dark:text-slate-100 line-clamp-2" style={{ overflowWrap: 'anywhere' }}>
          {title}
        </p>
      ))}

      {snippet && (
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3" style={{ overflowWrap: 'anywhere' }}>
          {snippet}
        </p>
      )}
      </>)}

      <div className="mt-2.5 pt-2 border-t border-indigo-200/45 dark:border-indigo-200/10 flex items-center justify-between gap-2">
        {totalCount > 1 && onOpenAll ? (
          <button
            type="button"
            onClick={() => { onClose(); onOpenAll(); }}
            className={`inline-flex items-center gap-1 text-[12px] font-semibold text-violet-700 dark:text-violet-300 hover:underline ${group.length > 1 ? 'mx-auto py-1' : ''}`}
          >
            {allSourcesLabel(language, totalCount, webOnly)}
            <i className="fa-solid fa-arrow-right text-[9px]" aria-hidden="true" />
          </button>
        ) : <span />}

        {safeUri && group.length < 2 && (
          <a
            href={safeUri}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-violet-700 dark:text-violet-300 hover:underline"
          >
            <span>{t.openOriginal}</span>
            <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default SourcePreviewPopover;
