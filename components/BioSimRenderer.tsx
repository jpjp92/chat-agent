'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { hodgkinHuxley, type HHParams } from '../lib/biosim/hodgkin-huxley';
import { HH_RANGE, MAX_BIOSIM_CARDS, P_RANGE, maxDur, withObserveTime, type BioSimData } from '../lib/biosim/params';
import { genotypeGrid, hwFreqs, hwTest, type HWParams } from '../lib/biosim/hardy-weinberg';
import { lotkaVolterra, type LVParams } from '../lib/biosim/lotka-volterra';
import { generationsTo, selection, type Fitness, type SelParams } from '../lib/biosim/selection';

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
        hwTitle: '하디-바인베르크 평형', hwSub: '한 유전자 · 두 대립유전자 A·a', pA: 'A 빈도 p',
        hwGrid: '100명 중', obs: '관찰', exp: '기대', pHat: 'A 빈도 p̂', chi2: 'χ² (자유도 1)', pVal: 'p 값',
        inEq: '평형에서 벗어났다고 보기 어려움 (p ≥ 0.05)', outEq: '평형에서 벗어남 (p < 0.05)',
        hwBasis: 'p² + 2pq + q² = 1 · 무작위 교배·선택·이동·돌연변이 없음·큰 집단 가정',
        hwTestBasis: 'χ² = Σ(관찰 − 기대)²/기대, 자유도 1(유전자형 3 − 1 − 추정한 p 1)',
        smallExp: '기대 수 5 미만인 칸이 있어 χ² 근사가 부정확할 수 있음',
        selTitle: '자연선택과 대립유전자 빈도', selSub: '한 유전자 · 세대별 변화', p0: '처음 A 빈도', fit: (g: string) => `적합도 ${g}`,
        after: (g: number) => `${g}세대 뒤 A 빈도`, outcome: '결과', wbar: '평균 적합도 w̄', gen: '세대',
        neutral: '변화 없음(중립)', fixTo: (a: string, g: number | null) => (g === null ? `${a} 쪽으로 증가` : `${a} 99% · ${g}세대`),
        stableEq: (p: string) => `안정 평형 p* = ${p}`, unstableEq: (p: string, a: string) => `p* ${p} 불안정 → ${a} 고정`, unstable: '불안정',
        selBasis: "p' = (p²·w_AA + pq·w_Aa) / w̄ · 상대 적합도(최댓값 1) · 무한 집단(부동·돌연변이·이동 없음)",
        lvTitle: '포식자와 먹이의 개체수', lvSub: '로트카–볼테라 모형', prey: '먹이', pred: '포식자',
        growth: (n: string) => `${n} 증가율`, predation: '포식률', death: (n: string) => `${n} 사망률`,
        period: '주기', mean: (n: string) => `${n} 평균`, avg: '평균', lvTime: '시간',
        lvBasis: 'dN/dt = rN − aNP · dP/dt = e·aNP − mP · 먹이의 먹이는 무한, 이동·질병·계절 없음',
    },
    en: {
        hhTitle: 'Neuron action potential', hhSub: 'Hodgkin–Huxley model', reset: 'Reset', basis: 'How it is computed',
        I: 'Stimulus current', dur: 'Stimulus length', ttx: 'TTX (blocks Na⁺ channels)', stim: 'stimulus',
        peak: 'Peak Vm', min: 'Lowest Vm', spikes: 'Action potentials', times: (n: number) => `${n}`, none: 'none',
        vm: 'Membrane potential Vm (mV)', g: 'Conductance (mS/cm²)', time: 'Time (ms)',
        hhBasis: 'HH (1952) standard parameters · rest −65 mV · Euler dt 0.01 ms',
        hwTitle: 'Hardy–Weinberg equilibrium', hwSub: 'One gene · two alleles A, a', pA: 'Frequency of A (p)',
        hwGrid: 'Out of 100', obs: 'observed', exp: 'expected', pHat: 'Frequency of A (p̂)', chi2: 'χ² (df 1)', pVal: 'p-value',
        inEq: 'No evidence of departure from equilibrium (p ≥ 0.05)', outEq: 'Departs from equilibrium (p < 0.05)',
        hwBasis: 'p² + 2pq + q² = 1 · random mating, no selection, migration or mutation, large population',
        hwTestBasis: 'χ² = Σ(observed − expected)²/expected, df 1 (3 genotypes − 1 − estimated p)',
        smallExp: 'An expected count is below 5, so the χ² approximation may be poor',
        selTitle: 'Natural selection and allele frequency', selSub: 'One gene · change over generations', p0: 'Starting frequency of A', fit: (g: string) => `Fitness ${g}`,
        after: (g: number) => `A after ${g} generations`, outcome: 'Outcome', wbar: 'Mean fitness w̄', gen: 'Generation',
        neutral: 'No change (neutral)', fixTo: (a: string, g: number | null) => (g === null ? `${a} increasing` : `${a} 99% · gen ${g}`),
        stableEq: (p: string) => `Stable equilibrium p* = ${p}`, unstableEq: (p: string, a: string) => `Unstable p* ${p} → ${a} fixes`, unstable: 'unstable',
        selBasis: "p' = (p²·w_AA + pq·w_Aa) / w̄ · relative fitness (max 1) · infinite population (no drift, mutation or migration)",
        lvTitle: 'Predator and prey populations', lvSub: 'Lotka–Volterra model', prey: 'Prey', pred: 'Predator',
        growth: (n: string) => `${n} growth rate`, predation: 'Predation rate', death: (n: string) => `${n} death rate`,
        period: 'Period', mean: (n: string) => `Mean ${n}`, avg: 'mean', lvTime: 'Time',
        lvBasis: 'dN/dt = rN − aNP · dP/dt = e·aNP − mP · unlimited food for prey, no migration, disease or seasons',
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

const Slider: React.FC<{ label: string; value: number; range: readonly [number, number]; step: number; unit: string; onChange: (n: number) => void; fmt?: (n: number) => string }> =
    ({ label, value, range, step, unit, onChange, fmt }) => (
    <label className="grid grid-cols-[5rem_minmax(0,1fr)_4.5rem] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-[11px] sm:text-[13px] min-h-9 min-w-0">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <input type="range" min={range[0]} max={range[1]} step={step} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))}
            className="w-full min-w-0 accent-indigo-500" />
        <b className="tabular-nums text-right text-slate-800 dark:text-slate-100">{fmt ? fmt(value) : value}{unit}</b>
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

