'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { hodgkinHuxley, type HHParams } from '../lib/biosim/hodgkin-huxley';
import { HH_RANGE, MAX_BIOSIM_CARDS, maxDur, withObserveTime, type BioSimData } from '../lib/biosim/params';

/**
 * 생물 시각화 json:biosim — 공통 블록 틀(제목·요약 숫자·그림·조작·계산 근거) + 모델별 SVG.
 * 숫자는 lib/biosim 이 계산하고 여기서는 그리기만 한다(PLAN_BIO_DIAGRAM_261129 §6).
 */

type Lang = 'ko' | 'en' | 'es' | 'fr';

const I18N = {
    ko: {
        hhTitle: '뉴런 활동전위', hhSub: 'Hodgkin–Huxley 모형', reset: '초기화', basis: '계산 근거',
        I: '자극 전류', dur: '자극 길이', ttx: 'TTX 처리(나트륨 통로 차단)', stim: '자극',
        peak: '최고 막전위', min: '최저 막전위', spikes: '활동전위', times: (n: number) => `${n}회`, none: '없음',
        vm: '막전위 Vm (mV)', g: '컨덕턴스 (mS/cm²)', time: '시간 (ms)',
        hhBasis: 'HH(1952) 표준 매개변수 · 휴지 −65 mV · 오일러 dt 0.01 ms',
    },
    en: {
        hhTitle: 'Neuron action potential', hhSub: 'Hodgkin–Huxley model', reset: 'Reset', basis: 'How it is computed',
        I: 'Stimulus current', dur: 'Stimulus length', ttx: 'TTX (blocks Na⁺ channels)', stim: 'stimulus',
        peak: 'Peak Vm', min: 'Lowest Vm', spikes: 'Action potentials', times: (n: number) => `${n}`, none: 'none',
        vm: 'Membrane potential Vm (mV)', g: 'Conductance (mS/cm²)', time: 'Time (ms)',
        hhBasis: 'HH (1952) standard parameters · rest −65 mV · Euler dt 0.01 ms',
    },
};
type T = typeof I18N.ko;
const pick = (l: Lang): T => (l === 'ko' ? I18N.ko : I18N.en);

const NA = '#e0558b', K = '#5aa9f0', STIM = '#8b5cf6';

// 폰 폭에선 좁은 viewBox 로 그린다 — 640 폭을 340px 에 넣으면 글자가 6px 가 된다(물리 도해와 같은 판단)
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

const Slider: React.FC<{ label: string; value: number; range: readonly [number, number]; step: number; unit: string; onChange: (n: number) => void }> =
    ({ label, value, range, step, unit, onChange }) => (
    <label className="grid grid-cols-[5rem_minmax(0,1fr)_4.5rem] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-[11px] sm:text-[13px] min-h-9 min-w-0">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <input type="range" min={range[0]} max={range[1]} step={step} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))}
            className="w-full min-w-0 accent-indigo-500" />
        <b className="tabular-nums text-right text-slate-800 dark:text-slate-100">{value}{unit}</b>
    </label>
);

/** 공통 블록 틀 — 모델이 늘어도 겉모양은 같다 */
const Block: React.FC<{ title: string; sub: string; metrics: [string, string][]; basis: string; t: T; onReset: () => void;
    controls: React.ReactNode; children: React.ReactNode }> = ({ title, sub, metrics, basis, t, onReset, controls, children }) => {
    // 매개변수 JSON 은 보이지 않는다 — 요약 숫자·슬라이더·계산 근거와 겹친다
    return (
        <figure className="w-full my-4 sm:my-6 rounded-[2rem] border border-slate-200/50 dark:border-white/5 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/30 dark:shadow-none px-4 sm:px-6 py-4">
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="break-keep text-[13px] sm:text-[15px] font-bold text-slate-800 dark:text-slate-100">{title}</h3>
                    <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400">{sub}</p>
                </div>
                <button onClick={onReset} className="flex-shrink-0 rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">↺ {t.reset}</button>
            </header>
            <dl className="grid grid-cols-3 gap-1.5 sm:gap-2 mt-2">
                {metrics.map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-slate-50 dark:bg-white/[0.05] px-2 sm:px-3 py-1 sm:py-2 min-w-0">
                        <dt className="text-[9px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">{k}</dt>
                        <dd className="text-xs sm:text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{v}</dd>
                    </div>))}
            </dl>
            <div className="mt-2 overflow-x-auto">{children}</div>
            <div className="mt-2 flex flex-col gap-0.5">{controls}</div>
            <p className="mt-2 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 break-keep">{t.basis}: {basis}</p>
        </figure>
    );
};

