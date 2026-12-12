import React, { useEffect, useRef, useState } from 'react';
// @ts-expect-error 타입 선언이 없는 패키지
import SmilesDrawer from 'smiles-drawer';
import { lookupPubChemSmiles, cachedPubChemSmiles } from '../lib/pubchem';
import { isRepeatUnit, bracketAt, chooseBracketMode, wrapBrackets } from '../lib/polymer';
import { lookupPolymerUnit } from '../lib/polymer-units';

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

const SVG_NS = 'http://www.w3.org/2000/svg';
// PubChem 응답 대기 상한 — 보통 0.6~1s(12-12 실측 8종 610~960ms). 넘으면 모델 SMILES 로 그린다
const PUBCHEM_WAIT_MS = 3000;

// `*` 글자 — 수소 수가 정해지지 않아 글자는 "*" 하나뿐이다. 저장용 SVG 는 문서 밖이라 getBBox 대신 글자로 찾는다
function removeStarLabels(svg: SVGSVGElement) {
    for (const t of Array.from(svg.querySelectorAll('text'))) if (t.textContent?.trim() === '*') t.remove();
}

// 고분자 반복 단위(`*` 2개): 그린 뒤 `*` 글자를 지우고 괄호 + n. 연결 결합이 바깥 가로면 결합 위 괄호, 아니면 그림 전체를 감싼다(lib/polymer).
// 원자 좌표는 drawer 그래프 좌표가 곧 SVG 좌표다(SvgWrapper.determineDimensions). 못 찾으면 false — 카드는 그대로 둔다.
function drawRepeatBrackets(svg: SVGSVGElement, drawer: any, color: string): boolean {
    const vs: any[] | undefined = drawer?.preprocessor?.graph?.vertices;
    if (!Array.isArray(vs)) return false;
    const stars = vs.filter(v => v?.value?.element === '*' && v.neighbours?.length === 1);
    if (stars.length !== 2) return false;
    const marks = stars.map(v => bracketAt(vs[v.neighbours[0]].position, v.position));
    if (marks.some(m => !m)) return false;
    removeStarLabels(svg);
    const mode = chooseBracketMode(stars.map((v, i) => ({ pos: v.position, out: marks[i]!.out })));
    const addPath = (d: string) => {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', '2');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
    };
    let nAt: { x: number; y: number };
    if (mode === 'bond') {
        for (const m of marks) addPath(m!.path);
        const right = marks.reduce((a, b) => (b!.low.x > a!.low.x ? b : a))!;
        nAt = { x: right.low.x + Math.max(0, right.out.x) * 4 + 3, y: right.low.y + 11 };
    } else {
        // 화면에선 글자 폭까지 든 실제 그림 영역으로(원자 좌표만 쓰면 PMMA 의 H₃C 글자에 괄호가 겹쳤다).
        // 저장용 SVG 는 문서 밖이라 getBBox 가 0 — 원자 좌표 범위 + 글자 몫 여백으로 물러선다
        let box: { minX: number; minY: number; maxX: number; maxY: number; padX: number; padY: number };
        let bb: DOMRect | null = null;
        try { bb = svg.isConnected ? svg.getBBox() : null; } catch { bb = null; }
        if (bb && bb.width > 0 && bb.height > 0) box = { minX: bb.x, minY: bb.y, maxX: bb.x + bb.width, maxY: bb.y + bb.height, padX: 10, padY: 4 };
        else {
            const drawn = vs.filter(v => v?.value?.isDrawn !== false && v?.position);
            const xs = drawn.map(v => v.position.x), ys = drawn.map(v => v.position.y);
            box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys), padX: 22, padY: 12 };
        }
        const w = wrapBrackets(box, box.padX, box.padY);
        addPath(w.left);
        addPath(w.right);
        nAt = { x: w.low.x + 3, y: w.low.y + 8 };
    }
    const n = document.createElementNS(SVG_NS, 'text');
    n.textContent = 'n';
    n.setAttribute('x', String(nAt.x));
    n.setAttribute('y', String(nAt.y));
    n.setAttribute('fill', color);
    n.setAttribute('font-size', '15');
    n.setAttribute('font-style', 'italic');
    n.setAttribute('font-family', 'Georgia, "Times New Roman", serif');
    svg.appendChild(n);
    return true;
}

