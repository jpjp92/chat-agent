import React, { useEffect, useRef, useState } from 'react';
// @ts-expect-error 타입 선언이 없는 패키지
import SmilesDrawer from 'smiles-drawer';
import { lookupPubChemSmiles } from '../lib/pubchem';

interface ChemicalRendererProps {
    smiles: string;
    /** 화면 표시명(답 언어) */
    name?: string;
    /** PubChem 조회용 영어 이름 — 블록의 `name` */
    lookupName?: string;
    width?: number;
    height?: number;
    language?: 'ko' | 'en' | 'es' | 'fr';
}

// 다크모드 감지 훅
const useThemeMode = () => {
    const [isDark, setIsDark] = React.useState(false);

    useEffect(() => {
        const checkDarkMode = () => {
            setIsDark(document.documentElement.classList.contains('dark'));
        };
        checkDarkMode();
        const observer = new MutationObserver(checkDarkMode);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    return isDark;
};

const ChemicalRenderer: React.FC<ChemicalRendererProps> = ({ smiles, name, lookupName, width = 600, height, language = 'ko' }) => {
    const [activeSmiles, setActiveSmiles] = useState(smiles);
    const [smilesSource, setSmilesSource] = useState<'llm' | 'pubchem'>('llm');

    // 분자 복잡도(SMILES 길이로 근사)에 맞춘 높이
    const resolvedHeight = height ?? (activeSmiles.length > 120 ? 460 : activeSmiles.length > 60 ? 380 : 300);
    const svgRef = useRef<SVGSVGElement>(null);
    const [drawer, setDrawer] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isExpanded, setIsExpanded] = useState(false);
    const [copied, setCopied] = useState(false);
    const [drawSize, setDrawSize] = useState<{ w: number; h: number } | null>(null);
    const isDark = useThemeMode();

    const i18n = {
        ko: { smiles: 'SMILES', copy: '복사', copied: '복사됨', structure: '분자 구조', error: '오류', pubchem: 'PubChem 검증', llm: 'AI 생성' },
        en: { smiles: 'SMILES', copy: 'COPY', copied: 'COPIED', structure: 'Molecular Structure', error: 'Error', pubchem: 'PubChem verified', llm: 'AI generated' },
        es: { smiles: 'SMILES', copy: 'COPIAR', copied: 'COPIADO', structure: 'Estructura Molecular', error: 'Error', pubchem: 'Verificado PubChem', llm: 'Generado por IA' },
        fr: { smiles: 'SMILES', copy: 'COPIER', copied: 'COPIÉ', structure: 'Structure Moléculaire', error: 'Erreur', pubchem: 'Vérifié PubChem', llm: 'Généré par IA' }
    };
    const t = i18n[language] || i18n.en;

    // PubChem 조회: 이름으로 찾았을 때만 검증 배지 — SMILES 로 되찾은 것은 표기만 바꾸고 'AI 생성' 유지(lib/pubchem.ts)
    useEffect(() => {
        if (!name && !lookupName) return;
        let cancelled = false;
        lookupPubChemSmiles([lookupName, name], smiles).then(found => {
            if (cancelled || !found) return;
            setActiveSmiles(found.smiles);
            if (found.verified) setSmilesSource('pubchem');
        });
        return () => { cancelled = true; };
    }, [name, lookupName]);

    // 1. SvgDrawer 초기화
    useEffect(() => {
        const options = {
            width: width,
            height: resolvedHeight,
            bondThickness: 2.0,
            bondLength: 37.0,
            shortBondLength: 0.85,
            bondSpacing: 0.18 * 37.0,
            atomVisualization: 'default',
            isometric: true,
            debug: false,
            terminalCarbons: true,
            explicitHydrogens: false,
            overlapSensitivity: 0.42,
            overlapResolutionIterations: 8,
            compactDrawing: false,
            fontSizeLarge: 16,
            fontSizeSmall: 12,
            padding: 20,
            experimental: false,
            themes: {
                dark: {
                    C: '#fff', O: '#ef4444', N: '#3b82f6', F: '#34d399', CL: '#10b981',
                    BR: '#f59e0b', I: '#a855f7', P: '#f59e0b', S: '#fbbf24', B: '#f59e0b',
                    SI: '#94a3b8', H: '#fff', BACKGROUND: 'transparent'
                },
                light: {
                    C: '#222', O: '#ef4444', N: '#3b82f6', F: '#34d399', CL: '#10b981',
                    BR: '#f59e0b', I: '#a855f7', P: '#f59e0b', S: '#fbbf24', B: '#f59e0b',
                    SI: '#64748b', H: '#222', BACKGROUND: 'transparent'
                }
            }
        };

        try {
            const d = new SmilesDrawer.SvgDrawer(options);
            setDrawer(d);
        } catch (e: any) {
            console.error('[ChemicalRenderer] Failed to init SvgDrawer:', e);
            setError('Renderer Init Failed');
        }
    }, [width, resolvedHeight]);

    // 2. 그리기 - isDark 의존성 추가
    useEffect(() => {
        if (!drawer || !svgRef.current || !activeSmiles) return;

        const theme = isDark ? 'dark' : 'light';

        // 이전 자식 요소(이미 그려진 내용) 삭제
        while (svgRef.current.firstChild) {
            svgRef.current.removeChild(svgRef.current.firstChild);
        }

        setIsLoading(true);
        SmilesDrawer.parse(activeSmiles, (tree: any) => {
            try {
                drawer.draw(tree, svgRef.current, theme);
                // smiles-drawer 는 분자에 맞춘 정사각 viewBox 를 만든다 — 카드 폭에 늘리면 작은 분자 글자가 117px 까지 커졌다(PLAN_SHORT_VIEWPORT §2-1).
                // 배율은 정사각 크기로 정하고(작은 분자 180px · 큰 분자 360px 상당 — 글자 크기를 고르게), 영역은 실제 그림에 맞춰 잘라
                // 옆으로 긴 분자(콜레스테롤)의 위아래 빈칸을 없앤다.
                const svg = svgRef.current;
                const vb = svg?.viewBox.baseVal.width ?? 0;
                const box = svg?.getBBox();
                if (svg && vb > 0 && box && box.width > 0 && box.height > 0) {
                    const k = Math.min(360, Math.max(180, vb * 1.1)) / vb;
                    const pad = 6;
                    svg.setAttribute('viewBox', `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`);
                    setDrawSize({ w: Math.round((box.width + pad * 2) * k), h: Math.round((box.height + pad * 2) * k) });
                } else setDrawSize(null);
                setError(null);
            } catch (drawErr: any) {
                console.error('[ChemicalRenderer] Draw Error:', drawErr);
                setError('Invalid Chemical Structure');
            } finally {
                setIsLoading(false);
            }
        }, (parseErr: any) => {
            console.error('[ChemicalRenderer] Parse Error:', parseErr);
            setError('Invalid SMILES Code');
            setIsLoading(false);
        });

    }, [activeSmiles, drawer, isDark]);

    const handleCopy = () => {
        navigator.clipboard.writeText(activeSmiles);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleDownload = () => {
        if (!svgRef.current || !activeSmiles || !drawer) return;

        const tempSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        tempSvg.setAttribute("width", width.toString());
        tempSvg.setAttribute("height", resolvedHeight.toString());

        SmilesDrawer.parse(activeSmiles, (tree: any) => {
            try {
                // 다운로드용은 항상 투명 배경 대신 흰색 배경을 넣거나, 라이트 테마로 그립니다.
                drawer.draw(tree, tempSvg, 'light');

                // 배경색 사각형 추가 (다운로드한 파일이 어디서든 잘 보이도록)
                const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
                rect.setAttribute("width", "100%");
                rect.setAttribute("height", "100%");
                rect.setAttribute("fill", "white");
                tempSvg.insertBefore(rect, tempSvg.firstChild);

                const svgData = new XMLSerializer().serializeToString(tempSvg);
                const svgBlob = new Blob(['<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' + svgData], { type: "image/svg+xml;charset=utf-8" });
                const svgUrl = URL.createObjectURL(svgBlob);
                const now = new Date();
                const date = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
                const time = `${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
                const slug = (name || 'molecule').replace(/\s+/g, '-').replace(/[^\w가-힣-]/g, '');
                const downloadLink = document.createElement("a");
                downloadLink.href = svgUrl;
                downloadLink.download = `${slug}_${date}_${time}.svg`;
                document.body.appendChild(downloadLink);
                downloadLink.click();
                document.body.removeChild(downloadLink);
                URL.revokeObjectURL(svgUrl);
            } catch (e) {
                console.error("Download render error:", e);
            }
        });
    };

    return (
        <div className="w-full my-8 animate-in fade-in slide-in-from-bottom-2">
            <div className="rounded-[2rem] border border-slate-200/50 dark:border-white/5 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/30 dark:shadow-none relative overflow-hidden flex flex-col group">

                {/* 구조식 영역 */}
                <div className="px-4 pt-14 pb-5 sm:pt-12 flex flex-col items-center justify-center min-h-[180px] relative">
                    {/* 떠 있는 머리 — 생물 3D 카드와 같은 모양, 머리줄 높이를 쓰지 않는다. 출처 배지(PubChem 검증/AI 생성)는 칩 안에 둔다 */}
                    <div className="absolute top-3 left-3 right-14 z-20 flex">
                        <div className="flex items-center gap-2 min-w-0 bg-white/70 dark:bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-200/60 dark:border-white/10">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0"></div>
                            <h3 className="text-[11px] sm:text-[12px] font-bold text-slate-700 dark:text-slate-200 truncate">
                                {name || (error ? t.error : t.structure)}
                            </h3>
                            {name && (
                                <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-md flex-shrink-0 ${
                                    smilesSource === 'pubchem'
                                        ? 'bg-blue-500/10 text-blue-500 dark:text-blue-400'
                                        : 'bg-slate-500/10 text-slate-400'
                                }`}>
                                    {smilesSource === 'pubchem' ? t.pubchem : t.llm}
                                </span>
                            )}
                        </div>
                    </div>
                    {!error && (
                        <button
                            onClick={handleDownload}
                            className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-white/70 dark:bg-black/30 backdrop-blur-md border border-slate-200/60 dark:border-white/10 flex items-center justify-center text-slate-400 hover:text-indigo-500 transition-colors"
                            title="Download SVG"
                            aria-label="Download SVG"
                        >
                            <i className="fa-solid fa-download text-xs"></i>
                        </button>
                    )}
                    <div className="absolute top-0 right-0 w-48 h-48 bg-gradient-to-br from-indigo-500/5 via-emerald-500/5 to-cyan-500/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>

                    {isLoading && !error && (
                        <div className="absolute inset-0 flex items-center justify-center z-10">
                            <div className="flex items-center gap-2.5 text-slate-400">
                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:0ms]"></div>
                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:150ms]"></div>
                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:300ms]"></div>
                            </div>
                        </div>
                    )}

                    {error ? (
                        <div className="flex flex-col items-center gap-3 text-red-400 p-4">
                            <div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center text-xl">
                                <i className="fa-solid fa-triangle-exclamation"></i>
                            </div>
                            <span className="text-sm font-semibold tracking-tight">{error}</span>
                        </div>
                    ) : (
                        <div className="relative w-full flex justify-center">
                            <svg
                                ref={svgRef}
                                viewBox={`0 0 ${width} ${resolvedHeight}`}
                                preserveAspectRatio="xMidYMid meet"
                                style={drawSize ? { width: drawSize.w, maxWidth: '100%', aspectRatio: `${drawSize.w} / ${drawSize.h}`, height: 'auto' } : { width: '100%', height: 'auto' }}
                                className="transition-all duration-700 hover:scale-[1.02]"
                            />
                        </div>
                    )}
                </div>

                {/* 정보·코드 하단 */}
                <div className="border-t border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.04] px-4 sm:px-5 py-2">
                    <div className="flex items-center justify-between gap-2 sm:gap-4">
                        <button
                            onClick={() => setIsExpanded(!isExpanded)}
                            className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 hover:text-indigo-500 transition-all flex-shrink-0"
                        >
                            <i className={`fa-solid ${isExpanded ? 'fa-square-minus' : 'fa-square-plus'} text-[12px] sm:text-[13px] opacity-70`}></i>
                            <span className="truncate uppercase">{t.smiles}</span>
                        </button>

                        <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                                onClick={handleCopy}
                                className={`text-[10px] sm:text-[11px] font-bold flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl transition-all duration-300 ${copied
                                    ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                                    : 'bg-white dark:bg-white/5 text-slate-500 border border-slate-200 dark:border-white/10 hover:border-indigo-500 hover:text-indigo-500'
                                    }`}
                            >
                                <i className={`fa-solid ${copied ? 'fa-check' : 'fa-copy'}`}></i>
                                <span>{copied ? t.copied : t.copy}</span>
                            </button>
                        </div>
                    </div>

                    {isExpanded && (
                        <div className="mt-3 motion-enabled animate-in fade-in slide-in-from-top-2">
                            <div className="p-4 bg-white dark:bg-black/40 rounded-2xl border border-slate-200/60 dark:border-white/5 shadow-inner select-all">
                                <code className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all leading-relaxed block max-h-[120px] overflow-y-auto custom-scrollbar">
                                    {activeSmiles}
                                </code>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default ChemicalRenderer;
