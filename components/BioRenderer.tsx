import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as NGL from 'ngl';
import { viewerBackground, nglBackground, clearNglCanvas } from '../lib/viz-theme';
import { normalizePdbId } from '../lib/pdb-id';
import { motion, AnimatePresence } from 'framer-motion';

interface BioData {
    type: 'sequence' | 'pdb';
    title?: string;
    data: {
        sequence?: string;
        pdbId?: string;
        name?: string;
        highlights?: Array<{ start: number; end: number; label: string; color?: string }>;
    };
}

interface BioRendererProps {
    bioData: BioData;
    language?: 'ko' | 'en' | 'es' | 'fr';
}

// 아미노산 색상 테마 (Hydrophobicity/Chemistry)
const AMINO_ACID_COLORS: Record<string, string> = {
    // 비극성 (슬레이트/회색)
    'A': '#94a3b8', 'V': '#94a3b8', 'L': '#94a3b8', 'I': '#94a3b8', 'P': '#94a3b8', 'F': '#94a3b8', 'W': '#94a3b8', 'M': '#94a3b8',
    // 극성 비전하 (에메랄드/초록)
    'G': '#10b981', 'S': '#10b981', 'T': '#10b981', 'C': '#10b981', 'Y': '#10b981', 'N': '#10b981', 'Q': '#10b981',
    // 양전하 (파랑)
    'K': '#3b82f6', 'R': '#3b82f6', 'H': '#3b82f6',
    // 음전하 (빨강)
    'D': '#ef4444', 'E': '#ef4444',
    // 기본값
    'default': '#cbd5e1'
};

