import { useEffect, useRef, useState } from 'react';
import { clockAt } from '../../lib/simclock';

/**
 * 카드 재생 상태 — 진행률(frac)은 카드가 가진다(시간 슬라이더·초기화도 같은 값을 쓰므로). 훅은 rAF 로 그 값을 움직이기만 한다.
 * - 멈추거나 시간 슬라이더로 옮긴 자리에서만 이어서, 처음 보이는 자리나 초기화 뒤엔 처음부터.
 * - 동작 줄이기 설정이면 움직이지 않고 끝 순간으로 — 도해·수치는 재생 없이도 다 보인다.
 */
export const useSimClock = (durationMs: number, frac: number, setFrac: (f: number) => void) => {
    const [playing, setPlaying] = useState(false);
    const fromRef = useRef(0);
    const resumeRef = useRef(false);
    useEffect(() => {
        if (!playing) return;
        const from = fromRef.current;
        let id = 0, t0 = -1;
        const tick = (ts: number) => {
            if (t0 < 0) t0 = ts;
            const f = clockAt(ts - t0, { durationMs, from });
            setFrac(f);
            if (f >= 1) { resumeRef.current = false; setPlaying(false); } else id = requestAnimationFrame(tick);
        };
        id = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(id);
    }, [playing, durationMs, setFrac]);
    const toggle = () => {
        if (playing) { resumeRef.current = true; setPlaying(false); return; }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setFrac(1); return; }
        const from = resumeRef.current && frac < 1 ? frac : 0;
        fromRef.current = from;
        setFrac(from);
        setPlaying(true);
    };
    /** 시간 슬라이더로 옮김 — 멈추고, 다음 ▶ 는 여기서 이어서 */
    const seek = (f: number) => { resumeRef.current = true; setPlaying(false); setFrac(f); };
    /** 조건 변경·초기화 — 멈추고, 다음 ▶ 는 처음부터 */
    const reset = (f: number) => { resumeRef.current = false; setPlaying(false); setFrac(f); };
    return { playing, toggle, seek, reset };
};
