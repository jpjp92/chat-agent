'use client';
import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { evaluate } from '../lib/mathplot/expr';
import type { MathPlotData } from '../lib/mathplot/params';
import { areaSegments, areaValue, boundSlider, fmtBound, fmtPercent, fmtProb, fmtValue, normalYRange, probLabel, withAxis } from '../lib/mathplot/area';
import { fmtCoord, fmtPoint, keyPoints, pointCount, type KeyPoints } from '../lib/mathplot/points';
import { autoYRange, fmtTick, niceTicks, piTicks, sampleCurve, tickLabels, type Pt } from '../lib/mathplot/sample';
import { ZOOM_STEP, canZoom, homeFocus, panWin, zoomFocus, zoomWin, type Win } from '../lib/mathplot/zoom';

/**
 * 수학 그래프 json:mathplot — 모델은 식·매개변수·범위만 주고, 좌표는 lib/mathplot 이 계산한다(PLAN_MATHPLOT_261213 §4).
 * 슬라이더 조작은 이 카드 안에서만 다시 계산한다(모델 재호출 없음). 저장된 대화는 최초 블록으로 다시 그린다.
 */

type Lang = 'ko' | 'en' | 'es' | 'fr';
const I18N: Record<Lang, { title: string; zoomIn: string; zoomOut: string; settings: string; reset: string; bad: string; legendHint: string; from: string; to: string; integral: string; area: string; prob: string; noValue: string;
    points: string; vertex: string; extrema: string; max: string; min: string; xInt: string; yInt: string; cross: string; asym: string; none: string }> = {
    ko: { title: '함수 그래프', zoomIn: '확대', zoomOut: '축소', settings: '그래프 설정', reset: '초기화', bad: '그릴 수 없는 식', legendHint: '범례를 누르면 숨기거나 보여요', from: '아래끝', to: '위끝', integral: '정적분', area: '넓이', prob: '확률', noValue: '이 구간에서는 값을 정할 수 없어요',
        points: '특징점', vertex: '꼭짓점', extrema: '극대·극소', max: '극대', min: '극소', xInt: 'x절편', yInt: 'y절편', cross: '교점', asym: '점근선', none: '보이는 범위에 없음' },
    en: { title: 'Function graph', zoomIn: 'Zoom in', zoomOut: 'Zoom out', settings: 'Graph settings', reset: 'Reset', bad: 'Could not draw', legendHint: 'Tap a legend item to hide or show it', from: 'From', to: 'To', integral: 'Integral', area: 'Area', prob: 'Probability', noValue: 'No value can be given on this interval',
        points: 'Key points', vertex: 'Vertex', extrema: 'Extrema', max: 'max', min: 'min', xInt: 'x-intercepts', yInt: 'y-intercept', cross: 'Crossings', asym: 'Asymptotes', none: 'None in view' },
    es: { title: 'Gráfica de funciones', zoomIn: 'Acercar', zoomOut: 'Alejar', settings: 'Ajustes', reset: 'Restablecer', bad: 'No se pudo dibujar', legendHint: 'Toca la leyenda para ocultar o mostrar', from: 'Desde', to: 'Hasta', integral: 'Integral', area: 'Área', prob: 'Probabilidad', noValue: 'No hay un valor definido en este intervalo',
        points: 'Puntos clave', vertex: 'Vértice', extrema: 'Extremos', max: 'máx', min: 'mín', xInt: 'Cortes con x', yInt: 'Corte con y', cross: 'Intersecciones', asym: 'Asíntotas', none: 'Ninguno a la vista' },
    fr: { title: 'Graphe de fonctions', zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière', settings: 'Réglages', reset: 'Réinitialiser', bad: 'Impossible à tracer', legendHint: 'Touchez la légende pour masquer ou afficher', from: 'De', to: 'À', integral: 'Intégrale', area: 'Aire', prob: 'Probabilité', noValue: 'Pas de valeur définie sur cet intervalle',
        points: 'Points clés', vertex: 'Sommet', extrema: 'Extremums', max: 'max', min: 'min', xInt: 'Zéros', yInt: 'Ordonnée à 0', cross: 'Intersections', asym: 'Asymptotes', none: 'Aucun à l’écran' },
};

