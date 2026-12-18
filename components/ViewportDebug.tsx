import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * `?vv=1` 진단 표시 — iOS 크롬에서 첫 글자 입력 때 화면이 튀는 원인을 화면 녹화로 읽으려고 둔다(DEV_261218 §1).
 * 값을 읽기만 한다. 매 프레임 값을 비교해 이벤트 없이 바뀐 것도 남긴다 — 이 표시가 켜졌을 때만 돈다.
 */
type Snap = { vh: number; vt: number; ih: number; sy: number; sh: string; st: string };

const snap = (): Snap => {
  const vv = window.visualViewport;
  const shell = document.querySelector<HTMLElement>('.app-viewport-shell');
  return {
    vh: Math.round(vv?.height ?? -1),
    vt: Math.round(vv?.offsetTop ?? -1),
    ih: window.innerHeight,
    sy: Math.round(window.scrollY),
    sh: shell?.style.height || '-',
    st: (shell?.style.transform || '-').replace('translate3d(0px, ', 'y=').replace(', 0px)', ''),
  };
};
const fmt = (s: Snap) => `vv ${s.vh}@${s.vt} in ${s.ih} sy ${s.sy} | shell ${s.sh} ${s.st}`;
const same = (a: Snap, b: Snap) => a.vh === b.vh && a.vt === b.vt && a.ih === b.ih && a.sy === b.sy && a.sh === b.sh && a.st === b.st;

const ViewportDebug: React.FC = () => {
  const [now, setNow] = useState<Snap | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const t0 = useRef(performance.now());

  useEffect(() => {
    const vv = window.visualViewport;
    let last = snap();
    setNow(last);
    const push = (what: string) => {
      const s = snap();
      const ms = Math.round(performance.now() - t0.current);
      setLog(l => [`${ms} ${what} ${fmt(s)}`, ...l].slice(0, 10));
    };
    let raf = 0;
    const tick = () => {
      const s = snap();
      if (!same(s, last)) { last = s; setNow(s); push('frame'); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onVvResize = () => push('vv-resize');
    const onVvScroll = () => push('vv-scroll');
    const onWinScroll = () => push('win-scroll');
    const onKey = (e: KeyboardEvent) => push(`key ${e.key.length === 1 ? 'char' : e.key}`);
    const onInput = (e: Event) => push(`input ${(e as InputEvent).inputType ?? ''}`);
    const onComp = (e: CompositionEvent) => push(e.type.replace('composition', 'ime-'));
    const onFocus = (e: FocusEvent) => push(`focus ${(e.target as HTMLElement)?.tagName ?? ''}`);
    vv?.addEventListener('resize', onVvResize);
    vv?.addEventListener('scroll', onVvScroll);
    window.addEventListener('scroll', onWinScroll, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('compositionstart', onComp, true);
    document.addEventListener('compositionend', onComp, true);
    document.addEventListener('focusin', onFocus, true);
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', onVvResize);
      vv?.removeEventListener('scroll', onVvScroll);
      window.removeEventListener('scroll', onWinScroll, true);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('compositionstart', onComp, true);
      document.removeEventListener('compositionend', onComp, true);
      document.removeEventListener('focusin', onFocus, true);
    };
  }, []);

  return createPortal(
    <div
      aria-hidden="true"
      style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2147483647, pointerEvents: 'none', background: 'rgba(0,0,0,0.78)', color: '#7CFC9A', font: '10px/1.25 ui-monospace, Menlo, monospace', padding: '2px 4px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
    >
      {now ? `NOW ${fmt(now)}` : 'NOW -'}{'\n'}{log.join('\n')}
    </div>,
    document.body,
  );
};

export default ViewportDebug;
