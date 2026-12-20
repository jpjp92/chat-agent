import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as NGL from 'ngl';
import { buildCrystal, nearestNeighbor, formulaOf, CRYSTAL_DEFS } from '../lib/crystal/structure';
import { crystalToPdb } from '../lib/crystal/pdb';
import type { CrystalData } from '../lib/crystal/params';
import { viewerBackground, nglBackground, clearNglCanvas } from '../lib/viz-theme';

type Lang = 'ko' | 'en' | 'es' | 'fr';

/** 역할별 색·크기 — 원소가 아니라 결정 안의 자리를 구분해 보여 준다(범례와 같은 값) */
const ROLE_STYLE: Record<string, { color: string; radius: number }> = {
    A: { color: '#f59e0b', radius: 0.55 },
    B: { color: '#3b82f6', radius: 0.32 },
    X: { color: '#ef4444', radius: 0.42 },
    M: { color: '#8b5cf6', radius: 0.45 },
};
// 다크에선 보라(M)가 남색 배경에 묻혀 한 단계 밝게
const roleColor = (r: string, isDark: boolean) => (r === 'M' && isDark ? '#a78bfa' : (ROLE_STYLE[r] ?? ROLE_STYLE.M).color);
const BOND_COLOR = '#94a3b8';
/** 첫 시점 — 정면이면 깊이가 안 보이고 중심 원자가 앞 원자에 가린다(12-11 화면 확인) */
const START_ROTATION: [number, number, number] = [0.45, -0.6, 0];
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const subscript = (formula: string) => formula.replace(/\d/g, d => SUB[Number(d)]);
const hexRgb = (hex: string): [number, number, number] =>
    [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/**
 * 단위격자 상자를 직접 그린다 — NGL `unitcell` 표현은 colorValue·radiusSize 를 받기만 하고 그릴 때
 * 넘기지 않아(2.5, `t.unitcell.getData(t)`) 늘 주황 기본값이라 A 자리(주황)와 겹쳐 보였다.
 */
const cellShape = (a: number, color: string) => {
    const shape = new NGL.Shape('unitcell');
    const rgb = hexRgb(color);
    const c = [0, a];
    for (const x of c) for (const y of c) for (const z of c) {
        if (x === 0) shape.addCylinder([x, y, z], [a, y, z], rgb, 0.03, '');
        if (y === 0) shape.addCylinder([x, y, z], [x, a, z], rgb, 0.03, '');
        if (z === 0) shape.addCylinder([x, y, z], [x, y, a], rgb, 0.03, '');
    }
    return shape;
};

const I18N: Record<Lang, {
    model: string; perovskiteNote: string; idealNote: string; cells: string; spin: string; reset: string; snapshot: string;
    lattice: string; coordination: string; z: string; bond: string; source: { table: string; model: string; default: string };
    roles: Record<string, string>; computed: string;
}> = {
    ko: {
        model: '이상적 입방정 모형', perovskiteNote: '실제 물질은 온도에 따라 팔면체가 기울어 입방정이 아닐 수 있습니다.',
        idealNote: '이상적 결정 모형입니다.', cells: '격자', spin: '회전', reset: '시점 초기화', snapshot: '이미지 저장',
        lattice: '격자 상수 a', coordination: '배위수', z: '격자당 화학식 수 Z', bond: '결합 길이',
        source: { table: '문헌값', model: '근사', default: '예시 값' },
        roles: { A: 'A 자리', B: 'B 자리', X: 'X 자리', M: '양이온·금속' }, computed: '좌표·결합·배위수는 유형과 격자 상수로 계산했습니다.',
    },
    en: {
        model: 'Ideal cubic model', perovskiteNote: 'Real materials may tilt their octahedra and lose cubic symmetry depending on temperature.',
        idealNote: 'Ideal crystal model.', cells: 'Cells', spin: 'Spin', reset: 'Reset view', snapshot: 'Save image',
        lattice: 'Lattice constant a', coordination: 'Coordination', z: 'Formula units Z', bond: 'Bond length',
        source: { table: 'reference', model: 'approx.', default: 'example' },
        roles: { A: 'A site', B: 'B site', X: 'X site', M: 'Cation / metal' }, computed: 'Coordinates, bonds and coordination are computed from the type and lattice constant.',
    },
    es: {
        model: 'Modelo cúbico ideal', perovskiteNote: 'En materiales reales los octaedros pueden inclinarse y perder la simetría cúbica según la temperatura.',
        idealNote: 'Modelo cristalino ideal.', cells: 'Celdas', spin: 'Girar', reset: 'Restablecer vista', snapshot: 'Guardar imagen',
        lattice: 'Constante de red a', coordination: 'Coordinación', z: 'Unidades fórmula Z', bond: 'Longitud de enlace',
        source: { table: 'referencia', model: 'aprox.', default: 'ejemplo' },
        roles: { A: 'Sitio A', B: 'Sitio B', X: 'Sitio X', M: 'Catión / metal' }, computed: 'Coordenadas, enlaces y coordinación se calculan a partir del tipo y la constante de red.',
    },
    fr: {
        model: 'Modèle cubique idéal', perovskiteNote: 'Dans les matériaux réels, les octaèdres peuvent s’incliner et perdre la symétrie cubique selon la température.',
        idealNote: 'Modèle cristallin idéal.', cells: 'Mailles', spin: 'Rotation', reset: 'Réinitialiser la vue', snapshot: 'Enregistrer l’image',
        lattice: 'Paramètre de maille a', coordination: 'Coordinence', z: 'Unités formulaires Z', bond: 'Longueur de liaison',
        source: { table: 'référence', model: 'approx.', default: 'exemple' },
        roles: { A: 'Site A', B: 'Site B', X: 'Site X', M: 'Cation / métal' }, computed: 'Coordonnées, liaisons et coordinence sont calculées à partir du type et du paramètre de maille.',
    },
};

const useIsDark = () => {
    const [isDark, setIsDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const check = () => setIsDark(document.documentElement.classList.contains('dark'));
        const obs = new MutationObserver(check);
        obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, []);
    return isDark;
};

const CrystalRenderer: React.FC<{ data: CrystalData; language?: Lang }> = ({ data, language = 'ko' }) => {
    const t = I18N[language] ?? I18N.en;
    const stageRef = useRef<HTMLDivElement>(null);
    const stage = useRef<NGL.Stage | null>(null);
    const disposeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [cells, setCells] = useState<1 | 2>(1);
    const [spin, setSpin] = useState(true);
    const isDark = useIsDark();
    const bg = nglBackground(isDark);

    const { type, elements, a } = data;
    const roles = CRYSTAL_DEFS[type].roles;
    const pdb = useMemo(() => crystalToPdb(buildCrystal(type, elements, a, cells)), [type, elements, a, cells]);
    const { formula, z } = formulaOf(type, elements);
    const coordination = roles.map(r => ({ role: r, ...nearestNeighbor(type, r, a) }));
    const bonded = CRYSTAL_DEFS[type].bonds[0];
    const bondLength = bonded ? nearestNeighbor(type, bonded[0], a).distance : null;

    useEffect(() => {
        if (!stageRef.current) return;
        if (!stage.current) stage.current = new NGL.Stage(stageRef.current, { backgroundColor: bg, sampleLevel: 0, tooltip: false });
        clearNglCanvas(stage.current);
        const s = stage.current;
        let cancelled = false;
        s.removeAllComponents();
        s.loadFile(new Blob([pdb], { type: 'text/plain' }), { ext: 'pdb', name: formula }).then((comp: any) => {
            if (cancelled || !comp) return;
            // 역할마다 따로 그린다 — 원소 선택(_EL)으로 색·크기를 자리 기준으로 준다
            for (const r of roles) {
                const st = ROLE_STYLE[r] ?? ROLE_STYLE.M;
                comp.addRepresentation('spacefill', { sele: `_${elements[r].toUpperCase()}`, color: roleColor(r, isDark), radiusType: 'size', radiusSize: st.radius });
            }
            if (bonded) comp.addRepresentation('licorice', { color: BOND_COLOR, radiusType: 'size', radiusSize: 0.08 });
            const cell = s.addComponentFromObject(cellShape(a, isDark ? '#cbd5e1' : '#475569'));
            cell?.addRepresentation('buffer', {});
            for (const c of [comp, cell]) c?.setRotation(START_ROTATION);
            comp.autoView(0);
            s.handleResize();
        });
        const ro = new ResizeObserver(() => s.handleResize());
        ro.observe(stageRef.current);
        return () => { cancelled = true; ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 배경·회전은 아래 효과가 맞춘다. 테마는 상자 색 때문에 다시 그린다(가볍다)
    }, [pdb, isDark]);

    useEffect(() => { stage.current?.setParameters({ backgroundColor: bg }); clearNglCanvas(stage.current); }, [bg]);
    useEffect(() => { stage.current?.setSpin(spin); }, [spin, pdb]);

    // StrictMode 이중 실행에서 Stage 를 바로 버리지 않게 — BioRenderer 와 같은 setTimeout(0) 패턴
    useEffect(() => {
        if (disposeTimer.current !== null) { clearTimeout(disposeTimer.current); disposeTimer.current = null; }
        return () => {
            disposeTimer.current = setTimeout(() => { stage.current?.dispose(); stage.current = null; disposeTimer.current = null; }, 0);
        };
    }, []);

    const snapshot = () => {
        stage.current?.makeImage({ factor: 2, antialias: true, trim: true }).then((blob: Blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `crystal-${type}-${formula}.png`;
            link.click();
            URL.revokeObjectURL(url);
        });
    };

    const btn = 'px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-[10px] sm:text-[11px] font-semibold border transition-colors';
    const on = 'bg-blue-500 text-white border-blue-500';
    const off = 'bg-white/70 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-blue-400';

    return (
        <div className="w-full my-6">
            <div className="rounded-[2rem] border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.07] overflow-hidden">
                <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-3 sm:pt-4">
                    <div className="min-w-0">
                        <div className="text-[14px] sm:text-[15px] font-bold text-slate-800 dark:text-slate-100 truncate">{data.title || subscript(formula)}</div>
                        <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">{subscript(formula)} · {t.model}</div>
                    </div>
                    <button onClick={snapshot} title={t.snapshot} aria-label={t.snapshot}
                        className="shrink-0 w-9 h-9 rounded-full border border-slate-200 dark:border-white/10 text-slate-400 hover:text-blue-500 flex items-center justify-center">
                        <i className="fa-solid fa-camera text-sm" />
                    </button>
                </div>

                {/* 노트북처럼 세로가 짧으면 16:9 뷰어가 화면을 다 덮는다 — 데스크톱은 화면 높이 기준 상·하한 */}
                <div className="relative mt-3 h-[220px] sm:h-[clamp(260px,45dvh,400px)] w-full" style={{ background: viewerBackground(isDark) }}>
                    <div ref={stageRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
                </div>

                <div className="px-4 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mr-0.5 sm:mr-1">{t.cells}</span>
                    {([1, 2] as const).map(n => (
                        <button key={n} onClick={() => setCells(n)} aria-pressed={cells === n} className={`${btn} ${cells === n ? on : off}`}>{n}×{n}×{n}</button>
                    ))}
                    <button onClick={() => setSpin(v => !v)} aria-pressed={spin} className={`${btn} ${spin ? on : off}`}>{t.spin}</button>
                    <button onClick={() => stage.current?.autoView(300)} className={`${btn} ${off}`}>{t.reset}</button>
                </div>

                <div className="px-4 sm:px-5 pb-2 flex flex-wrap gap-1.5 sm:gap-2">
                    {roles.map(r => (
                        <span key={r} className="flex items-center gap-1.5 text-[10px] sm:text-[11px] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ background: roleColor(r, isDark) }} />
                            <b>{elements[r]}</b><span className="text-slate-500 dark:text-slate-400">{roles.length > 1 ? t.roles[r] : t.roles.M}</span>
                        </span>
                    ))}
                </div>

                <div className="px-4 sm:px-5 pb-2.5 sm:pb-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 text-[11px] sm:text-[12px]">
                    <div className="rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-transparent dark:border-white/10 px-2.5 py-1.5 sm:px-3 sm:py-2">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.lattice}</div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{a.toFixed(3)} Å <span className="text-[10px] font-normal text-slate-500">({t.source[data.aSource]})</span></div>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-transparent dark:border-white/10 px-2.5 py-1.5 sm:px-3 sm:py-2">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.coordination}</div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{coordination.map(c => `${elements[c.role]} ${c.count}`).join(' · ')}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-transparent dark:border-white/10 px-2.5 py-1.5 sm:px-3 sm:py-2">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.z}</div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{z}</div>
                    </div>
                    {bondLength !== null && bonded && (
                        <div className="rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-transparent dark:border-white/10 px-2.5 py-1.5 sm:px-3 sm:py-2">
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.bond} {elements[bonded[0]]}–{elements[bonded[1]]}</div>
                            <div className="font-semibold text-slate-800 dark:text-slate-100">{bondLength.toFixed(3)} Å</div>
                        </div>
                    )}
                </div>

                <div className="px-4 sm:px-5 pb-3 sm:pb-4 text-[10px] sm:text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {type === 'perovskite' ? t.perovskiteNote : t.idealNote} {t.computed}
                </div>
            </div>
        </div>
    );
};

export default CrystalRenderer;