const ChemicalRenderer: React.FC<ChemicalRendererProps> = ({ smiles, name, lookupName, width = 600, height, language = 'ko' }) => {
    // 많이 쓰는 고분자는 확인된 반복 단위 표로 그린다 — 모델이 `*` 없이 썼거나 이전에 저장된 카드라도 이름이 맞으면(lib/polymer-units)
    const tableUnit = lookupPolymerUnit([lookupName, name]);
    const repeatUnit = isRepeatUnit(tableUnit ?? smiles);
    // 고분자는 PubChem 에 화합물(CID)이 없고, SMILES 되찾기는 `*` 를 바꿔 버린다 — 조회하지 않는다
    const needsLookup = !!(name || lookupName) && !repeatUnit && !tableUnit;
    // 모델 구조를 먼저 그렸다가 PubChem 구조로 바꾸면 틀린 구조가 0.6~1s 보였다 — 검증 전엔 로딩만, 캐시에 있으면 바로
    const [cached] = useState(() => (needsLookup ? cachedPubChemSmiles([lookupName, name]) : null));
    const [activeSmiles, setActiveSmiles] = useState(tableUnit ?? cached ?? smiles);
    const [smilesSource, setSmilesSource] = useState<'llm' | 'pubchem'>(cached ? 'pubchem' : 'llm');
    const [pending, setPending] = useState(needsLookup && !cached);
    // 큰 분자는 SMILES 없이 이름만 온다 — PubChem 에서 못 찾으면 그릴 것이 없어 카드를 숨긴다
    const nameOnly = !smiles.trim() && !tableUnit;
    const [notFound, setNotFound] = useState(false);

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
        ko: { smiles: 'SMILES', copy: '복사', copied: '복사됨', structure: '분자 구조', error: '오류', pubchem: 'PubChem 검증', llm: 'AI 생성', repeat: '확인된 반복 단위' },
        en: { smiles: 'SMILES', copy: 'COPY', copied: 'COPIED', structure: 'Molecular Structure', error: 'Error', pubchem: 'PubChem verified', llm: 'AI generated', repeat: 'Verified repeat unit' },
        es: { smiles: 'SMILES', copy: 'COPIAR', copied: 'COPIADO', structure: 'Estructura Molecular', error: 'Error', pubchem: 'Verificado PubChem', llm: 'Generado por IA', repeat: 'Unidad repetitiva verificada' },
        fr: { smiles: 'SMILES', copy: 'COPIER', copied: 'COPIÉ', structure: 'Structure Moléculaire', error: 'Erreur', pubchem: 'Vérifié PubChem', llm: 'Généré par IA', repeat: 'Motif répétitif vérifié' }
    };
    const t = i18n[language] || i18n.en;

    // PubChem 조회: 이름으로 찾았을 때만 검증 배지 — SMILES 로 되찾은 것은 표기만 바꾸고 'AI 생성' 유지(lib/pubchem.ts)
    useEffect(() => {
        if (!needsLookup || cached) return;
        let cancelled = false;
        // PubChem 이 멈추면 모델 SMILES 로 그린다(늦게 오면 그때 바꾼다). 이름만 온 블록은 그릴 것이 없어 응답까지 기다린다
        const timer = nameOnly ? null : setTimeout(() => { if (!cancelled) setPending(false); }, PUBCHEM_WAIT_MS);
        lookupPubChemSmiles([lookupName, name], smiles.trim() || undefined).then(found => {
            if (cancelled) return;
            if (timer) clearTimeout(timer);
            if (!found) { if (nameOnly) setNotFound(true); setPending(false); return; }
            setActiveSmiles(found.smiles);
            if (found.verified) setSmilesSource('pubchem');
            setPending(false);
        });
        return () => { cancelled = true; if (timer) clearTimeout(timer); };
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
        if (!drawer || !svgRef.current || !activeSmiles || pending) return;

        const theme = isDark ? 'dark' : 'light';

        // 이전 자식 요소(이미 그려진 내용) 삭제
        while (svgRef.current.firstChild) {
            svgRef.current.removeChild(svgRef.current.firstChild);
        }

        setIsLoading(true);
        SmilesDrawer.parse(activeSmiles, (tree: any) => {
            try {
                drawer.draw(tree, svgRef.current, theme);
                // 괄호는 여백 자르기 전에 — 잘리지 않게
                // 괄호를 못 그리면(`*` 에 곁가지가 붙은 `*(C)` 등) "*" 글자만 지운다
                if (repeatUnit && svgRef.current) { if (!drawRepeatBrackets(svgRef.current, drawer, isDark ? '#fff' : '#222')) removeStarLabels(svgRef.current); }
                // `*` 가 2개가 아니면(모델이 3개를 쓴 반복 단위 등) 괄호 없이 일반 분자로 — "*" 글자만 지운다
                else if (svgRef.current && activeSmiles.includes('*')) removeStarLabels(svgRef.current);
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

    }, [activeSmiles, drawer, isDark, pending]);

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
                if (repeatUnit) { if (!drawRepeatBrackets(tempSvg, drawer, '#222')) removeStarLabels(tempSvg); }
                else if (activeSmiles.includes('*')) removeStarLabels(tempSvg);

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

    if (notFound) return null;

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
                            {/* 검증 전엔 배지도 숨긴다 — "AI 생성" → "PubChem 검증" 으로 바뀌는 깜빡임 */}
                            {name && !pending && (
                                <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-md flex-shrink-0 ${
                                    tableUnit
                                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                        : smilesSource === 'pubchem'
                                        ? 'bg-blue-500/10 text-blue-500 dark:text-blue-400'
                                        : 'bg-slate-500/10 text-slate-400'
                                }`}>
                                    {/* 표 밖의 반복 단위는 검증할 곳이 없어 "AI 생성" */}
                                    {tableUnit ? t.repeat : smilesSource === 'pubchem' ? t.pubchem : t.llm}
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
