import React, { useState, useEffect, useRef, useCallback, useMemo, useId } from 'react';
import type { GroundingSource } from '../../types';
import { getValidSources, isMobilePreviewViewport } from '../../lib/source-meta';

/**
 * 본문 인용 번호 → 출처 미리보기 상태. 모바일은 미니 바텀시트, PC 는 호버·포커스 팝오버(PLAN_SOURCE_PREVIEW_261215).
 * 인용 링크(markdown.tsx)·출처 줄·시트·팝오버가 같은 상태를 써서 한 훅에 둔다.
 */
export const useSourcePreview = (groundingSources: GroundingSource[] | undefined) => {
  const [previewSource, setPreviewSource] = useState<GroundingSource | null>(null);
  /** 한 자리에 붙은 출처들 — 하나뿐이면 비어 있다(시트·팝오버가 목록 대신 하나만 보인다) */
  const [group, setGroup] = useState<readonly GroundingSource[]>([]);
  const [hoverPreview, setHoverPreview] = useState<{ source: GroundingSource; rect: DOMRect } | null>(null);
  const [openAllSourcesSignal, setOpenAllSourcesSignal] = useState(0);
  const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const citationTriggerRef = useRef<HTMLElement | null>(null);
  const popoverId = useId();
  const suppressFocusPreview = useRef(false);

  const validSources = useMemo(() => getValidSources(groundingSources), [groundingSources]);

  // ESC 로 팝오버를 닫으면 포커스를 인용 번호로 돌려주되, 그 포커스로 팝오버가 다시 열리지 않게 한 번 막는다
  const handleEscapePopover = useCallback(() => {
    suppressFocusPreview.current = true;
    citationTriggerRef.current?.focus({ preventScroll: true });
    queueMicrotask(() => { suppressFocusPreview.current = false; });
  }, []);
  const restoreCitationFocus = useCallback(() => {
    const trigger = citationTriggerRef.current;
    citationTriggerRef.current = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }, []);
  const clearHoverTimers = useCallback(() => {
    if (hoverOpenTimerRef.current) { clearTimeout(hoverOpenTimerRef.current); hoverOpenTimerRef.current = null; }
    if (hoverCloseTimerRef.current) { clearTimeout(hoverCloseTimerRef.current); hoverCloseTimerRef.current = null; }
  }, []);
  const handleClosePreview = useCallback(() => setPreviewSource(null), []);
  const handleClosePopover = useCallback(() => { clearHoverTimers(); setHoverPreview(null); }, [clearHoverTimers]);
  const handleOpenAllSources = useCallback(() => setOpenAllSourcesSignal(n => n + 1), []);
  const scheduleOpenHover = useCallback((source: GroundingSource, el: HTMLElement, delayMs: number, siblings: readonly GroundingSource[] = []) => {
    clearHoverTimers();
    citationTriggerRef.current = el;
    const rect = el.getBoundingClientRect();
    const open = () => { setGroup(siblings); setHoverPreview({ source, rect }); };
    if (delayMs === 0) { open(); return; }
    hoverOpenTimerRef.current = setTimeout(open, delayMs);
  }, [clearHoverTimers]);
  // 팝오버 안으로 포커스가 들어갔으면 닫지 않는다(키보드로 팝오버 링크를 누르는 중)
  const scheduleCloseHover = useCallback(() => {
    clearHoverTimers();
    hoverCloseTimerRef.current = setTimeout(() => {
      if (document.getElementById(popoverId)?.contains(document.activeElement)) return;
      setHoverPreview(null);
    }, 300);
  }, [clearHoverTimers, popoverId]);
  useEffect(() => () => clearHoverTimers(), [clearHoverTimers]);
  useEffect(() => {
    const trigger = citationTriggerRef.current;
    if (!trigger) return;
    trigger.setAttribute('aria-expanded', String(Boolean(hoverPreview || previewSource)));
    return () => trigger.setAttribute('aria-expanded', 'false');
  }, [hoverPreview, previewSource]);

  /** 본문 인용 번호 링크에 붙일 이벤트 — 모바일은 새 탭 대신 시트, PC 는 호버·포커스·↓ 키로 팝오버 */
  const citationHandlers = useCallback((source: GroundingSource, siblings: readonly GroundingSource[] = []) => ({
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (!isMobilePreviewViewport() && event.key === 'ArrowDown') {
        event.preventDefault();
        scheduleOpenHover(source, event.currentTarget, 0, siblings);
        requestAnimationFrame(() => document.getElementById(popoverId)?.querySelector<HTMLElement>('a,button')?.focus());
      }
    },
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      if (!isMobilePreviewViewport()) scheduleOpenHover(source, e.currentTarget, 180, siblings);
    },
    onMouseLeave: () => {
      if (!isMobilePreviewViewport()) scheduleCloseHover();
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (suppressFocusPreview.current) { suppressFocusPreview.current = false; return; }
      if (!isMobilePreviewViewport()) scheduleOpenHover(source, e.currentTarget, 0, siblings);
    },
    onBlur: () => {
      if (!isMobilePreviewViewport()) scheduleCloseHover();
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (isMobilePreviewViewport()) {
        e.preventDefault();
        citationTriggerRef.current = e.currentTarget;
        setGroup(siblings);
        setPreviewSource(source);
      } else if (e.currentTarget.tagName === 'BUTTON') {
        // 묶음 칩은 갈 곳이 하나가 아니다 — 누르면 목록을 바로 연다
        scheduleOpenHover(source, e.currentTarget, 0, siblings);
      } else {
        clearHoverTimers();
        setHoverPreview(null);
      }
    },
  }), [scheduleOpenHover, scheduleCloseHover, clearHoverTimers, popoverId]);

  return {
    validSources, popoverId, citationTriggerRef,
    previewSource, hoverPreview, previewGroup: group, openAllSourcesSignal,
    handleClosePreview, handleClosePopover, handleOpenAllSources, handleEscapePopover, restoreCitationFocus,
    clearHoverTimers, scheduleCloseHover, citationHandlers,
  };
};

export type SourcePreview = ReturnType<typeof useSourcePreview>;
