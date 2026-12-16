import { useEffect, useRef, type RefObject } from 'react';

let locks = 0;
let releaseScroll: (() => void) | null = null;

export const isSourceDialogOpen = () => locks > 0;

const lockScroll = () => {
  if (locks++ === 0 && !releaseScroll) {
    const container = document.querySelector<HTMLElement>('[data-chat-scroll-container]');
    const elements = [document.body, ...(container ? [container] : [])];
    const saved = elements.map(el => ({ el, overflow: el.style.overflow, top: el.scrollTop, behavior: el.style.scrollBehavior }));
    saved.forEach(({ el, top }) => {
      el.style.overflow = 'hidden'; el.style.scrollBehavior = 'auto';
      // 이미 진행 중인 smooth 스크롤도 같은 위치를 즉시 지정해 멈춘다.
      el.scrollTop = top;
    });
    releaseScroll = () => saved.forEach(({ el, overflow, top, behavior }) => {
      el.style.overflow = overflow;
      el.scrollTop = top;
      el.style.scrollBehavior = behavior;
    });
  }
  return () => {
    locks--;
    // 같은 렌더의 시트 전환에서 잠금이 끊기지 않도록 마지막에 해제한다.
    queueMicrotask(() => {
      if (locks === 0) { releaseScroll?.(); releaseScroll = null; }
    });
  };
};

export const useSourceDialog = (
  open: boolean,
  panelRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
  onRestore?: () => void,
) => {
  const handlers = useRef({ onClose, onRestore });
  handlers.current = { onClose, onRestore };
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const unlock = lockScroll();
    const panel = panelRef.current;
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]') ?? [])
      .filter(el => el.getClientRects().length > 0);
    (focusables()[0] ?? panel)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); handlers.current.onClose(); }
      if (event.key !== 'Tab') return;
      const items = focusables();
      const first = items[0]; const last = items.at(-1);
      if (!first) { event.preventDefault(); panel?.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !panel?.contains(document.activeElement))) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panel?.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel?.contains(event.target)) (focusables()[0] ?? panel)?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
      unlock();
      queueMicrotask(() => {
        if (isSourceDialogOpen()) return;
        if (handlers.current.onRestore) handlers.current.onRestore();
        else if (previous?.isConnected) previous.focus({ preventScroll: true });
      });
    };
  }, [open, panelRef]);
};