const L = 48, R = 14, TOP = 12, MID = 196, H = 330, B = 34;

const HHView: React.FC<{ init: HHParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [p, setP] = useState(init);
    const narrow = useNarrow();
    const W = narrow ? 440 : 640, fs = narrow ? 13 : 11;
    const r = useMemo(() => hodgkinHuxley(p), [p]);
    const X = (ms: number) => L + (W - L - R) * ms / p.T;
    const Yv = (v: number) => TOP + (MID - TOP - 14) * (60 - v) / 150;
    const gMax = 40, Yg = (g: number) => H - B - (H - MID - B) * Math.min(g, gMax) / gMax;
    const path = (y: (s: (typeof r.samples)[number]) => number) => r.samples.map((s, i) => `${i ? 'L' : 'M'}${X(s.t).toFixed(1)} ${y(s).toFixed(1)}`).join('');
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(p.T * f));
    return (
        <Block title={title || t.hhTitle} sub={t.hhSub} t={t} basis={t.hhBasis} onReset={() => setP(init)}
            metrics={[[t.peak, `${r.peak.toFixed(0)} mV`], [t.min, `${r.min.toFixed(0)} mV`], [t.spikes, r.spikes ? t.times(r.spikes) : t.none]]}
            controls={<>
                <Slider label={t.I} value={p.I} range={HH_RANGE.I} step={1} unit=" µA/cm²" onChange={I => setP({ ...p, I })} />
                <Slider label={t.dur} value={p.dur} range={[Math.min(0.5, init.dur), maxDur(p.start)]} step={0.5} unit=" ms" onChange={dur => setP(withObserveTime({ ...p, dur }))} />
                <label className="flex items-center gap-2 text-[11px] sm:text-[13px] text-slate-600 dark:text-slate-300 min-h-9">
                    <input type="checkbox" checked={p.ttx} onChange={e => setP({ ...p, ttx: e.target.checked })} className="accent-indigo-500" />{t.ttx}
                </label>
            </>}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.hhTitle}: ${t.peak} ${r.peak.toFixed(0)} mV`} className="w-full h-auto text-slate-500 dark:text-slate-400">
                <rect x={X(p.start)} y={TOP} width={Math.max(1.5, X(p.start + p.dur) - X(p.start))} height={H - B - TOP} fill={STIM} opacity={0.12} />
                <text x={X(p.start) + 4} y={TOP + 10} fontSize={fs} fill={STIM}>{t.stim}</text>
                {[50, 0, -50, -90].map(v => <g key={v}>
                    <line x1={L} x2={W - R} y1={Yv(v)} y2={Yv(v)} stroke="currentColor" strokeOpacity={0.18} />
                    <text x={L - 6} y={Yv(v) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{v}</text></g>)}
                <path d={path(s => Yv(s.v))} fill="none" stroke="currentColor" className="text-slate-800 dark:text-slate-100" strokeWidth={2} />
                <text x={12} y={(TOP + MID) / 2} fontSize={fs} textAnchor="middle" fill="currentColor" transform={`rotate(-90 12 ${(TOP + MID) / 2})`}>{t.vm}</text>
                {[0, 20, 40].map(g => <g key={g}>
                    <line x1={L} x2={W - R} y1={Yg(g)} y2={Yg(g)} stroke="currentColor" strokeOpacity={0.18} />
                    <text x={L - 6} y={Yg(g) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{g}</text></g>)}
                <path d={path(s => Yg(s.gNa))} fill="none" stroke={NA} strokeWidth={2} />
                <path d={path(s => Yg(s.gK))} fill="none" stroke={K} strokeWidth={2} />
                <text x={12} y={(MID + H - B) / 2} fontSize={fs} textAnchor="middle" fill="currentColor" transform={`rotate(-90 12 ${(MID + H - B) / 2})`}>g</text>
                {/* 범례는 두 그림 사이 빈 띠에 — g 그림 안에 두면 연속 발화 때 gNa 정점(~36)이 덮는다 */}
                <g fontSize={fs}>
                    <line x1={W - R - 104} x2={W - R - 88} y1={MID - 6} y2={MID - 6} stroke={NA} strokeWidth={2.5} /><text x={W - R - 84} y={MID - 2} fill={NA}>gNa</text>
                    <line x1={W - R - 50} x2={W - R - 34} y1={MID - 6} y2={MID - 6} stroke={K} strokeWidth={2.5} /><text x={W - R - 30} y={MID - 2} fill={K}>gK</text>
                </g>
                {ticks.map(v => <text key={v} x={X(v)} y={H - B + 15} fontSize={fs} textAnchor="middle" fill="currentColor">{v}</text>)}
                <text x={(L + W - R) / 2} y={H - 3} fontSize={fs} textAnchor="middle" fill="currentColor">{t.time}</text>
            </svg>
        </Block>
    );
};

const BioSimRenderer: React.FC<{ data: BioSimData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t = pick(language);
    if (data.type === 'hodgkin-huxley') return <HHView init={data.parameters} title={data.title} t={t} />;
    return null;
};

/** 그릴 수 없는 블록(모르는 type) — 본문이 "슬라이더로 조절해 보세요"라고 했어도 빈자리로 두지 않고 지원 범위를 알린다 */
const UNSUPPORTED: Record<Lang, string> = {
    ko: '이 시뮬레이션은 아직 지원하지 않아요. 지금은 뉴런 활동전위(Hodgkin–Huxley)만 그릴 수 있어요.',
    en: 'This simulation is not supported yet. Only the neuron action potential (Hodgkin–Huxley) can be drawn for now.',
    es: 'Esta simulación aún no está disponible. Por ahora solo se puede dibujar el potencial de acción neuronal (Hodgkin–Huxley).',
    fr: 'Cette simulation n’est pas encore prise en charge. Seul le potentiel d’action neuronal (Hodgkin–Huxley) peut être tracé pour l’instant.',
};
export const BioSimUnsupportedNotice: React.FC<{ language?: Lang }> = ({ language = 'ko' }) => (
    <div className="w-full my-4 rounded-2xl border border-dashed border-slate-300 dark:border-white/10 px-4 py-3 text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
        <i className="fa-solid fa-flask mr-2" aria-hidden />{UNSUPPORTED[language] ?? UNSUPPORTED.ko}
    </div>
);

const LIMIT: Record<Lang, string> = {
    ko: `한 답에 시뮬레이션 카드는 ${MAX_BIOSIM_CARDS}개까지 보여요. 나머지 조건은 다시 요청해 주세요.`,
    en: `Up to ${MAX_BIOSIM_CARDS} simulation cards are shown per answer. Ask again for the other conditions.`,
    es: `Se muestran hasta ${MAX_BIOSIM_CARDS} tarjetas de simulación por respuesta. Pide de nuevo las demás condiciones.`,
    fr: `Jusqu’à ${MAX_BIOSIM_CARDS} cartes de simulation par réponse. Redemandez les autres conditions.`,
};
export const BioSimLimitNotice: React.FC<{ language?: Lang }> = ({ language = 'ko' }) => (
    <div className="w-full my-4 rounded-2xl border border-dashed border-slate-300 dark:border-white/10 px-4 py-3 text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
        <i className="fa-solid fa-layer-group mr-2" aria-hidden />{LIMIT[language] ?? LIMIT.ko}
    </div>
);

export default BioSimRenderer;