// 다크모드 감지 훅
const useThemeMode = () => {
    const [isDark, setIsDark] = React.useState(() => {
        if (typeof document === 'undefined') return false;
        return document.documentElement.classList.contains('dark');
    });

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

// SequenceView는 컴포넌트 외부에 정의 — 부모 state 변경 시 unmount/remount 방지
const SequenceView: React.FC<{
    seq: string;
    highlights?: Array<{ start: number; end: number; label: string; color?: string }>;
    noSeqLabel: string;
}> = ({ seq, highlights, noSeqLabel }) => {
    if (!seq) return <div className="text-slate-400">{noSeqLabel}</div>;

    // 중복 없는 도메인 목록 (label+start+end 기준)
    const uniqueDomains = highlights
        ? highlights.filter((h, i, arr) =>
            arr.findIndex(x => x.label === h.label && x.start === h.start && x.end === h.end) === i
          )
        : [];

    return (
        <div className="w-full overflow-x-auto custom-scrollbar">
            <div className="flex flex-wrap gap-1.5 sm:gap-2 justify-center p-2">
                {seq.split('').map((aa, idx) => {
                    const color = AMINO_ACID_COLORS[aa.toUpperCase()] || AMINO_ACID_COLORS['default'];
                    const isHighlighted = highlights?.some(h => (idx + 1) >= h.start && (idx + 1) <= h.end);

                    return (
                        <div key={idx} className="flex flex-col items-center group relative mb-2">
                            <span className="text-[9px] text-slate-400 font-mono mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {idx + 1}
                            </span>
                            <motion.div
                                whileHover={{ scale: 1.15, zIndex: 10 }}
                                className={`w-7 h-9 sm:w-8 sm:h-10 flex items-center justify-center rounded-md font-mono font-bold text-white shadow-sm transition-all
                                    ${isHighlighted ? 'ring-2 ring-offset-1 ring-emerald-500' : ''}`}
                                style={{ backgroundColor: color }}
                            >
                                {aa}
                            </motion.div>
                        </div>
                    );
                })}
            </div>
            {/* 도메인 범례 — 셀별 툴팁 대신 시퀀스 아래 고정 표시 (모바일 겹침 방지) */}
            {uniqueDomains.length > 0 && (
                <div className="mt-1 mb-2 px-3 flex flex-wrap gap-2 justify-center">
                    {uniqueDomains.map((h, i) => (
                        <div key={i} className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0" />
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 leading-none">{h.label}</span>
                            <span className="text-[9px] text-slate-400 font-mono leading-none">{h.start}–{h.end}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// 주축 정렬만 하면 긴 축이 세로로 서서 넓은 카드에서 긴 분자가 잘리고, autoView 는 가장 긴 변을 화면의 짧은 쪽(높이)에 맞춰
// 콜라겐 같은 막대가 카드 폭의 40% 로 작았다 — 긴 축을 가로로 눕히고 길이는 폭, 두께는 높이에 맞춰 카메라 거리를 잡는다.
// autoView 는 0초여도 애니메이션 틱에서 거리를 덮어쓰므로 쓰지 않는다. 실패하면 false(호출 쪽이 autoView)
function fitLongAxisView(stage: NGL.Stage, comp: any): boolean {
    try {
        // 주축·범위는 그려지는 사슬(polymer)만으로 — 결정 물·아연 이온까지 넣으면 인슐린(4INS)의 긴 축이 세로로 잡혔다
        const full = comp.structure;
        const sel = new NGL.Selection('polymer');
        const structure = full?.getView ? full.getView(sel) : full;
        if (!structure || !(structure.atomCount > 0)) return false;
        const pa = structure.getPrincipalAxes?.();
        if (!pa) return false;
        const q = pa.getRotationQuaternion().premultiply(new NGL.Quaternion().setFromAxisAngle(new NGL.Vector3(0, 0, 1), Math.PI / 2));
        const ext = pa.getProjectedScaleForAtoms(structure);
        const len = [ext.d1a - ext.d1b, ext.d2a - ext.d2b, ext.d3a - ext.d3b];
        if (!len.every(v => Number.isFinite(v) && v > 0)) return false;
        // 돌린 뒤 B·C 중 화면 세로에 놓이는 쪽이 높이, 나머지가 깊이
        const bUp = Math.abs(pa.normVecB.clone().applyQuaternion(q).y) >= Math.abs(pa.normVecC.clone().applyQuaternion(q).y);
        const [w, h, depth] = bUp ? [len[0], len[1], len[2]] : [len[0], len[2], len[1]];
        const viewer: any = stage.viewer;
        const aspect = viewer.width > 0 && viewer.height > 0 ? viewer.width / viewer.height : 16 / 9;
        const tan = Math.tan((((stage.parameters as any).cameraFov ?? 40) * Math.PI) / 360);
        // 여백: 가로 12%, 세로는 칩·배지가 위아래를 가려 35%. 깊이는 1/4 만 — 막대의 양 끝은 중심 깊이에 있다.
        // autoView 처럼 clipDist 를 더하면 70% 에 그쳤다(클리핑은 상대값이라 필요 없음)
        const dist = depth / 4 + Math.max((w * 1.12) / (2 * aspect), (h * 1.35) / 2) / tan;
        stage.animationControls.rotate(q, 0);
        stage.viewerControls.center(comp.getCenter('polymer'));
        stage.viewerControls.distance(dist);
        return true;
    } catch {
        return false;
    }
}

const BioRenderer: React.FC<BioRendererProps> = ({ bioData, language = 'ko' }) => {
    const stageRef = useRef<HTMLDivElement>(null);
    const nglStage = useRef<NGL.Stage | null>(null);
    const disposeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { type, title, data } = bioData;
    const pdbId = normalizePdbId(data?.pdbId);
    // 형식이 틀린 ID 는 불러오지 않는다 — 로딩을 켜 두면 스피너가 멈추지 않으므로 처음부터 오류 상태로
    const badPdbId = type === 'pdb' && !!data?.pdbId && !pdbId;
    const [isLoading, setIsLoading] = useState(type === 'pdb' && !!pdbId);
    const [error, setError] = useState<string | null>(null);
    const [hoverInfo, setHoverInfo] = useState<{ x: number, y: number, text: any } | null>(null);
    const [isMobile, setIsMobile] = useState(false);
    const isDark = useThemeMode();

    const i18n = {
        ko: {
            chain: '체인', atom: '원자', element: '원소', interactive: '대화형 3D',
            initializing: '3D 환경 초기화 중', noSeq: '서열 데이터 없음',
            seqMap: '서열 지도', map1d: '1D 지도', snapshot: '스냅샷 촬영',
            badId: '구조 ID를 알 수 없습니다.', rcsbDown: 'RCSB 서버가 응답하지 않습니다. 잠시 후 다시 시도해주세요.'
        },
        en: {
            chain: 'Chain', atom: 'Atom', element: 'Element', interactive: 'Interactive 3D',
            initializing: 'Initializing 3D Environment', noSeq: 'No sequence data',
            seqMap: 'Sequence Map', map1d: '1D Map', snapshot: 'Capture Snapshot',
            badId: 'Unknown structure ID.', rcsbDown: 'RCSB is not responding. Please try again later.'
        },
        es: {
            chain: 'Cadena', atom: 'Átomo', element: 'Elemento', interactive: '3D Interactivo',
            initializing: 'Inicializando entorno 3D', noSeq: 'Sin datos de secuencia',
            seqMap: 'Mapa de Secuencia', map1d: 'Mapa 1D', snapshot: 'Capturar Instantánea',
            badId: 'ID de estructura desconocido.', rcsbDown: 'RCSB no responde. Inténtalo de nuevo más tarde.'
        },
        fr: {
            chain: 'Chaîne', atom: 'Atome', element: 'Élément', interactive: '3D Interactif',
            initializing: 'Initialisation de l\'environnement 3D', noSeq: 'Pas de données de séquence',
            seqMap: 'Carte de Séquence', map1d: 'Carte 1D', snapshot: 'Capturer l\'instantané',
            badId: 'Identifiant de structure inconnu.', rcsbDown: 'RCSB ne répond pas. Réessayez plus tard.'
        }
    };
    const t = i18n[language] || i18n.en;

    // 다크모드 변경 시 PDB 재로드 없이 배경색만 업데이트
    useEffect(() => {
        if (nglStage.current) {
            nglStage.current.setParameters({ backgroundColor: nglBackground(isDark) });
            clearNglCanvas(nglStage.current);
        }
    }, [isDark]);

    // 3D PDB 뷰 로직
    useEffect(() => {
        if (type !== 'pdb' || !pdbId || !stageRef.current) return;

        let cancelled = false;

        setIsLoading(true);
        setError(null);
        setHoverInfo(null);

        if (!nglStage.current) {
            nglStage.current = new NGL.Stage(stageRef.current, {
                backgroundColor: nglBackground(isDark),
                sampleLevel: 0,
                tooltip: false, // 기본 툴팁 비활성화
            });
        } else {
            nglStage.current.setParameters({ backgroundColor: nglBackground(isDark) });
        }
        clearNglCanvas(nglStage.current);

        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);

        const stage = nglStage.current;
        stage.removeAllComponents();

        // 툴팁 위치 업데이트를 위한 전역 마우스 좌표 추적
        let mouseX = 0;
        let mouseY = 0;
        const updateMousePos = (e: MouseEvent) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
        };
        window.addEventListener('mousemove', updateMousePos);

        // 모바일 터치 지원:
        // NGL은 mousemove 기반으로 hovered 시그널을 발화하므로,
        // touchmove 시 좌표를 업데이트하고 synthetic mousemove를 canvas에 디스패치해
        // NGL picking을 트리거한다.
        const stageEl = stageRef.current;
        const handleTouchMove = (e: TouchEvent) => {
            const touch = e.touches[0];
            if (!touch) return;
            mouseX = touch.clientX;
            mouseY = touch.clientY;
            stageEl?.dispatchEvent(new MouseEvent('mousemove', {
                clientX: touch.clientX,
                clientY: touch.clientY,
                bubbles: true,
            }));
        };
        const handleTouchEnd = () => setHoverInfo(null);
        stageEl?.addEventListener('touchmove', handleTouchMove, { passive: true });
        stageEl?.addEventListener('touchend', handleTouchEnd);

        // 호버 감지 로직 개선
        stage.signals.hovered.removeAll();
        stage.signals.hovered.add((pickingProxy: any) => {
            if (pickingProxy && (pickingProxy.atom || pickingProxy.residue)) {
                const atom = pickingProxy.atom;
                const residue = pickingProxy.residue;

                setHoverInfo({
                    x: mouseX,
                    y: mouseY,
                    text: {
                        resname: residue ? residue.resname : (atom ? atom.resname : "Unknown"),
                        resno: residue ? residue.resno : (atom ? atom.resno : "?"),
                        chainname: residue ? residue.chainname : (atom ? atom.chainname : "-"),
                        element: atom ? atom.element : "",
                        atomname: atom ? atom.atomname : "CA"
                    }
                });
            } else {
                setHoverInfo(null);
            }
        });

        const onLoaded = (comp: any) => {
            if (cancelled || !stageRef.current) return;
            comp.addRepresentation("cartoon", {
                colorScheme: "residueindex",
                quality: "high"
            });
            setTimeout(() => {
                if (cancelled || !stageRef.current) return;
                stage.handleResize();
                // PDB 좌표 그대로 보면 DNA 는 나선 축이 화면을 뚫는 방향이라 원처럼 보였다 — 주축으로 돌려 옆에서 보게 한다
                if (!fitLongAxisView(stage, comp)) comp.autoView(0);
                // spinner 제거 후 render: backdrop-blur가 WebGL 렌더링 방해하지 않도록 순서 조정
                if (!cancelled) setIsLoading(false);
                requestAnimationFrame(() => {
                    if (cancelled) return;
                    stage.handleResize();
                    (stage as any).viewer?.render?.(false);
                    (stage as any).viewer?.requestRender?.();
                });
            }, 600);
        };

        // models.rcsb.org(bcif.gz) 1차 시도 → 실패 시 files.rcsb.org(cif) fallback
        stage.loadFile(`rcsb://${pdbId}`)
            .then(onLoaded)
            .catch(() => {
                if (cancelled) return Promise.resolve(null);
                return stage.loadFile(
                    `https://files.rcsb.org/download/${pdbId}.cif`,
                    { ext: 'cif' }
                );
            })
            .then((comp: any) => {
                if (comp && !cancelled) onLoaded(comp);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("[BioRenderer] Both RCSB endpoints failed:", err);
                setError(t.rcsbDown);
                setIsLoading(false);
            });

        const handleResize = () => stage.handleResize();
        window.addEventListener('resize', handleResize);

        const resizeObserver = new ResizeObserver(() => {
            stage.handleResize();
        });
        if (stageRef.current) {
            resizeObserver.observe(stageRef.current);
        }

        return () => {
            cancelled = true;
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('resize', checkMobile);
            window.removeEventListener('mousemove', updateMousePos);
            stageEl?.removeEventListener('touchmove', handleTouchMove);
            stageEl?.removeEventListener('touchend', handleTouchEnd);
            resizeObserver.disconnect();
            if (nglStage.current) {
                nglStage.current.signals.hovered.removeAll();
            }
        };
    }, [type, pdbId]);

    // React StrictMode double-invoke에서 Stage가 불필요하게 dispose되지 않도록
    // setTimeout(0) 패턴: double-invoke 시 re-mount가 cleanup 후 즉시 실행되어 타이머를 취소함
    useEffect(() => {
        if (disposeTimer.current !== null) {
            clearTimeout(disposeTimer.current);
            disposeTimer.current = null;
        }
        return () => {
            disposeTimer.current = setTimeout(() => {
                if (nglStage.current) {
                    nglStage.current.dispose();
                    nglStage.current = null;
                }
                disposeTimer.current = null;
            }, 0);
        };
    }, []);

    const handleDownloadSnapshot = () => {
        if (type === 'pdb' && nglStage.current) {
            nglStage.current.makeImage({ factor: 2, antialias: true, trim: true }).then((blob: Blob) => {
                const url = URL.createObjectURL(blob);
                const now = new Date();
                const date = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
                const time = `${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
                const slug = (data.name || title || data.pdbId || 'structure').replace(/\s+/g, '-').replace(/[^\w가-힣-]/g, '');
                const link = document.createElement('a');
                link.href = url;
                link.download = `${slug}_${date}_${time}.png`;
                link.click();
                URL.revokeObjectURL(url);
            });
        }
    };

    return (
        <div className="w-full my-6 animate-in fade-in zoom-in-95">
            <div className={`rounded-[2.5rem] border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.07] shadow-2xl shadow-slate-200/50 dark:shadow-none relative overflow-hidden flex flex-col group transition-all duration-500`}>

                {type === 'pdb' ? (
                    /* 몰입형 3D 레이아웃 */
                    <div className="relative">
                        {/* 떠 있는 헤더 */}
                        <div className="absolute top-4 left-4 right-4 z-20 flex items-start justify-between pointer-events-none">
                            <div className="flex flex-col gap-1 pointer-events-auto">
                                <div className="flex items-center gap-2 bg-white/70 dark:bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 dark:border-white/5 shadow-sm max-w-[200px] sm:max-w-md">
                                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse flex-shrink-0"></div>
                                    <span
                                        className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider truncate"
                                        title={data.name || title || data.pdbId}
                                    >
                                        {title || data.name || data.pdbId}
                                    </span>
                                </div>
                            </div>
                            <button
                                onClick={handleDownloadSnapshot}
                                className="pointer-events-auto w-10 h-10 rounded-full bg-white/70 dark:bg-black/40 backdrop-blur-md border border-white/20 dark:border-white/5 flex items-center justify-center text-slate-400 hover:text-blue-500 transition-all shadow-sm hover:scale-110 active:scale-95"
                                title={t.snapshot}
                            >
                                <i className="fa-solid fa-camera text-sm"></i>
                            </button>
                        </div>

                        {/* 몰입형 캔버스 영역 */}
                        {/* 데스크톱은 화면 높이 기준 상·하한 — 세로가 짧은 노트북에서 16:9 가 화면을 다 덮지 않게 */}
                        <div className="aspect-[4/3] min-h-[300px] sm:aspect-auto sm:min-h-0 sm:h-[clamp(260px,45dvh,400px)] relative w-full overflow-hidden" style={{ background: viewerBackground(isDark) }}>
                            {isLoading && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#f8fafc]/80 dark:bg-[#1a2438]/80 z-10 backdrop-blur-md">
                                    <div className="relative">
                                        <div className="w-12 h-12 border-2 border-blue-500/20 rounded-full"></div>
                                        <div className="absolute inset-0 w-12 h-12 border-t-2 border-blue-500 rounded-full animate-spin"></div>
                                    </div>
                                    <span className="mt-4 text-[10px] font-black text-blue-500/60 tracking-[0.3em] uppercase">{t.initializing}</span>
                                </div>
                            )}
                            {error || badPdbId ? (
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400 px-10 text-center">
                                    <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
                                        <i className="fa-solid fa-bug text-2xl"></i>
                                    </div>
                                    <span className="text-sm font-bold leading-relaxed">{error || t.badId}</span>
                                </div>
                            ) : (
                                <div ref={stageRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
                            )}

                        </div>

                        {/* Custom Premium Tooltip - Portal로 document.body에 렌더링 (overflow-hidden/GPU 레이어 클리핑 완전 회피) */}
                        {createPortal(
                            <AnimatePresence>
                                {hoverInfo && (
                                    <motion.div
                                        initial={{ opacity: 0, scale: 0.9, y: isMobile ? 20 : 10 }}
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.9, y: isMobile ? 20 : 10 }}
                                        className="fixed z-[9999] pointer-events-none"
                                        style={{
                                            left: hoverInfo.x + 15,
                                            top: hoverInfo.y + 15
                                        }}
                                    >
                                        <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg border border-slate-200 dark:border-white/10 rounded-2xl p-3 shadow-2xl flex flex-col gap-1 min-w-[120px]">
                                            <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-white/5 pb-1.5 mb-1.5">
                                                <span className="text-[12px] font-black text-blue-500 dark:text-blue-400 tracking-tighter uppercase">{hoverInfo.text.resname}</span>
                                                <span className="text-[10px] bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 rounded text-slate-500 dark:text-slate-400 font-mono">#{hoverInfo.text.resno}</span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                                                <div className="flex flex-col">
                                                    <span className="text-[8px] text-slate-400 uppercase font-bold tracking-widest">{t.chain}</span>
                                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">{hoverInfo.text.chainname}</span>
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-[8px] text-slate-400 uppercase font-bold tracking-widest">{t.atom}</span>
                                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">{hoverInfo.text.atomname}</span>
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-[8px] text-slate-400 uppercase font-bold tracking-widest">{t.element}</span>
                                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">{hoverInfo.text.element}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>,
                            document.body
                        )}

                        {/* 떠 있는 하단 배지 */}
                        <div className="absolute bottom-4 left-6 right-6 flex items-center justify-between pointer-events-none">
                            <div className="flex items-center gap-2 bg-slate-900/5 dark:bg-white/5 backdrop-blur-[2px] px-3 py-1 rounded-full text-[9px] font-bold text-slate-400 tracking-tighter uppercase">
                                <i className="fa-solid fa-database opacity-50"></i> RCSB.ORG
                            </div>
                            <div className="flex items-center gap-2 bg-blue-500/10 dark:bg-blue-500/20 backdrop-blur-md px-3 py-1 rounded-full text-[9px] font-black text-blue-600 dark:text-blue-400 tracking-widest uppercase animate-pulse">
                                <i className="fa-solid fa-rotate"></i> {t.interactive}
                            </div>
                        </div>
                    </div>
                ) : (
                    /* 서열 레이아웃 */
                    <>
                        <div className="px-6 py-4 border-b border-slate-50 dark:border-white/5 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30"></div>
                                <div className="flex flex-col">
                                    <h3 className="text-[13px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-tight">{title || t.seqMap}</h3>
                                    {data.name && <span className="text-[10px] text-slate-400 font-medium">{data.name}</span>}
                                </div>
                            </div>
                            <div className="px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black tracking-widest uppercase">
                                {t.map1d}
                            </div>
                        </div>
                        <div className="p-4 sm:p-10 flex items-center justify-center min-h-[300px]">
                            <SequenceView seq={data.sequence || ""} highlights={data.highlights} noSeqLabel={t.noSeq} />
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default BioRenderer;