const GT = { AA: '#6366f1', Aa: '#22b8cf', aa: '#e8963c' } as const;
const GKEYS = ['AA', 'Aa', 'aa'] as const;
// 1% 아래(희귀 열성 질환)는 유효숫자 2자리 — 0.0% 로 보이면 보인자 계산의 요점이 사라진다
const pct = (v: number) => (v * 100 >= 1 || v === 0 ? `${(v * 100).toFixed(1)}%` : `${(v * 100).toPrecision(2)}%`);
const f3 = (v: number) => v.toFixed(3);

/** p 에 따른 p²·2pq·q² 곡선과 현재 p 커서 — 평형 모드·관찰 모드가 같이 쓴다 */
const HWCurves: React.FC<{ x0: number; y0: number; w: number; h: number; p: number; fs: number; label: string }> = ({ x0, y0, w, h, p, fs, label }) => {
    const X = (v: number) => x0 + w * v, Y = (v: number) => y0 + h * (1 - v);
    const curve = (fn: (v: number) => number) => Array.from({ length: 101 }, (_, i) => i / 100).map((v, i) => `${i ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(fn(v)).toFixed(1)}`).join('');
    const f = hwFreqs(p);
    const fns = { AA: (v: number) => v * v, Aa: (v: number) => 2 * v * (1 - v), aa: (v: number) => (1 - v) ** 2 };
    const name = { AA: 'AA p²', Aa: 'Aa 2pq', aa: 'aa q²' };
    return (
        <g>
            {[0, 0.5, 1].map(v => <g key={v}>
                <line x1={x0} x2={x0 + w} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity={0.18} />
                <text x={x0 - 5} y={Y(v) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{v}</text>
                <text x={X(v)} y={y0 + h + 14} fontSize={fs} textAnchor="middle" fill="currentColor">{v}</text></g>)}
            {GKEYS.map(k => <path key={k} d={curve(fns[k])} fill="none" stroke={GT[k]} strokeWidth={2} />)}
            <line x1={X(p)} x2={X(p)} y1={y0} y2={y0 + h} stroke="currentColor" strokeDasharray="3 3" />
            {GKEYS.map(k => <circle key={k} cx={X(p)} cy={Y(f[k])} r={4} fill={GT[k]} />)}
            <g fontSize={fs}>{GKEYS.map((k, i) => <text key={k} x={x0 + 4 + i * (w / 3)} y={y0 - 6} fill={GT[k]}>{name[k]}</text>)}</g>
            <text x={x0 + w / 2} y={y0 + h + 28} fontSize={fs} textAnchor="middle" fill="currentColor">{label}</text>
        </g>
    );
};

const HWView: React.FC<{ init: HWParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [p, setP] = useState(init.p);
    const narrow = useNarrow();
    const fs = narrow ? 13 : 11;
    const obs = init.observed;
    const test = useMemo(() => (obs ? hwTest(obs) : null), [obs]);
    const pp = test ? test.p : p;
    const f = hwFreqs(pp);
    const grid = genotypeGrid(f);
    // 넓은 화면은 왼쪽 격자(또는 막대)·오른쪽 곡선, 폰은 위아래
    const W = narrow ? 440 : 640, H = narrow ? 470 : 260;
    const left = { x: narrow ? 120 : 24, y: 26, size: 200 };
    const curveBox = narrow ? { x0: 48, y0: 270, w: 370, h: 150 } : { x0: 290, y0: 30, w: 330, h: 180 };
    const cells = GKEYS.flatMap(k => Array.from({ length: grid[k] }, () => k));
    const small = test ? GKEYS.some(k => test.expected[k] < 5) : false;
    const metrics: [string, string][] = test
        ? [[t.pHat, f3(test.p)], [t.chi2, test.chi2.toFixed(2)], [t.pVal, test.pValue < 0.001 ? '< 0.001' : test.pValue.toFixed(3)]]
        : [['AA (p²)', pct(f.AA)], ['Aa (2pq)', pct(f.Aa)], ['aa (q²)', pct(f.aa)]];
    const maxBar = test ? Math.max(...GKEYS.flatMap(k => [obs![k], test.expected[k]]), 1) : 1;
    return (
        <Block title={title || t.hwTitle} sub={t.hwSub} t={t} onReset={() => setP(init.p)} metrics={metrics}
            basis={test ? `${t.hwBasis} · ${t.hwTestBasis}${small ? ` · ${t.smallExp}` : ''}` : t.hwBasis}
            controls={test
                ? <p className={`text-[11px] sm:text-[13px] font-semibold ${test.pValue < 0.05 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>{test.pValue < 0.05 ? t.outEq : t.inEq}</p>
                : <Slider label={t.pA} value={p} range={P_RANGE} step={0.001} unit="" fmt={f3} onChange={setP} />}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.hwTitle}: ${metrics.map(m => m.join(' ')).join(', ')}`} className="w-full h-auto text-slate-500 dark:text-slate-400">
                {test ? (
                    <g>
                        {GKEYS.map((k, i) => {
                            const gx = left.x + i * 70, bh = (v: number) => (left.size - 20) * v / maxBar, base = left.y + left.size - 10;
                            return <g key={k}>
                                <rect x={gx} y={base - bh(obs![k])} width={26} height={bh(obs![k])} fill={GT[k]} />
                                <rect x={gx + 28} y={base - bh(test.expected[k])} width={26} height={bh(test.expected[k])} fill="none" stroke={GT[k]} strokeWidth={1.5} strokeDasharray="3 2" />
                                <text x={gx + 27} y={base + 14} fontSize={fs} textAnchor="middle" fill="currentColor">{k}</text>
                                <text x={gx + 13} y={base - bh(obs![k]) - 3} fontSize={fs - 2} textAnchor="middle" fill="currentColor">{obs![k]}</text>
                                <text x={gx + 41} y={base - bh(test.expected[k]) - 3} fontSize={fs - 2} textAnchor="middle" fill="currentColor">{test.expected[k].toFixed(1)}</text>
                            </g>;
                        })}
                        <text x={left.x} y={left.y - 8} fontSize={fs} fill="currentColor">■ {t.obs} · ▭ {t.exp}</text>
                    </g>
                ) : (
                    <g>
                        <text x={left.x} y={left.y - 8} fontSize={fs} fill="currentColor">{t.hwGrid}: AA {grid.AA} · Aa {grid.Aa} · aa {grid.aa}</text>
                        {cells.map((k, i) => <circle key={i} cx={left.x + 10 + (i % 10) * 20} cy={left.y + 10 + Math.floor(i / 10) * 20} r={8} fill={GT[k]} />)}
                    </g>
                )}
                <HWCurves {...curveBox} p={pp} fs={fs} label={t.pA} />
            </svg>
        </Block>
    );
};

const SelectionView: React.FC<{ init: SelParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [p0, setP0] = useState(init.p0);
    const [w, setW] = useState<Fitness>(init.fitness);
    const narrow = useNarrow();
    const W = narrow ? 440 : 640, H = 260, fs = narrow ? 13 : 11;
    const G = init.generations;
    const r = useMemo(() => selection({ p0, fitness: w, generations: G }), [p0, w, G]);
    const last = r.p[r.p.length - 1];
    const x0 = 44, y0 = 24, pw = W - x0 - 16, ph = H - y0 - 44;
    const X = (g: number) => x0 + pw * g / G, Y = (v: number) => y0 + ph * (1 - v);
    const line = (fn: (v: number) => number) => r.p.map((v, g) => `${g ? 'L' : 'M'}${X(g).toFixed(1)} ${Y(fn(v)).toFixed(1)}`).join('');
    const eq = r.equilibrium && r.equilibrium.p > 0 && r.equilibrium.p < 1 ? r.equilibrium : null;
    const outcome = r.kind === 'neutral' ? t.neutral
        : r.kind === 'directional' ? t.fixTo(r.favored!, generationsTo(r.p, 0.99, r.favored!))
                // 저우성은 시작점이 p* 의 어느 쪽이냐로 고정되는 대립유전자가 갈린다
        : eq ? (eq.stable ? t.stableEq(f3(eq.p)) : t.unstableEq(f3(eq.p), p0 > eq.p ? 'A' : 'a')) : t.neutral;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(v => Math.round(G * v));
    return (
        <Block title={title || t.selTitle} sub={t.selSub} t={t} basis={t.selBasis} onReset={() => { setP0(init.p0); setW(init.fitness); }}
            metrics={[[t.after(G), f3(last)], [t.outcome, outcome], [t.wbar, f3(r.wbar[r.wbar.length - 1])]]}
            controls={<>
                <Slider label={t.p0} value={p0} range={[0.01, 0.99]} step={0.01} unit="" fmt={v => v.toFixed(2)} onChange={setP0} />
                {GKEYS.map(k => <Slider key={k} label={t.fit(k)} value={w[k]} range={[0, 1]} step={0.01} unit="" fmt={f3} onChange={v => setW({ ...w, [k]: v })} />)}
            </>}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.selTitle}: ${t.after(G)} ${f3(last)}, ${outcome}`} className="w-full h-auto text-slate-500 dark:text-slate-400">
                {[0, 0.5, 1].map(v => <g key={v}>
                    <line x1={x0} x2={x0 + pw} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity={0.18} />
                    <text x={x0 - 6} y={Y(v) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{v}</text></g>)}
                {eq && <g>
                    <line x1={x0} x2={x0 + pw} y1={Y(eq.p)} y2={Y(eq.p)} stroke="currentColor" strokeDasharray={eq.stable ? '6 4' : '2 4'} />
                    <text x={x0 + pw - 2} y={Y(eq.p) - 4} fontSize={fs} textAnchor="end" fill="currentColor">p* {f3(eq.p)}{eq.stable ? '' : ` (${t.unstable})`}</text>
                </g>}
                <path d={line(v => 1 - v)} fill="none" stroke={GT.aa} strokeWidth={1.5} strokeOpacity={0.7} />
                <path d={line(v => v)} fill="none" stroke={GT.AA} strokeWidth={2.5} />
                <g fontSize={fs}>
                    <line x1={x0 + 4} x2={x0 + 20} y1={y0 - 10} y2={y0 - 10} stroke={GT.AA} strokeWidth={2.5} /><text x={x0 + 24} y={y0 - 6} fill={GT.AA}>A (p)</text>
                    <line x1={x0 + 74} x2={x0 + 90} y1={y0 - 10} y2={y0 - 10} stroke={GT.aa} strokeWidth={1.5} /><text x={x0 + 94} y={y0 - 6} fill={GT.aa}>a (q)</text>
                </g>
                {ticks.map(v => <text key={v} x={X(v)} y={y0 + ph + 15} fontSize={fs} textAnchor="middle" fill="currentColor">{v}</text>)}
                <text x={x0 + pw / 2} y={H - 4} fontSize={fs} textAnchor="middle" fill="currentColor">{t.gen}</text>
            </svg>
        </Block>
    );
};

const PREY = '#22b8cf', PRED = '#e8963c';
/** 개체수·계수는 자릿수가 넓다 — 유효숫자 3자리, 천 단위 쉼표 */
const sig = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : String(Number(v.toPrecision(3))));
/** 눈금이 1·2·5 로 떨어지는 축의 위 끝 */
const niceTop = (v: number) => {
    const e = 10 ** Math.floor(Math.log10(v));
    return [1, 2, 4, 5, 10].map(k => k * e).find(k => k >= v) ?? v;
};

const LotkaVolterraView: React.FC<{ init: LVParams; title?: string; t: T }> = ({ init, title, t }) => {
    const [p, setP] = useState(init);
    const narrow = useNarrow();
    const W = narrow ? 440 : 640, fs = narrow ? 13 : 11;
    const r = useMemo(() => lotkaVolterra(p), [p]);
    const prey = p.preyName ?? t.prey, pred = p.predName ?? t.pred;
    // 먹이 1000·포식자 50 처럼 크기가 다르면 한 축에서는 포식자가 바닥에 깔린다 — 두 칸에 나눠 제 눈금으로
    const x0 = 58, pw = W - x0 - 14, ph = 112, rows = [{ k: 'prey', y0: 26, name: prey, color: PREY }, { k: 'pred', y0: 178, name: pred, color: PRED }] as const;
    const HT = 334, X = (v: number) => x0 + pw * v / p.T;
    // 간격 0.02배의 눈금에 처음 값이 정확히 놓이는 범위
    const near = (v: number): [number, number] => [v * 0.34, v * 3];
    const period = r.period ? sig(r.period) : t.none;
    return (
        <Block title={title || t.lvTitle} sub={t.lvSub} t={t} basis={t.lvBasis} onReset={() => setP(init)}
            metrics={[[t.period, period], [t.mean(prey), sig(r.equilibrium.prey)], [t.mean(pred), sig(r.equilibrium.pred)]]}
            controls={<>
                <Slider label={t.growth(prey)} value={p.growth} range={near(init.growth)} step={init.growth / 50} unit="" fmt={sig} onChange={growth => setP({ ...p, growth })} />
                <Slider label={t.predation} value={p.predation} range={near(init.predation)} step={init.predation / 50} unit="" fmt={sig} onChange={predation => setP({ ...p, predation })} />
                <Slider label={t.death(pred)} value={p.death} range={near(init.death)} step={init.death / 50} unit="" fmt={sig} onChange={death => setP({ ...p, death })} />
            </>}>
            <svg viewBox={`0 0 ${W} ${HT}`} role="img" aria-label={`${title || t.lvTitle}: ${t.period} ${period}`} className="w-full h-auto text-slate-500 dark:text-slate-400">
                {rows.map(({ k, y0, name, color }) => {
                    const top = niceTop(Math.max(...r.samples.map(s => s[k]), r.equilibrium[k]) * 1.02), Y = (v: number) => y0 + ph * (1 - v / top);
                    return <g key={k}>
                        <text x={x0} y={y0 - 8} fontSize={fs} fontWeight={600} fill={color}>{name}</text>
                        {[0, 0.5, 1].map(f => <g key={f}>
                            <line x1={x0} x2={x0 + pw} y1={Y(top * f)} y2={Y(top * f)} stroke="currentColor" strokeOpacity={0.18} />
                            <text x={x0 - 6} y={Y(top * f) + 4} fontSize={fs} textAnchor="end" fill="currentColor">{sig(top * f)}</text></g>)}
                        <line x1={x0} x2={x0 + pw} y1={Y(r.equilibrium[k])} y2={Y(r.equilibrium[k])} stroke={color} strokeDasharray="5 4" strokeOpacity={0.8} />
                        <path d={r.samples.map((s, i) => `${i ? 'L' : 'M'}${X(s.t).toFixed(1)} ${Y(s[k]).toFixed(1)}`).join('')} fill="none" stroke={color} strokeWidth={2.5} />
                    </g>;
                })}
                {/* 먹이가 가장 많은 때를 아래 칸까지 잇는다 — 포식자는 그 뒤에 가장 많아진다 */}
                {r.preyPeaks.map(v => <line key={v} x1={X(v)} x2={X(v)} y1={rows[0].y0} y2={rows[1].y0 + ph} stroke="currentColor" strokeOpacity={0.45} strokeDasharray="2 4" />)}
                <g fontSize={fs} fill="currentColor">
                    <line x1={x0 + pw - 52} x2={x0 + pw - 32} y1={14} y2={14} stroke="currentColor" strokeDasharray="5 4" /><text x={x0 + pw} y={18} textAnchor="end">{t.avg}</text>
                </g>
                {[0, 0.25, 0.5, 0.75, 1].map(f => <text key={f} x={X(p.T * f)} y={rows[1].y0 + ph + 16} fontSize={fs} textAnchor="middle" fill="currentColor">{sig(p.T * f)}</text>)}
                <text x={x0 + pw / 2} y={HT - 6} fontSize={fs} textAnchor="middle" fill="currentColor">{t.lvTime}</text>
            </svg>
        </Block>
    );
};

const BioSimRenderer: React.FC<{ data: BioSimData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t = pick(language);
    if (data.type === 'hodgkin-huxley') return <HHView init={data.parameters} title={data.title} t={t} />;
    if (data.type === 'hardy-weinberg') return <HWView init={data.parameters} title={data.title} t={t} />;
    if (data.type === 'selection') return <SelectionView init={data.parameters} title={data.title} t={t} />;
    if (data.type === 'lotka-volterra') return <LotkaVolterraView init={data.parameters} title={data.title} t={t} />;
    return null;
};

/** 그릴 수 없는 블록(모르는 type) — 본문이 "슬라이더로 조절해 보세요"라고 했어도 빈자리로 두지 않고 지원 범위를 알린다 */
const UNSUPPORTED: Record<Lang, string> = {
    ko: '이 시뮬레이션은 아직 지원하지 않아요. 지금은 뉴런 활동전위·하디-바인베르크·자연선택·포식자와 먹이만 그릴 수 있어요.',
    en: 'This simulation is not supported yet. For now: neuron action potential, Hardy–Weinberg, natural selection, and predator–prey.',
    es: 'Esta simulación aún no está disponible. Por ahora: potencial de acción neuronal, Hardy–Weinberg, selección natural y depredador–presa.',
    fr: 'Cette simulation n’est pas encore prise en charge. Pour l’instant : potentiel d’action neuronal, Hardy–Weinberg, sélection naturelle et prédateur–proie.',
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