// 6색 — 다크·라이트 모두 배경 대비가 나는 채도(물리·생물 카드 색과 겹치지 않게 보라·초록·파랑 계열부터)
const COLORS = ['#8b5cf6', '#10b981', '#0ea5e9', '#f59e0b', '#ec4899', '#64748b'];

// 축 아래 칠 — 정적분에서 빼지는 부분
const BELOW = '#f97316';
const GREEK: Record<string, string> = { mu: 'μ', sigma: 'σ' };

const useNarrow = () => {
    const [narrow, setNarrow] = useState(false);
    useEffect(() => {
        const q = window.matchMedia('(max-width: 640px)');
        const on = () => setNarrow(q.matches);
        on();
        q.addEventListener('change', on);
        return () => q.removeEventListener('change', on);
    }, []);
    return narrow;
};

type RowId = 'extrema' | 'xInt' | 'yInt' | 'cross' | 'asym';
const rowSize = (k: KeyPoints): Record<RowId, number> => ({ extrema: k.extrema.length, xInt: k.xInt.length, yInt: k.yInt.length, cross: k.cross.length, asym: k.vAsym.length + k.hAsym.length });
/** 처음부터 점을 켜는 한도 — 넘으면 점이 곡선을 가린다 */
const AUTO_POINTS = 12, AUTO_CURVES = 3;

const Fold: React.FC<{ icon: string; label: string; open: boolean; onToggle: () => void }> = ({ icon, label, open, onToggle }) => (
    <button type="button" onClick={onToggle} aria-expanded={open}
        className="w-full flex items-center justify-between text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300 min-h-8">
        <span><i className={`fa-solid ${icon} mr-2`} aria-hidden />{label}</span>
        <i className={`fa-solid fa-chevron-${open ? 'up' : 'down'} text-[10px]`} aria-hidden />
    </button>
);

const axisLine = (at: number | null) => (at === null ? { strokeOpacity: 0.2, strokeWidth: 1 } : { strokeOpacity: 0.6, strokeWidth: 1.2 });

const L = 36, R = 12, T = 10, B = 24;

