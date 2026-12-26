'use client';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { evaluate } from '../lib/mathplot/expr';
import type { MathPlotData } from '../lib/mathplot/params';
import { areaSegments, areaValue, boundSlider, fmtBound, fmtPercent, fmtProb, fmtValue, normalYRange, probLabel, withAxis } from '../lib/mathplot/area';
import { autoYRange, fmtTick, niceTicks, piTicks, sampleCurve, type Pt } from '../lib/mathplot/sample';

/**
 * 수학 그래프 json:mathplot — 모델은 식·매개변수·범위만 주고, 좌표는 lib/mathplot 이 계산한다(PLAN_MATHPLOT_261213 §4).
 * 슬라이더 조작은 이 카드 안에서만 다시 계산한다(모델 재호출 없음). 저장된 대화는 최초 블록으로 다시 그린다.
 */

type Lang = 'ko' | 'en' | 'es' | 'fr';
const I18N: Record<Lang, { title: string; settings: string; reset: string; bad: string; legendHint: string; from: string; to: string; integral: string; area: string; prob: string; noValue: string }> = {
    ko: { title: '함수 그래프', settings: '그래프 설정', reset: '초기화', bad: '그릴 수 없는 식', legendHint: '범례를 누르면 숨기거나 보여요', from: '아래끝', to: '위끝', integral: '정적분', area: '넓이', prob: '확률', noValue: '이 구간에서는 값을 정할 수 없어요' },
    en: { title: 'Function graph', settings: 'Graph settings', reset: 'Reset', bad: 'Could not draw', legendHint: 'Tap a legend item to hide or show it', from: 'From', to: 'To', integral: 'Integral', area: 'Area', prob: 'Probability', noValue: 'No value can be given on this interval' },
    es: { title: 'Gráfica de funciones', settings: 'Ajustes', reset: 'Restablecer', bad: 'No se pudo dibujar', legendHint: 'Toca la leyenda para ocultar o mostrar', from: 'Desde', to: 'Hasta', integral: 'Integral', area: 'Área', prob: 'Probabilidad', noValue: 'No hay un valor definido en este intervalo' },
    fr: { title: 'Graphe de fonctions', settings: 'Réglages', reset: 'Réinitialiser', bad: 'Impossible à tracer', legendHint: 'Touchez la légende pour masquer ou afficher', from: 'De', to: 'À', integral: 'Intégrale', area: 'Aire', prob: 'Probabilité', noValue: 'Pas de valeur définie sur cet intervalle' },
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

const L = 36, R = 12, T = 10, B = 24;

const MathPlotRenderer: React.FC<{ data: MathPlotData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t = I18N[language] ?? I18N.ko;
    const narrow = useNarrow();
    const W = narrow ? 420 : 640, H = narrow ? 320 : 380, fs = narrow ? 13 : 11;
    const init = useMemo(() => Object.fromEntries(data.params.map((p) => [p.name, p.value])), [data.params]);
    const [scope, setScope] = useState<Record<string, number>>(init);
    const [hidden, setHidden] = useState<Set<number>>(() => new Set());
    const [open, setOpen] = useState(false);
    const { xMin, xMax } = data.view;
    const { area } = data, areaNode = area && data.curves[area.of].node;
    const [ends, setEnds] = useState({ from: area?.from ?? 0, to: area?.to ?? 0 });

    // y 범위는 처음 매개변수로 한 번 정한다 — 슬라이더를 움직일 때마다 축이 바뀌면 평행이동이 보이지 않는다
    const [yMin, yMax] = useMemo(() => {
        if (data.view.yMin !== undefined && data.view.yMax !== undefined) return [data.view.yMin, data.view.yMax];
        const ys: number[] = [];
        for (const c of data.curves) {
            if (!c.node) continue;
            for (let i = 0; i <= 240; i++) ys.push(evaluate(c.node, { ...init, x: xMin + ((xMax - xMin) * i) / 240 }));
        }
        if (area?.prob && areaNode && data.curves.length === 1) return normalYRange(areaNode, init);
        return area ? withAxis(autoYRange(ys)) : autoYRange(ys);
    }, [data, area, areaNode, init, xMin, xMax]);

    const pw = W - L - R, ph = H - T - B;
    const X = (x: number) => L + ((x - xMin) / (xMax - xMin)) * pw;
    const Y = (y: number) => T + ((yMax - y) / (yMax - yMin)) * ph;
    const segs = useMemo(() => data.curves.map((c) => (c.node ? sampleCurve(c.node, scope, xMin, xMax, pw * 1.5, yMax - yMin) : [])), [data.curves, scope, xMin, xMax, pw, yMin, yMax]);
    const value = useMemo(() => (area && areaNode ? areaValue(areaNode, scope, { ...ends, prob: area.prob }) : null), [area, areaNode, scope, ends]);
    const fills = useMemo(() => (areaNode && value ? areaSegments(areaNode, scope, ends, xMin, xMax, pw * 1.5, yMax - yMin) : []), [areaNode, value, scope, ends, xMin, xMax, pw, yMin, yMax]);
    const slider = boundSlider(xMin, xMax, data.piTicks);
    // 화면 밖으로 크게 나간 점은 잘라 둔다 — SVG 좌표가 수만 px 가 되면 일부 브라우저가 선을 그리지 않는다
    const clampY = (y: number) => Math.max(T - ph, Math.min(T + 2 * ph, Y(y)));
    const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${clampY(p.y).toFixed(1)}`).join('');

    const xt = data.piTicks ? piTicks(xMin, xMax, narrow ? 7 : 13) : niceTicks(xMin, xMax, narrow ? 5 : 8).map((v) => ({ v, label: fmtTick(v) }));
    const yt = niceTicks(yMin, yMax, 6);
    const x0 = xMin <= 0 && xMax >= 0 ? X(0) : null, y0 = yMin <= 0 && yMax >= 0 ? Y(0) : null;
    const axisY = y0 ?? T + ph, axisX = x0 ?? L;
    const clipId = `mp${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const bad = data.curves.filter((c) => c.error);

    return (
        <figure className="w-full my-4 sm:my-6 rounded-[2rem] border border-slate-200/50 dark:border-white/5 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/30 dark:shadow-none px-4 sm:px-6 py-4">
            <header className="flex items-start justify-between gap-3">
                <h3 className="break-keep text-[13px] sm:text-[15px] font-bold text-slate-800 dark:text-slate-100">{data.title || t.title}</h3>
                {(data.params.length > 0 || area) && (
                    <button onClick={() => { setScope(init); if (area) setEnds({ from: area.from, to: area.to }); }} className="flex-shrink-0 rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">↺ {t.reset}</button>
                )}
            </header>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={data.curves.map((c) => c.label).join(', ')} className="w-full h-auto mt-2 text-slate-500 dark:text-slate-400" data-mathplot>
                <defs><clipPath id={clipId}><rect x={L} y={T} width={pw} height={ph} /></clipPath>
                    {area && <>
                        <clipPath id={`${clipId}u`}><rect x={L} y={T} width={pw} height={Math.max(0, axisY - T)} /></clipPath>
                        <clipPath id={`${clipId}d`}><rect x={L} y={axisY} width={pw} height={Math.max(0, T + ph - axisY)} /></clipPath>
                    </>}
                </defs>
                {xt.map(({ v }) => <line key={`gx${v}`} x1={X(v)} x2={X(v)} y1={T} y2={T + ph} stroke="currentColor" strokeOpacity={0.12} />)}
                {yt.map((v) => <line key={`gy${v}`} x1={L} x2={L + pw} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity={0.12} />)}
                {/* 축 — 원점이 보이면 0 위치에, 아니면 테두리에. 수학 그래프는 축 위치가 읽는 기준이다 */}
                <line x1={L} x2={L + pw} y1={axisY} y2={axisY} stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} />
                <line x1={axisX} x2={axisX} y1={T} y2={T + ph} stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} />
                {xt.map(({ v, label }) => (v === 0 && x0 !== null && y0 !== null) ? null : (
                    <text key={`tx${v}`} x={X(v)} y={Math.min(T + ph + 15, axisY + 15)} fontSize={fs} textAnchor="middle" fill="currentColor">{label}</text>))}
                {yt.map((v) => (v === 0 && x0 !== null) ? null : (
                    <text key={`ty${v}`} x={Math.max(L - 4, axisX - 4)} y={Y(v) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{fmtTick(v)}</text>))}
                {x0 !== null && y0 !== null && <text x={x0 - 4} y={y0 + 14} fontSize={fs} textAnchor="end" fill="currentColor">O</text>}
                <text x={L + pw - 2} y={axisY - 5} fontSize={fs} textAnchor="end" fill="currentColor" fontStyle="italic">x</text>
                <text x={axisX + 5} y={T + 11} fontSize={fs} fill="currentColor" fontStyle="italic">y</text>
                {area && !hidden.has(area.of) && <g data-area>
                    {fills.map((s, i) => {
                        const d = `${path(s)}L${X(s[s.length - 1].x).toFixed(1)} ${axisY.toFixed(1)}L${X(s[0].x).toFixed(1)} ${axisY.toFixed(1)}Z`;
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
                    <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
                        className="w-full flex items-center justify-between text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300 min-h-8">
                        <span><i className="fa-solid fa-sliders mr-2" aria-hidden />{t.settings}</span>
                        <i className={`fa-solid fa-chevron-${open ? 'up' : 'down'} text-[10px]`} aria-hidden />
                    </button>
                    {open && data.params.map((p) => (
                        <label key={p.name} className="grid grid-cols-[3rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[11px] sm:text-[13px] min-h-9">
                            <span className="italic text-slate-600 dark:text-slate-300">{GREEK[p.name] ?? p.name}</span>
                            <input type="range" min={p.min} max={p.max} step={p.step} value={scope[p.name]} aria-label={p.name}
                                onChange={(e) => setScope((s) => ({ ...s, [p.name]: Number(e.target.value) }))} className="w-full min-w-0 accent-violet-500" />
                            <b className="tabular-nums text-right text-slate-800 dark:text-slate-100">{fmtTick(scope[p.name])}</b>
                        </label>))}
                </div>
            )}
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