const MathPlotRenderer: React.FC<{ data: MathPlotData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t = I18N[language] ?? I18N.ko;
    const narrow = useNarrow();
    const W = narrow ? 420 : 640, H = narrow ? 320 : 380, fs = narrow ? 13 : 11;
    const init = useMemo(() => Object.fromEntries(data.params.map((p) => [p.name, p.value])), [data.params]);
    const [scope, setScope] = useState<Record<string, number>>(init);
    const [hidden, setHidden] = useState<Set<number>>(() => new Set());
    const { area } = data, areaNode = area && data.curves[area.of].node;
    // 넓이 카드에서 움직일 것은 구간 끝이다 — 식의 매개변수는 접어 둔다
    const [open, setOpen] = useState(!area);
    const [ends, setEnds] = useState({ from: area?.from ?? 0, to: area?.to ?? 0 });

    // y 범위는 처음 매개변수로 한 번 정한다 — 슬라이더를 움직일 때마다 축이 바뀌면 평행이동이 보이지 않는다
    const home = useMemo<Win>(() => {
        const { xMin, xMax } = data.view, win = ([yMin, yMax]: [number, number]): Win => ({ xMin, xMax, yMin, yMax });
        if (data.view.yMin !== undefined && data.view.yMax !== undefined) return win([data.view.yMin, data.view.yMax]);
        const ys: number[] = [];
        for (const c of data.curves) {
            if (!c.node) continue;
            for (let i = 0; i <= 240; i++) ys.push(evaluate(c.node, { ...init, x: xMin + ((xMax - xMin) * i) / 240 }));
        }
        if (area?.prob && areaNode && data.curves.length === 1) return win(normalYRange(areaNode, init));
        return win(area ? withAxis(autoYRange(ys)) : autoYRange(ys));
    }, [data, area, areaNode, init]);
    // null 이면 처음 범위. 확대·이동은 이 창만 바꾸고 식·값은 그대로다
    const [moved, setMoved] = useState<Win | null>(null);
    const view = moved ?? home, { xMin, xMax, yMin, yMax } = view;

    // 켤지·어떤 줄을 둘지는 처음 값으로 한 번만 — 슬라이더로 근이 사라져도 줄이 남아야 아래 칸이 밀리지 않는다
    const first = useMemo(() => keyPoints(data.curves, init, home, data.piTicks), [data, init, home]);
    const [marks, setMarks] = useState(() => !area && data.curves.filter((c) => c.node).length <= AUTO_CURVES && pointCount(first) <= AUTO_POINTS);
    const [picked, setPicked] = useState<string | null>(null);
    // 곡선을 먼저 그리고 점은 뒤따라 — 폰에서 슬라이더가 끊기지 않게
    const late = useDeferredValue(useMemo(() => ({ scope, view }), [scope, view]));
    const pts = useMemo(() => (marks ? keyPoints(data.curves.map((c, i) => ({ node: c.node, hidden: hidden.has(i) })), late.scope, late.view, data.piTicks) : null), [marks, data, hidden, late]);
    // 옮기다 새로 나온 종류의 줄은 남겨 둔다 — 끄는 동안 줄이 생겼다 없어지면 카드 높이가 흔들린다
    const [seen, setSeen] = useState<ReadonlySet<RowId>>(() => new Set());
    // 뒤따르는 계산이 따라잡았을 때만 더한다 — 초기화 직후의 옛 결과로 지운 줄이 되살아나지 않게
    if (pts && late.view === view && late.scope === scope) {
        const fresh = (Object.entries(rowSize(pts)) as [RowId, number][]).filter(([id, n]) => n && !seen.has(id)).map(([id]) => id);
        if (fresh.length) setSeen(new Set([...seen, ...fresh]));
    }

    const pw = W - L - R, ph = H - T - B;
    const X = (x: number) => L + ((x - xMin) / (xMax - xMin)) * pw;
    const Y = (y: number) => T + ((yMax - y) / (yMax - yMin)) * ph;
    const segs = useMemo(() => data.curves.map((c) => (c.node ? sampleCurve(c.node, scope, xMin, xMax, pw * 1.5, yMax - yMin) : [])), [data.curves, scope, xMin, xMax, pw, yMin, yMax]);
    const value = useMemo(() => (area && areaNode ? areaValue(areaNode, scope, { ...ends, prob: area.prob }) : null), [area, areaNode, scope, ends]);
    const fills = useMemo(() => (areaNode && value ? areaSegments(areaNode, scope, ends, xMin, xMax, pw * 1.5, yMax - yMin) : []), [areaNode, value, scope, ends, xMin, xMax, pw, yMin, yMax]);
    const slider = boundSlider(home.xMin, home.xMax, data.piTicks);
    // 화면 밖으로 크게 나간 점은 잘라 둔다 — SVG 좌표가 수만 px 가 되면 일부 브라우저가 선을 그리지 않는다
    const clampY = (y: number) => Math.max(T - ph, Math.min(T + 2 * ph, Y(y)));
    const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${clampY(p.y).toFixed(1)}`).join('');

    const plain = (ticks: number[]) => { const labels = tickLabels(ticks); return ticks.map((v, i) => ({ v, label: labels[i] })); };
    // 좁게 확대하면 화면에 π 눈금이 없을 수 있다 — 그때는 소수 눈금
    const pit = data.piTicks ? piTicks(xMin, xMax, narrow ? 7 : 13) : [];
    const xt = pit.length > 1 ? pit : plain(niceTicks(xMin, xMax, narrow ? 5 : 8));
    const yt = plain(niceTicks(yMin, yMax, 6));
    const x0 = xMin <= 0 && xMax >= 0 ? X(0) : null, y0 = yMin <= 0 && yMax >= 0 ? Y(0) : null;
    const axisY = y0 ?? T + ph, axisX = x0 ?? L;
    // 넓이의 바닥은 늘 y = 0 — 화면 밖이면 가까운 쪽 끝에서 자른다(테두리 축을 쓰면 위아래 색이 뒤바뀐다)
    const floorY = Math.max(T, Math.min(T + ph, Y(0)));
    // y 숫자가 왼쪽 여백보다 길면 축 오른쪽에 쓴다 — 잘린 숫자는 틀리게 읽힌다
    const yInside = axisX - 6 < Math.max(...yt.map((k) => [...k.label].reduce((w, c) => w + (c === '.' ? 0.28 : 0.57), 0))) * fs;
    const clipId = `mp${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const bad = data.curves.filter((c) => c.error);
    const pi = data.piTicks, color = (i: number) => COLORS[i % COLORS.length], many = data.curves.filter((c) => c.node).length > 1;
    // 그래프에는 점만, 값은 아래 표에 — 좌표를 그래프에 쓰면 폰에서 겹치고 슬라이더를 움직일 때 튄다
    const rows = pts && (() => {
        const was = rowSize(first), now = rowSize(pts), shape = pts.extrema.length ? pts.extrema : first.extrema, vertex = shape.every((e) => e.kind === 'vertex');
        const all: { id: RowId; name: string; items: { text: string; of?: number; x?: number; y?: number }[] }[] = [
            { id: 'extrema', name: vertex ? t.vertex : t.extrema, items: pts.extrema.map((p) => ({ ...p, text: `${vertex ? '' : `${p.kind === 'min' ? t.min : p.kind === 'max' ? t.max : t.vertex} `}${fmtPoint(p, pi)}` })) },
            { id: 'xInt', name: t.xInt, items: pts.xInt.map((p) => ({ ...p, text: fmtCoord(p.x, pi) })) },
            { id: 'yInt', name: t.yInt, items: pts.yInt.map((p) => ({ ...p, text: fmtCoord(p.y) })) },
            { id: 'cross', name: t.cross, items: pts.cross.map((p) => ({ x: p.x, y: p.y, text: fmtPoint(p, pi) })) },
            { id: 'asym', name: t.asym, items: [...pts.vAsym.map((p) => ({ of: p.of, text: `x = ${fmtCoord(p.x, pi)}` })), ...pts.hAsym.map((p) => ({ of: p.of, text: `y = ${fmtCoord(p.y)}` }))] },
        ];
        return all.filter((r) => was[r.id] || now[r.id] || seen.has(r.id));
    })();

    const svgRef = useRef<SVGSVGElement>(null);
    const drag = useRef<{ id: number; x: number; y: number; from: Win } | null>(null);
    const show = (next: (w: Win) => Win) => { setMoved((m) => next(m ?? home)); setPicked(null); };
    const zoom = (by: number) => {
        const focus = () => zoomFocus(view, segs.filter((_, i) => !hidden.has(i)).flat(), area && !hidden.has(area.of) ? fills : [], pts ? [...pts.cross, ...pts.extrema, ...pts.xInt, ...pts.yInt] : []);
        const at = (by < 1 && homeFocus(view, home)) || focus();
        drag.current = null;
        show((w) => zoomWin(w, home, by, at));
    };
    const can = canZoom(view, home);
    const reset = () => { setScope(init); setPicked(null); setMoved(null); setSeen(new Set()); if (area) setEnds({ from: area.from, to: area.to }); };

    // 그냥 휠은 페이지 스크롤에 양보하고 Ctrl/⌘+휠(트랙패드 핀치 포함)만 확대한다. preventDefault 를 쓰려고 passive: false 로 직접 등록
    useEffect(() => {
        const el = svgRef.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const r = el.getBoundingClientRect(), k = W / r.width, unit = (v: number) => Math.max(0, Math.min(1, v));
            const at = { x: unit(((e.clientX - r.left) * k - L) / pw), y: unit(((e.clientY - r.top) * k - T) / ph) };
            drag.current = null;
            setPicked(null);
            setMoved((m) => zoomWin(m ?? home, home, Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.008), at));
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [home, W, pw, ph]);

    const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (!e.isPrimary || e.button !== 0) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: view };
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const k = W / e.currentTarget.getBoundingClientRect().width;
        // 손가락은 가로만 — 세로는 페이지 스크롤이 가져간다(touch-action)
        const dx = (e.clientX - d.x) * k, dy = e.pointerType === 'mouse' ? (e.clientY - d.y) * k : 0;
        if (dx || dy) show(() => panWin(d.from, dx / pw, dy / ph));
    };
    const onUp = () => { drag.current = null; };
    const tool = 'flex-shrink-0 h-8 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 disabled:opacity-40';

    return (
        <figure className="w-full my-4 sm:my-6 rounded-[2rem] border border-slate-200/50 dark:border-white/5 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/30 dark:shadow-none px-4 sm:px-6 py-4">
            <header className="flex items-start justify-between gap-3">
                <h3 className="break-keep text-[13px] sm:text-[15px] font-bold text-slate-800 dark:text-slate-100">{data.title || t.title}</h3>
                <div className="flex flex-shrink-0 items-center gap-1.5">
                    <button type="button" onClick={() => zoom(1 / ZOOM_STEP)} disabled={!can.out} aria-label={t.zoomOut} title={t.zoomOut} className={`${tool} w-8 text-[11px]`}><i className="fa-solid fa-minus" aria-hidden /></button>
                    <button type="button" onClick={() => zoom(ZOOM_STEP)} disabled={!can.in} aria-label={t.zoomIn} title={t.zoomIn} className={`${tool} w-8 text-[11px]`}><i className="fa-solid fa-plus" aria-hidden /></button>
                    <button type="button" onClick={reset} className={`${tool} px-2 text-[10px] sm:text-[11px]`}>↺ {t.reset}</button>
                </div>
            </header>
            <svg ref={svgRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ touchAction: 'pan-y pinch-zoom' }}
                viewBox={`0 0 ${W} ${H}`} role="img" aria-label={data.curves.map((c) => c.label).join(', ')} className="w-full h-auto mt-2 select-none cursor-grab active:cursor-grabbing text-slate-500 dark:text-slate-400" data-mathplot>
                <defs><clipPath id={clipId}><rect x={L} y={T} width={pw} height={ph} /></clipPath>
                    {area && <>
                        <clipPath id={`${clipId}u`}><rect x={L} y={T} width={pw} height={floorY - T} /></clipPath>
                        <clipPath id={`${clipId}d`}><rect x={L} y={floorY} width={pw} height={T + ph - floorY} /></clipPath>
                    </>}
                </defs>
                {xt.map(({ v }) => <line key={`gx${v}`} x1={X(v)} x2={X(v)} y1={T} y2={T + ph} stroke="currentColor" strokeOpacity={0.12} />)}
                {yt.map(({ v }) => <line key={`gy${v}`} x1={L} x2={L + pw} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity={0.12} />)}
                {/* 축 — 0 이 보이면 그 자리에. 안 보이면 흐린 테두리만 두고 이름을 뺀다: 진하면 y = 1 같은 자리가 x축으로 읽힌다 */}
                <line x1={L} x2={L + pw} y1={axisY} y2={axisY} stroke="currentColor" {...axisLine(y0)} />
                <line x1={axisX} x2={axisX} y1={T} y2={T + ph} stroke="currentColor" {...axisLine(x0)} />
                {xt.map(({ v, label }) => (v === 0 && x0 !== null && y0 !== null) ? null : (
                    <text key={`tx${v}`} x={X(v)} y={Math.min(T + ph + 15, axisY + 15)} fontSize={fs} textAnchor="middle" fill="currentColor">{label}</text>))}
                {yt.map(({ v, label }) => (v === 0 && x0 !== null) ? null : (
                    <text key={`ty${v}`} x={yInside ? axisX + 4 : axisX - 4} y={Y(v) + 4} fontSize={fs} textAnchor={yInside ? 'start' : 'end'} fill="currentColor">{label}</text>))}
                {x0 !== null && y0 !== null && <text x={x0 - 4} y={y0 + 14} fontSize={fs} textAnchor="end" fill="currentColor">O</text>}
                {y0 !== null && <text x={L + pw - 2} y={axisY - 5} fontSize={fs} textAnchor="end" fill="currentColor" fontStyle="italic">x</text>}
                {x0 !== null && <text x={axisX + 5} y={T + 11} fontSize={fs} fill="currentColor" fontStyle="italic">y</text>}
                {area && !hidden.has(area.of) && <g data-area>
                    {fills.map((s, i) => {
                        const d = `${path(s)}L${X(s[s.length - 1].x).toFixed(1)} ${floorY.toFixed(1)}L${X(s[0].x).toFixed(1)} ${floorY.toFixed(1)}Z`;
                        return <React.Fragment key={i}>
                            <path d={d} fill={COLORS[area.of]} fillOpacity={0.28} clipPath={`url(#${clipId}u)`} />
                            <path d={d} fill={BELOW} fillOpacity={0.32} clipPath={`url(#${clipId}d)`} />
                        </React.Fragment>;
                    })}
                    {[ends.from, ends.to].map((v, i) => v >= xMin && v <= xMax && <line key={i} x1={X(v)} x2={X(v)} y1={T} y2={T + ph} stroke={COLORS[area.of]} strokeOpacity={0.75} strokeDasharray="4 4" />)}
                </g>}
                <g clipPath={`url(#${clipId})`} fill="none" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round">
                    {segs.map((ss, i) => hidden.has(i) ? null : ss.map((s, k) => <path key={`${i}-${k}`} d={path(s)} stroke={COLORS[i % COLORS.length]} />))}
                </g>
                {pts && <g clipPath={`url(#${clipId})`} strokeDasharray="6 5" strokeWidth={1.4} strokeOpacity={0.6} data-asymptotes>
                    {pts.vAsym.filter((p) => p.x >= xMin && p.x <= xMax).map((p, i) => <line key={`v${i}`} x1={X(p.x)} x2={X(p.x)} y1={T} y2={T + ph} stroke={color(p.of)} />)}
                    {pts.hAsym.filter((p) => p.y >= yMin && p.y <= yMax).map((p, i) => <line key={`h${i}`} x1={L} x2={L + pw} y1={Y(p.y)} y2={Y(p.y)} stroke={color(p.of)} />)}
                </g>}
                {rows && <g data-points>
                    {rows.flatMap((r) => r.items.map((p, i) => {
                        if (p.x === undefined || p.y === undefined || p.x < xMin || p.x > xMax || p.y < yMin || p.y > yMax) return null;
                        const id = `${r.id}${i}`, on = picked === id;
                        return <circle key={id} cx={X(p.x)} cy={Y(p.y)} r={(narrow ? 5 : 4) * (on ? 1.8 : 1)} fill={p.of === undefined ? '#475569' : color(p.of)} stroke="#fff" strokeWidth={on ? 2.4 : 1.6} />;
                    }))}
                </g>}
            </svg>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1" title={t.legendHint}>
                {data.curves.map((c, i) => c.node && (
                    <button key={i} type="button" aria-pressed={!hidden.has(i)}
                        onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                        className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs ${hidden.has(i) ? 'opacity-40 line-through' : ''} text-slate-700 dark:text-slate-200`}>
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{c.label}
                    </button>))}
            </div>
            {bad.length > 0 && (
                <p className="mt-1 text-[10px] sm:text-[11px] text-amber-600 dark:text-amber-400 break-keep">
                    {t.bad}: {bad.map((c) => `${c.expr || c.label} (${c.error})`).join(' · ')}
                </p>
            )}
            {area && (
                <div className="mt-2 border-t border-slate-200/70 dark:border-white/10 pt-2">
                    {(['from', 'to'] as const).map((k) => (
                        <label key={k} className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[11px] sm:text-[13px] min-h-9">
                            <span className="text-slate-600 dark:text-slate-300">{t[k]}</span>
                            {Number.isFinite(ends[k])
                                ? <input type="range" {...slider} value={ends[k]} aria-label={t[k]} aria-valuetext={fmtBound(ends[k], data.piTicks)}
                                    onChange={(e) => setEnds((s) => ({ ...s, [k]: Number(e.target.value) }))} className="w-full min-w-0 accent-violet-500" />
                                : <span />}
                            <b className="tabular-nums text-right text-slate-800 dark:text-slate-100">{fmtBound(ends[k], data.piTicks)}</b>
                        </label>))}
                    <dl className="mt-1 grid grid-cols-2 gap-1.5 min-h-[3.25rem] sm:min-h-14" data-area-value>
                        {!value ? <p className="col-span-2 self-center text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300 break-keep">{t.noValue}</p>
                            : (area.prob ? [[probLabel(ends.from, ends.to), fmtProb(value.area)], [t.prob, fmtPercent(value.area)]]
                                : [[t.integral, fmtValue(value.signed)], [t.area, fmtValue(value.area)]]).map(([k, v]) => (
                                <div key={k} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-1.5 min-w-0">
                                    <dt className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">{k}</dt>
                                    <dd className="text-[13px] sm:text-[15px] font-bold tabular-nums text-slate-800 dark:text-slate-100">{v}</dd>
                                </div>))}
                    </dl>
                </div>
            )}
            {data.params.length > 0 && (
                <div className="mt-2 border-t border-slate-200/70 dark:border-white/10 pt-2">
                    <Fold icon="fa-sliders" label={t.settings} open={open} onToggle={() => setOpen((o) => !o)} />
                    {open && data.params.map((p) => (
                        <label key={p.name} className="grid grid-cols-[3rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[11px] sm:text-[13px] min-h-9">
                            <span className="italic text-slate-600 dark:text-slate-300">{GREEK[p.name] ?? p.name}</span>
                            <input type="range" min={p.min} max={p.max} step={p.step} value={scope[p.name]} aria-label={p.name}
                                onChange={(e) => setScope((s) => ({ ...s, [p.name]: Number(e.target.value) }))} className="w-full min-w-0 accent-violet-500" />
                            <b className="tabular-nums text-right text-slate-800 dark:text-slate-100">{fmtTick(scope[p.name])}</b>
                        </label>))}
                </div>
            )}
            <div className="mt-2 border-t border-slate-200/70 dark:border-white/10 pt-2">
                <Fold icon="fa-location-crosshairs" label={t.points} open={marks} onToggle={() => { setMarks((m) => !m); setPicked(null); }} />
                {/* 줄마다 한 줄 고정, 넘치면 옆으로 민다 — 줄이 늘었다 줄면 카드 높이가 흔들린다 */}
                {rows && <dl className="text-[11px] sm:text-[13px]" data-point-table>
                    {rows.map((r) => (
                        <div key={r.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 h-8">
                            <dt className="text-slate-600 dark:text-slate-300 truncate">{r.name}</dt>
                            <dd className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] tabular-nums text-slate-800 dark:text-slate-100">
                                {!r.items.length ? <span className="text-slate-500 dark:text-slate-400">{t.none}</span> : r.items.map((p, i) => {
                                    const id = `${r.id}${i}`, body = <>{many && p.of !== undefined && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color(p.of) }} />}{p.text}</>;
                                    return p.x === undefined ? <span key={id} className="inline-flex items-center gap-1 px-1.5 font-semibold">{body}</span> : (
                                        <button key={id} type="button" aria-pressed={picked === id} onClick={() => setPicked((k) => (k === id ? null : id))}
                                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${picked === id ? 'bg-violet-100 dark:bg-violet-500/25' : ''}`}>{body}</button>);
                                })}
                            </dd>
                        </div>))}
                </dl>}
            </div>
        </figure>
    );
};

const UNSUPPORTED: Record<Lang, string> = {
    ko: '이 그래프의 식을 읽지 못했어요. 식을 조금 바꿔 다시 요청해 주세요.',
    en: 'Could not read the expressions for this graph. Try asking again with a simpler expression.',
    es: 'No se pudieron leer las expresiones de esta gráfica. Vuelve a pedirla con una expresión más simple.',
    fr: 'Impossible de lire les expressions de ce graphe. Redemandez avec une expression plus simple.',
};
export const MathPlotUnsupportedNotice: React.FC<{ language?: Lang }> = ({ language = 'ko' }) => (
    <div className="w-full my-4 rounded-2xl border border-dashed border-slate-300 dark:border-white/10 px-4 py-3 text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
        <i className="fa-solid fa-square-root-variable mr-2" aria-hidden />{UNSUPPORTED[language] ?? UNSUPPORTED.ko}
    </div>
);

export default MathPlotRenderer;
