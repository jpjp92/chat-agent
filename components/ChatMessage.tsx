
import React, { useState, useEffect, useRef, useCallback, useMemo, useId, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import ErrorBoundary from './ErrorBoundary';
import SourceBar from './SourceBar';
import SourcePreviewSheet from './SourcePreviewSheet';
import SourcePreviewPopover from './SourcePreviewPopover';
import ImageLightbox from './ImageLightbox';
import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
// CommonMark 우측 플랭킹 규칙 보정 — 닫는 `**`가 구두점 뒤(`%`, `)`)에 오고 한글 조사 앞에 오면
// 닫는 구분자로 인정되지 않아 `**1.40%**를` 이 원문 그대로 노출된다(`**3.10%**,` 는 정상).
// 한국어에서 "수치+단위+조사"는 흔한 형태라 실제 답변에서 자주 터진다(DEV_260801 §3-4).
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Role, Message, UserProfile, type GroundingSource } from '../types';
import { getValidSources, isMobilePreviewViewport } from '../lib/source-meta';
import { gateStreamingTables } from '../utils/streamingMarkdown';
import { playSpeechStream, stopAudio, initAudioContext, TtsError, type TtsErrorKind } from '../services/geminiService';
import { toSpeakableText } from '../lib/tts-speakable';
import { normalizePhysics } from '../lib/physics/params';
import { normalizeBioSim, MAX_BIOSIM_CARDS } from '../lib/biosim/params';
import { normalizeMathPlot } from '../lib/mathplot/params';
import { hasDrawableSmiles } from '../lib/pubchem';
import { normalizeCrystal } from '../lib/crystal/params';
import { splitInlineDisplayMath, promoteTexInlineMath, uprightChemFormulas, escapeTableMathPipes } from '../utils/mathNormalize';





// 시각화 컴포넌트는 지연 로드
const ChartRenderer = lazy(() => import('./ChartRenderer'));
const ChemicalRenderer = lazy(() => import('./ChemicalRenderer'));
const BioRenderer = lazy(() => import('./BioRenderer'));
const CrystalRenderer = lazy(() => import('./CrystalRenderer'));
const BioSimRenderer = lazy(() => import('./BioSimRenderer'));
const MathPlotRenderer = lazy(() => import('./MathPlotRenderer'));
const MathPlotUnsupportedNotice = lazy(() => import('./MathPlotRenderer').then(module => ({ default: module.MathPlotUnsupportedNotice })));
const BioSimUnsupportedNotice = lazy(() => import('./BioSimRenderer').then(module => ({ default: module.BioSimUnsupportedNotice })));
const BioSimLimitNotice = lazy(() => import('./BioSimRenderer').then(module => ({ default: module.BioSimLimitNotice })));
const PhysicsDiagram = lazy(() => import('./PhysicsDiagram').then(module => ({ default: module.PhysicsDiagram })));
const LegacyDiagramNotice = lazy(() => import('./PhysicsDiagram').then(module => ({ default: module.LegacyDiagramNotice })));
const ConstellationRenderer = lazy(() => import('./ConstellationRenderer'));
const DrugRenderer = lazy(() => import('./DrugRenderer').then(module => ({ default: module.DrugRenderer })));
const PharmacyRenderer = lazy(() => import('./PharmacyRenderer').then(module => ({ default: module.PharmacyRenderer })));
const HospitalRenderer = lazy(() => import('./HospitalRenderer').then(module => ({ default: module.HospitalRenderer })));
const VetRenderer = lazy(() => import('./VetRenderer').then(module => ({ default: module.VetRenderer })));
const LawRenderer = lazy(() => import('./LawRenderer').then(module => ({ default: module.LawRenderer })));
const MovieRenderer = lazy(() => import('./MovieRenderer').then(module => ({ default: module.MovieRenderer })));
const PaperRenderer = lazy(() => import('./PaperRenderer').then(module => ({ default: module.PaperRenderer })));
const WeatherRenderer = lazy(() => import('./WeatherRenderer').then(module => ({ default: module.WeatherRenderer })));
const YoutubeEmbed = lazy(() => import('./YoutubeEmbed'));

type Language = 'ko' | 'en' | 'es' | 'fr';

// 클립보드 헬퍼 — 컴포넌트 상태를 잡지 않는 순수 유틸이라 모듈 레벨에 둔다.
// (CodeBlock 을 모듈 레벨로 올리면서 함께 올렸다 — 안에 있으면 참조가 끊긴다.)
const copyTextToClipboard = async (text: string, setCopiedState: (v: boolean) => void) => {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 2000);
      return;
    } catch (err) {
      console.error('Clipboard API failed', err);
    }
  }
  // 보안 컨텍스트가 아닌 환경용 폴백
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    textArea.remove();
    setCopiedState(true);
    setTimeout(() => setCopiedState(false), 2000);
  } catch (err) {
    console.error('Fallback clipboard failed', err);
  }
};

/**
 * 코드블록 렌더러 — react-markdown 의 `pre` 슬롯.
 *
 * 모듈 레벨에 둔다: 렌더마다 새로 만드는 객체 안에 있으면 함수 정체성이 바뀌어 react-markdown 이
 * 서브트리를 다시 마운트하고 `copied` 상태가 초기화된다(스트리밍 중 Copy 가 바로 풀림) → DEV_260817
 */
const CodeBlock: React.FC<any> = ({ children }) => {
  // children.props.className에서 언어 추출 (예: language-python)
  const language = children?.props?.className?.replace('language-', '') || 'code';
  const codeContent = Array.isArray(children?.props?.children)
    ? children.props.children.join('')
    : children?.props?.children || '';
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    if (!codeContent) return;
    copyTextToClipboard(codeContent, setCopied);
  };

  return (
    <div className="group relative my-8 rounded-2xl overflow-hidden border border-slate-200/50 dark:border-white/5 shadow-lg bg-[#0d1117]">
      {/* 코드 헤더 */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#161b22]/50 border-b border-white/5 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <i className="fa-solid fa-code text-[10px] text-slate-500"></i>
          <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{language}</span>
        </div>
        <button
          onClick={copyToClipboard}
          className="p-1.5 rounded-md hover:bg-white/10 transition-colors flex items-center gap-1.5 text-slate-400 hover:text-white"
        >
          <i className={`fa-solid ${copied ? 'fa-check text-emerald-500' : 'fa-copy'} text-[11px]`}></i>
          <span className="text-[10px] font-bold uppercase tracking-tight">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {/* 코드 본문 */}
      <div className="text-[13px] sm:text-[14px] font-mono leading-relaxed selection:bg-blue-500/30">
        <SyntaxHighlighter
          language={language}
          style={vscDarkPlus}
          customStyle={{
            margin: 0,
            padding: '1rem',
            backgroundColor: 'transparent',
            borderRadius: 0,
          }}
          codeTagProps={{
            style: {
              fontFamily: 'inherit',
              fontSize: 'inherit',
            }
          }}
        >
          {String(codeContent).replace(/\n$/, '')}
        </SyntaxHighlighter>
      </div>
    </div>
  );
};

const AttachmentImage: React.FC<{ src: string; className: string; onClick?: () => void; style?: React.CSSProperties }> = ({ src, className, onClick, style }) => {
  const [failed, setFailed] = useState(false);
  if (failed || !src) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800" style={style} onClick={onClick}>
        <i className="fa-solid fa-image text-lg text-slate-400 dark:text-slate-500"></i>
        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">img</span>
      </div>
    );
  }
  return <img src={src} alt="Attachment" className={className} style={style} onClick={onClick} onError={() => setFailed(true)} />;
};

interface ChatMessageProps {
  message: Message;
}

interface ChatMessageFullProps extends ChatMessageProps {
  userProfile?: UserProfile;
  language?: Language;
  onEdit?: (content: string) => void;
  isStreaming?: boolean;
  /** 이번 화면에서 새로 추가된 메시지 — 등장 모션은 이 메시지와 그 안의 카드에만(ChatArea 가 판정) */
  isNew?: boolean;
}

/** TTS 실패 안내 문구 — 상태 코드·원문은 노출하지 않는다(services/geminiService.ts `TtsError`). */
const TTS_ERROR_MESSAGES: Record<TtsErrorKind, Record<Language, string>> = {
  guest: {
    ko: '음성 읽기는 로그인한 회원만 사용할 수 있습니다.',
    en: 'Read-aloud is available to signed-in members only.',
    es: 'La lectura en voz alta solo está disponible para miembros registrados.',
    fr: 'La lecture à voix haute est réservée aux membres connectés.',
  },
  quota: {
    ko: '오늘 음성 읽기 한도를 모두 사용했습니다. 내일 다시 이용해주세요.',
    en: "You've reached today's read-aloud limit. Please try again tomorrow.",
    es: 'Has alcanzado el límite diario de lectura en voz alta. Inténtalo mañana.',
    fr: 'Vous avez atteint la limite quotidienne de lecture à voix haute. Réessayez demain.',
  },
  auth: {
    ko: '로그인이 만료되었습니다. 다시 로그인한 뒤 시도해주세요.',
    en: 'Your session has expired. Please sign in again.',
    es: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
    fr: 'Votre session a expiré. Veuillez vous reconnecter.',
  },
  network: {
    ko: '네트워크 연결이 불안정합니다. 연결을 확인한 뒤 다시 시도해주세요.',
    en: 'Network connection problem. Please check your connection and try again.',
    es: 'Problema de conexión. Comprueba tu conexión e inténtalo de nuevo.',
    fr: 'Problème de connexion. Vérifiez votre connexion et réessayez.',
  },
  empty: {
    ko: '이 답변에는 소리 내어 읽을 글이 없습니다. (카드·코드만 있는 답변)',
    en: 'There is no text to read aloud in this answer (cards or code only).',
    es: 'Esta respuesta no tiene texto para leer en voz alta (solo tarjetas o código).',
    fr: "Cette réponse ne contient aucun texte à lire à voix haute (cartes ou code uniquement).",
  },
  server: {
    ko: '음성을 만들지 못했습니다. 잠시 후 다시 시도해주세요.',
    en: "Couldn't generate audio. Please try again in a moment.",
    es: 'No se pudo generar el audio. Inténtalo de nuevo en un momento.',
    fr: "Impossible de générer l'audio. Réessayez dans un instant.",
  },
};

const ChatMessage: React.FC<ChatMessageFullProps> = ({ message, language = 'ko', onEdit, isStreaming = false, isNew = false }) => {
  const isUser = message.role === Role.USER;
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, visible: boolean }>({ x: 0, y: 0, visible: false });
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [previewSource, setPreviewSource] = useState<GroundingSource | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ source: GroundingSource; rect: DOMRect } | null>(null);
  const [openAllSourcesSignal, setOpenAllSourcesSignal] = useState(0);
  const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [longPressTimer, setLongPressTimer] = useState<NodeJS.Timeout | null>(null);

  const citationTriggerRef = useRef<HTMLElement | null>(null);
  const popoverId = useId();
  const suppressFocusPreview = useRef(false);
  const handleEscapePopover = useCallback(() => {
    suppressFocusPreview.current = true;
    citationTriggerRef.current?.focus({ preventScroll: true });
    queueMicrotask(() => { suppressFocusPreview.current = false; });
  }, []);
  const validSources = useMemo(() => getValidSources(message.groundingSources), [message.groundingSources]);
  const restoreCitationFocus = useCallback(() => {
    const trigger = citationTriggerRef.current;
    citationTriggerRef.current = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }, []);
  const clearHoverTimers = useCallback(() => {
    if (hoverOpenTimerRef.current) { clearTimeout(hoverOpenTimerRef.current); hoverOpenTimerRef.current = null; }
    if (hoverCloseTimerRef.current) { clearTimeout(hoverCloseTimerRef.current); hoverCloseTimerRef.current = null; }
  }, []);
  const handleClosePreview = useCallback(() => setPreviewSource(null), []);
  const handleClosePopover = useCallback(() => { clearHoverTimers(); setHoverPreview(null); }, [clearHoverTimers]);
  const handleOpenAllSources = useCallback(() => setOpenAllSourcesSignal(n => n + 1), []);
  const scheduleOpenHover = useCallback((source: GroundingSource, el: HTMLElement, delayMs: number) => {
    clearHoverTimers();
    citationTriggerRef.current = el;
    const rect = el.getBoundingClientRect();
    if (delayMs === 0) { setHoverPreview({ source, rect }); return; }
    hoverOpenTimerRef.current = setTimeout(() => setHoverPreview({ source, rect }), delayMs);
  }, [clearHoverTimers]);
  const scheduleCloseHover = useCallback(() => {
    clearHoverTimers();
    hoverCloseTimerRef.current = setTimeout(() => {
      if (document.getElementById(popoverId)?.contains(document.activeElement)) return;
      setHoverPreview(null);
    }, 160);
  }, [clearHoverTimers, popoverId]);
  useEffect(() => () => clearHoverTimers(), [clearHoverTimers]);
  useEffect(() => {
    const trigger = citationTriggerRef.current;
    if (!trigger) return;
    trigger.setAttribute('aria-expanded', String(Boolean(hoverPreview || previewSource)));
    return () => trigger.setAttribute('aria-expanded', 'false');
  }, [hoverPreview, previewSource]);

  const i18n_menu = {
    ko: { copy: '복사', edit: '수정' },
    en: { copy: 'Copy Text', edit: 'Edit' },
    es: { copy: 'Copiar texto', edit: 'Editar' },
    fr: { copy: 'Copier le texte', edit: 'Modifier' }
  };

  const mt = i18n_menu[language] || i18n_menu.ko;

  const i18n = {
    ko: { pdf: 'PDF 문서', attachment: '첨부파일', analyzing: '분석 중...', readAloud: '소리 내어 읽기', stopReading: '읽기 중지', preparingAudio: '음성 준비 중...' },
    en: { pdf: 'PDF Document', attachment: 'Attachment', analyzing: 'Analyzing...', readAloud: 'Read aloud', stopReading: 'Stop reading', preparingAudio: 'Preparing audio...' },
    es: { pdf: 'Documento PDF', attachment: 'Adjunto', analyzing: 'Analizando...', readAloud: 'Leer en voz alta', stopReading: 'Detener lectura', preparingAudio: 'Preparando audio...' },
    fr: { pdf: 'Document PDF', attachment: 'Pièce jointe', analyzing: 'Analyse...', readAloud: 'Lire à voix haute', stopReading: 'Arrêter la lecture', preparingAudio: "Préparation de l'audio..." }
  };

  const t = i18n[language] || i18n.ko;

  // 언마운트 때만 멈춘다. 의존성에 isPlaying 을 두면 true→false 전환의 cleanup 이
  // 전역 stopAudio() 를 불러, 이 메시지를 끊고 시작한 **다른 메시지의 재생**까지 죽인다.
  const isVoiceActiveRef = useRef(false);
  isVoiceActiveRef.current = isPlaying || isGenerating;
  useEffect(() => () => {
    if (isVoiceActiveRef.current) stopAudio();
  }, []);


  const handleCopy = () => {
    if (!message.content) return;
    copyTextToClipboard(message.content, setIsCopied);
  };

  const notifyTtsError = (kind: TtsErrorKind) => {
    const message = (TTS_ERROR_MESSAGES[kind][language] ?? TTS_ERROR_MESSAGES[kind].ko);
    const type = kind === 'guest' || kind === 'quota' || kind === 'empty' ? 'info' : 'error';
    window.dispatchEvent(new CustomEvent('custom-toast', { detail: { message, type } }));
  };

  const handlePlayVoice = async () => {
    // 모바일 브라우저 오디오 잠금 해제 (반드시 유무 제스처 이벤트 내에서 호출되어야 함).
    // 실패해도(오디오 장치 없음 등) 처리되지 않은 rejection 으로 새지 않게 잡아 안내한다.
    try {
      await initAudioContext();
    } catch (error) {
      console.warn('[TTS] audio init failed', error);
      notifyTtsError('server');
      return;
    }

    if (isPlaying || isGenerating) {
      stopAudio();
      setIsPlaying(false);
      setIsGenerating(false);
      return;
    }

    if (!message.content) return;

    // 카드·코드만 있는 답변은 서버까지 가지 않고 바로 알린다(서버도 같은 함수로 판정 — 422 안전망)
    const plainText = message.content.slice(0, 10000);
    if (!toSpeakableText(plainText)) {
      notifyTtsError('empty');
      return;
    }

    setIsGenerating(true);
    try {
      // 마크다운 정리는 서버가 한다(lib/tts-speakable.ts). 라우트 상한 10000자. 같은 원문은 다시 듣기 캐시에서 즉시 재생
      // 첫 오디오 청크가 도착하는 순간 스피너 → 정지 버튼으로 바뀐다
      await playSpeechStream(plainText, () => {
        setIsGenerating(false);
        setIsPlaying(true);
      });
    } catch (error) {
      // 사용자에게는 종류별 안내만 보이고 상태 코드·원문은 콘솔(warn)에만 남긴다.
      // console.error 는 개발 모드 오버레이에 원문을 띄우므로 쓰지 않는다.
      const kind: TtsErrorKind = error instanceof TtsError ? error.kind : 'server';
      console.warn('[TTS]', kind, error);
      notifyTtsError(kind);
    } finally {
      setIsGenerating(false);
      setIsPlaying(false);
    }
  };

  const handleLongPress = (e: React.MouseEvent | React.TouchEvent, x: number, y: number) => {
    // 기본 컨텍스트 메뉴 막기
    if (e.type === 'contextmenu') e.preventDefault();

    setContextMenu({ x, y, visible: true });
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (!isUser) return; // 길게 누르기는 사용자 프롬프트에만
    
    // 기존 타이머 정리 — 누수·오작동 방지
    if (longPressTimer) clearTimeout(longPressTimer);
    
    const touch = e.touches[0];
    const timer = setTimeout(() => {
      handleLongPress(e, touch.clientX, touch.clientY);
    }, 500); // 500ms 길게 누르기
    setLongPressTimer(timer);
  };

  const onTouchMove = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const onTouchEnd = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    if (!isUser) return; // 커스텀 메뉴는 사용자 프롬프트에만
    e.preventDefault();
    handleLongPress(e, e.clientX, e.clientY);
  };

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(prev => ({ ...prev, visible: false }));
    if (contextMenu.visible) {
      window.addEventListener('click', handleClickOutside);
      window.addEventListener('scroll', handleClickOutside, true);
    }
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('scroll', handleClickOutside, true);
    };
  }, [contextMenu.visible]);

  const userInteractionProps = isUser
    ? {
        onContextMenu,
        onTouchStart,
        onTouchMove,
        onTouchEnd,
      }
    : {};

  const MarkdownComponents = useMemo(() => ({
    // 본문 이미지는 약 후보 표의 로고·알약 사진뿐이다 — 원본 크기(최대 200KB 사진)로 표가 늘어나지 않게 작게 고정
    img: ({ alt, src }: { alt?: string; src?: string }) => (
      <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer"
        className={`inline-block align-middle my-0 rounded ${alt === '마크' ? 'h-5 w-auto' : 'h-12 w-auto max-w-[72px] object-contain'}`} />
    ),
    h1: ({ ...props }) => <h1 className="text-xl font-bold mb-4 mt-2 text-slate-900 dark:text-white" {...props} />,
    h2: ({ ...props }) => <h2 className="text-lg font-bold mb-3 mt-4 text-slate-800 dark:text-slate-100" {...props} />,
    h3: ({ ...props }) => <h3 className="text-base font-bold mb-2 mt-4 text-slate-800 dark:text-slate-200" {...props} />,
    p: ({ ...props }) => <p className="mb-4 last:mb-0 leading-relaxed text-[15px] sm:text-[16px]" style={{ overflowWrap: 'anywhere' }} {...props} />,
    ul: ({ ...props }) => <ul className="list-disc ml-5 mb-4 space-y-2" {...props} />,
    ol: ({ ...props }) => <ol className="list-decimal ml-5 mb-4 space-y-2" {...props} />,
    // `break-all` 은 쓰지 않는다 — 넘치지 않아도 아무 글자에서나 끊어 단어가 한 글자씩 갈라진다.
    // 긴 URL·해시처럼 진짜 끊어야 하는 경우는 옆의 `overflowWrap: 'anywhere'` 가 넘칠 때만 끊는다.
    li: ({ ...props }) => <li className="pl-1 text-slate-700 dark:text-slate-300" style={{ overflowWrap: 'anywhere' }} {...props} />,
    strong: ({ ...props }) => <strong className="font-bold text-slate-900 dark:text-white" {...props} />,
    em: ({ ...props }) => <em className="italic text-slate-700 dark:text-slate-300" {...props} />,
    a: ({ children, href, ...props }: any) => {
      const label = React.Children.toArray(children).join('').trim();
      const source = validSources.find(item => item.uri === href);
      const isCitation = /^\d+$/.test(label) && source?.citationNumber === Number(label);
      if (isCitation) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${language === 'ko' ? '출처' : language === 'es' ? 'Fuente' : 'Source'} ${label}: ${source.title}`}
            aria-haspopup="dialog"
            aria-expanded="false"
            aria-controls={popoverId}
            onKeyDown={(event) => {
              if (!isMobilePreviewViewport() && event.key === 'ArrowDown') {
                event.preventDefault();
                scheduleOpenHover(source, event.currentTarget, 0);
                requestAnimationFrame(() => document.getElementById(popoverId)?.querySelector<HTMLElement>('a,button')?.focus());
              }
            }}
            onMouseEnter={(e) => {
              if (!isMobilePreviewViewport()) scheduleOpenHover(source, e.currentTarget, 180);
            }}
            onMouseLeave={() => {
              if (!isMobilePreviewViewport()) scheduleCloseHover();
            }}
            onFocus={(e) => {
              if (suppressFocusPreview.current) { suppressFocusPreview.current = false; return; }
              if (!isMobilePreviewViewport()) scheduleOpenHover(source, e.currentTarget, 0);
            }}
            onBlur={() => {
              if (!isMobilePreviewViewport()) scheduleCloseHover();
            }}
            onClick={(e) => {
              // 모바일·터치에서는 새 탭 즉시 이동 대신 미니 바텀시트로 출처를 먼저 보여준다(PLAN_SOURCE_PREVIEW_261215).
              if (isMobilePreviewViewport()) {
                e.preventDefault();
                citationTriggerRef.current = e.currentTarget;
                setPreviewSource(source);
              } else {
                clearHoverTimers();
                setHoverPreview(null);
              }
            }}
            className="relative -top-0.5 mx-0.5 inline-flex min-w-5 h-5 items-center justify-center rounded-md border border-primary-300/70 dark:border-primary-500/40 bg-primary-50 dark:bg-primary-500/10 px-1 text-[10px] font-bold leading-none text-primary-700 dark:text-primary-300 no-underline hover:bg-primary-100 dark:hover:bg-primary-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            {...props}
          >
            {label}
          </a>
        );
      }
      return <a className="text-primary-600 dark:text-primary-400 hover:underline transition-all font-medium" target="_blank" rel="noopener noreferrer" href={href} {...props}>{children}</a>;
    },
    kbd: ({ ...props }) => <kbd className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-1.5 py-0.5 rounded shadow-sm text-[11px] font-sans mx-0.5 font-bold" {...props} />,
    blockquote: ({ ...props }) => <blockquote className="border-l-4 border-slate-200 dark:border-indigo-400/50 pl-4 py-1 my-4 italic text-slate-500 dark:text-white/70" {...props} />,
    hr: () => <hr className="my-8 border-t border-slate-200 dark:border-white/5" />,
    code: ({ children, className, ...props }: any) => {
      const isInline = !className || !className.includes('language-');
      return (
        <code
          className={isInline
            ? "bg-slate-100 dark:bg-[#2a2a2c] px-1.5 py-0.5 rounded-md text-[0.9em] font-mono font-medium text-primary-700 dark:text-primary-400 border border-slate-200 dark:border-white/5 mx-0.5"
            : "block text-inherit font-mono"
          }
          {...props}
        >
          {children}
        </code>
      );
    },
    pre: CodeBlock,
    table: ({ children }: any) => (
      <div className="my-4 sm:my-8 rounded-2xl border border-slate-200/50 dark:border-white/5 shadow-sm table-scrollbar" style={{ maxHeight: '400px', overflowX: 'auto', overflowY: 'auto' }}>
        {/* keep-all: 한국어는 word-break:normal 에서 음절마다 줄을 바꿀 수 있어, 표가 열을 최소 폭으로
            접으면 단어 중간이 끊긴다. keep-all 은 공백에서만 끊는다 — 단어 하나가 칸보다 길면 열이 그만큼
            넓어지고, 넘치면 바깥 div 가 가로 스크롤한다. */}
        <table className="min-w-full text-left border-collapse" style={{ wordBreak: 'keep-all', overflowWrap: 'normal' }}>{children}</table>
      </div>
    ),
    thead: ({ children }: any) => <thead className="bg-slate-50/50 dark:bg-white/[0.02] border-b border-slate-200/50 dark:border-white/5">{children}</thead>,
    th: ({ children }: any) => <th className="px-3 py-2 sm:px-4 sm:py-3.5 font-black text-slate-700 dark:text-slate-200 border-r border-slate-100 dark:border-white/5 last:border-r-0 text-[10px] sm:text-[11px] uppercase tracking-widest bg-slate-50/50 dark:bg-white/[0.02] whitespace-nowrap">{children}</th>,
    // `td` 는 줄바꿈을 허용한다 — nowrap 이면 긴 셀 하나가 표 전체를 가로 스크롤로 만들어
    // 모바일에서 나머지 열이 화면 밖으로 밀린다(프롬프트의 "셀 ≤12단어" 규칙만으로는 못 막는다).
    // `th` 는 nowrap 유지 — 헤더는 짧고, 헤더가 접히면 열 폭 기준이 흔들린다.
    // 숫자 정렬은 `tabular-nums` 가 잡는다.
    td: ({ children }: any) => <td className="px-3 py-2 sm:px-4 sm:py-3.5 text-slate-600 dark:text-slate-300 border-b border-slate-50 dark:border-white/5 border-r border-slate-50 dark:border-white/5 last:border-r-0 group-last:border-b-0 text-[12px] sm:text-[14px] leading-snug sm:leading-relaxed align-middle tabular-nums">{children}</td>,
    tr: ({ children }: any) => <tr className="group border-b border-slate-50 dark:border-white/5 last:border-b-0 hover:bg-slate-50/30 dark:hover:bg-white/[0.01] transition-colors">{children}</tr>,
  }), [validSources, language, popoverId, scheduleOpenHover, scheduleCloseHover, clearHoverTimers]);

  // 파일 크기를 사람이 읽기 편한 형식으로 변환
  const formatFileSize = (bytes?: number): string => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const renderSingleAttachment = (att: any, index?: number) => {
    if (!att) return null;

    const isImage = att.mimeType.startsWith('image/');
    const isPDF = att.mimeType === 'application/pdf';
    const isVideo = att.mimeType.startsWith('video/');
    const sizeLabel = formatFileSize(att.fileSize);

    if (isImage) {
      return (
        <div
          key={index}
          className={`mb-2 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/60 shadow-sm cursor-pointer hover:opacity-95 transition-opacity w-full max-w-[220px] ${isUser ? 'ml-auto' : ''}`}
          style={{ aspectRatio: '16/9' }}
          onClick={() => att.data && setZoomSrc(att.data)}
        >
          <AttachmentImage
            src={att.data}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }

    if (isVideo) {
      return (
        <div key={index} className={`mb-2 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/60 shadow-sm sm:max-w-[420px] bg-black flex items-center justify-center relative`} style={{ aspectRatio: '16/9' }}>
          <video src={att.data} controls className="w-full h-full" />
        </div>
      );
    }

    if (isPDF) {
      return (
        <div key={index} className={`mb-2 flex w-fit max-w-full items-center gap-3 px-3.5 py-3 rounded-2xl ${isUser ? 'ml-auto' : ''} bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-red-300 dark:hover:border-red-500/40 transition-colors ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-500/10 flex items-center justify-center text-red-500 flex-shrink-0 border border-red-100 dark:border-red-500/20">
            <i className="fa-solid fa-file-pdf text-2xl"></i>
          </div>
          <div className={`flex flex-col min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate" style={{ maxWidth: '280px' }}>
              {att.fileName || 'document.pdf'}
            </span>
            <div className={`flex items-center gap-1.5 mt-0.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">pdf</span>
              {sizeLabel && <><span className="text-[10px] text-slate-300 dark:text-slate-600">·</span><span className="text-[10px] text-slate-400">{sizeLabel}</span></>}
            </div>
          </div>
        </div>
      );
    }

    const isWord  = att.mimeType.includes('word')           || att.fileName?.endsWith('.docx');
    const isExcel = att.mimeType.includes('sheet')          || att.fileName?.endsWith('.xlsx');
    const isPPT   = att.mimeType.includes('presentationml') || att.fileName?.endsWith('.pptx');
    const isCSV   = att.mimeType.includes('csv')            || att.fileName?.endsWith('.csv');
    const isHWPX  = att.mimeType.includes('hwpx') || att.mimeType.includes('x-hwp') || att.fileName?.endsWith('.hwpx');
    const docIcon = isWord  ? { icon: 'fa-file-word',       color: 'text-blue-500',   bg: 'bg-blue-50 dark:bg-blue-500/10',   border: 'border-blue-100 dark:border-blue-500/20',   hover: 'hover:border-blue-300 dark:hover:border-blue-500/40' }
                  : isExcel ? { icon: 'fa-file-excel',      color: 'text-green-700',  bg: 'bg-green-50 dark:bg-green-700/10', border: 'border-green-100 dark:border-green-700/20', hover: 'hover:border-green-300 dark:hover:border-green-700/40' }
                  : isPPT   ? { icon: 'fa-file-powerpoint', color: 'text-orange-600', bg: 'bg-orange-50 dark:bg-orange-600/10', border: 'border-orange-100 dark:border-orange-500/20', hover: 'hover:border-orange-300 dark:hover:border-orange-500/40' }
                  : isCSV   ? { icon: 'fa-file-csv',        color: 'text-green-600',  bg: 'bg-green-50 dark:bg-green-600/10', border: 'border-green-100 dark:border-green-500/20', hover: 'hover:border-green-300 dark:hover:border-green-500/40' }
                  : isHWPX  ? { icon: 'fa-file-lines',      color: 'text-blue-400',   bg: 'bg-blue-50 dark:bg-blue-400/10',   border: 'border-blue-100 dark:border-blue-400/20',   hover: 'hover:border-blue-300 dark:hover:border-blue-400/40' }
                  :           { icon: 'fa-file',             color: 'text-slate-400',  bg: 'bg-slate-50 dark:bg-slate-400/10', border: 'border-slate-200 dark:border-slate-400/20', hover: 'hover:border-slate-300 dark:hover:border-slate-400/40' };
    const docLabel = isWord ? 'docx' : isExcel ? 'xlsx' : isPPT ? 'pptx' : isCSV ? 'csv' : isHWPX ? 'hwpx' : 'file';
    return (
      <div key={index} className={`mb-2 flex w-fit max-w-full items-center gap-3 px-3.5 py-3 rounded-2xl ${isUser ? 'ml-auto' : ''} bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] ${docIcon.hover} transition-colors ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
        <div className={`w-12 h-12 rounded-xl ${docIcon.bg} flex items-center justify-center flex-shrink-0 border ${docIcon.border}`}>
          <i className={`fa-solid ${docIcon.icon} ${docIcon.color} text-2xl`}></i>
        </div>
        <div className={`flex flex-col min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate" style={{ maxWidth: '280px' }}>{att.fileName || docLabel}</span>
          <div className={`flex items-center gap-1.5 mt-0.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{docLabel}</span>
            {sizeLabel && <><span className="text-[10px] text-slate-300 dark:text-slate-600">·</span><span className="text-[10px] text-slate-400">{sizeLabel}</span></>}
          </div>
        </div>
      </div>
    );
  };

  const renderAttachments = () => {
    if (message.attachments && message.attachments.length > 0) {
      // 첨부 여러 개
      const images = message.attachments.filter(a => a.mimeType.startsWith('image/'));
      const others = message.attachments.filter(a => !a.mimeType.startsWith('image/'));

      return (
        <div className="flex flex-col w-full">
          {images.length > 0 && (
            <div className={`grid ${images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} gap-2 mb-2`}>
              {images.map((img, i) => (
                <div
                  key={i}
                  className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/60 shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
                  style={{ aspectRatio: '16/9' }}
                  onClick={() => img.data && setZoomSrc(img.data)}
                >
                  <AttachmentImage src={img.data} className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
          )}
          {others.map((att, i) => renderSingleAttachment(att, i))}
        </div>
      );
    }

    // 단일 첨부(attachments 배열 이전 형태)
    return renderSingleAttachment(message.attachment);
  };

  const renderContent = (content: string) => {
    // 시각화 블록 기준으로 나누기
    const parts: { type: 'text' | 'chart' | 'chemical' | 'bio' | 'constellation' | 'diagram' | 'biosim' | 'mathplot' | 'crystal' | 'drug' | 'pharmacy' | 'hospital' | 'vet' | 'law' | 'movie' | 'paper' | 'weather' | 'chart_loading'; content?: string; data?: any }[] = [];
    const blockRegex = /```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|paper|weather)\s*\n([\s\S]*?)\n```/gi;
    let lastIndex = 0;
    let match;

    while ((match = blockRegex.exec(content)) !== null) {
      const blockType = match[1].toLowerCase();

      // 블록 앞 텍스트 추가
      if (match.index > lastIndex) {
        let textPart = content.substring(lastIndex, match.index);
        // <br> 태그를 구분 기호로 — rehypeRaw 가 없어 표 셀 안의 <br> 이 글자로 보인다
        textPart = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(textPart))).replace(/<br\s*\/?>/gi, ' · '));
        // 숫자 범위 처리 (1~10 -> 1&#126;10)
        textPart = textPart.replace(/(\d)~(\d)/g, '$1&#126;$2');
        // 한글 조사 앞 `**` 보정은 remarkCjkFriendly 가 파서 단에서 한다 — 정규식으로 하면 앞 강조의 닫는
        // `**` 와 뒤 강조의 여는 `**` 를 한 쌍으로 오인해 강조가 깨진다 → DEV_260801 §3-4-1
        // 스트리밍 중 닫히지 않은 굵게 표시 닫기
        if ((textPart.match(/\*\*/g) || []).length % 2 !== 0) {
          textPart += '**';
        }
        parts.push({
          type: 'text',
          content: textPart
        });
      }

      // 시각화 블록 추가
      try {
        // 파싱 전에 흔한 AI JSON 실수 보정:
        // 1. 빈 칸 배열 [, , ,] → 빈 자리 제거
        // 2. ] 나 } 앞 끝 쉼표
        const repaired = match[2]
          .replace(/,\s*(?=[,\]\}])/g, '')   // 끝·연속 쉼표
          .replace(/\[\s*,/g, '[')            // 배열 첫 쉼표
          .replace(/,\s*\]/g, ']');           // ] 앞 끝 쉼표
        const jsonData = JSON.parse(repaired);
        if (blockType === 'chart' || blockType === 'treemap') {
          parts.push({ type: 'chart', data: jsonData });
        } else if (blockType === 'smiles') {
          // 빈 SMILES 는 그릴 게 없다 — 배지만 남은 빈 카드를 만들지 않는다(lib/pubchem.ts)
          if (hasDrawableSmiles(jsonData)) parts.push({ type: 'chemical', data: jsonData });
        } else if (blockType === 'bio') {
          parts.push({ type: 'bio', data: jsonData });
        } else if (blockType === 'constellation') {
          parts.push({ type: 'constellation', data: jsonData });
        } else if (blockType === 'diagram') {
          parts.push({ type: 'diagram', data: jsonData });
        } else if (blockType === 'biosim') {
          parts.push({ type: 'biosim', data: jsonData });
        } else if (blockType === 'mathplot') {
          parts.push({ type: 'mathplot', data: jsonData });
        } else if (blockType === 'crystal') {
          // 모르는 type·원소면 그리지 않는다 — 좌표는 코드가 계산하므로 형식이 맞아야만 카드가 된다
          const crystal = normalizeCrystal(jsonData);
          if (crystal) parts.push({ type: 'crystal', data: crystal });
        } else if (blockType === 'drug') {
          parts.push({ type: 'drug', data: jsonData });
        } else if (blockType === 'pharmacy') {
          parts.push({ type: 'pharmacy', data: jsonData });
        } else if (blockType === 'hospital') {
          parts.push({ type: 'hospital', data: jsonData });
        } else if (blockType === 'vet') {
          parts.push({ type: 'vet', data: jsonData });
        } else if (blockType === 'law') {
          parts.push({ type: 'law', data: jsonData });
        } else if (blockType === 'movie') {
          parts.push({ type: 'movie', data: jsonData });
        } else if (blockType === 'paper') {
          parts.push({ type: 'paper', data: jsonData });
        } else if (blockType === 'weather') {
          parts.push({ type: 'weather', data: jsonData });
        }
      } catch (e) {
        // 잘못된 시각화 블록은 조용히 건너뛴다 — 원문 JSON 을 채팅에 쏟지 않는다
      }

      lastIndex = blockRegex.lastIndex;
    }

    // 남은 텍스트 추가
    if (lastIndex < content.length) {
      // 스트리밍 중 작성 중인 마지막 표는 숨겨 한 번에 나타나게 한다 (PLAN §11-1)
      const remainingText = gateStreamingTables(content.substring(lastIndex), isStreaming);

      // 미완성 시각화 블록·닫히지 않은 수식 블록 확인 (스트리밍)
      const hasIncompleteViz = /```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|weather)/i.test(remainingText);
      const hasUnclosedMath = (remainingText.match(/\$\$/g) || []).length % 2 !== 0;

      if (hasIncompleteViz || hasUnclosedMath) {
        let visibleText = remainingText;
        if (hasIncompleteViz) {
          visibleText = visibleText.split(/```json\s*:\s*(chart|treemap|smiles|bio|constellation|diagram|biosim|mathplot|crystal|drug|pharmacy|hospital|vet|law|movie|weather)/i)[0];
        } else if (hasUnclosedMath) {
          visibleText = visibleText.substring(0, visibleText.lastIndexOf('$$'));
        }

        if (visibleText.trim()) {
          // 숫자 범위 처리 (1~10 -> 1&#126;10)
          let processedVisible = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(visibleText)))).replace(/<br\s*\/?>/gi, ' · ').replace(/(\d)~(\d)/g, '$1&#126;$2');
          // (제거됨) 한글 볼드 보정 정규식 — remarkCjkFriendly 로 대체. 사유는 위 동일 지점 주석 참조.

          // 스트리밍 중 닫히지 않은 코드 블록 닫기
          const backticks = processedVisible.match(/```/g);
          if (backticks && backticks.length % 2 !== 0) {
            processedVisible += '\n```';
          }
          // 스트리밍 중 닫히지 않은 굵게 표시 닫기
          if ((processedVisible.match(/\*\*/g) || []).length % 2 !== 0) {
            processedVisible += '**';
          }

          parts.push({
            type: 'text',
            content: processedVisible
          });
        }
        // 스트리밍 중에만 로딩 플레이스홀더 표시 — 스트림 종료 후 미완성 블록은 조용히 드롭
        if (isStreaming) {
          parts.push({ type: 'chart_loading' } as any);
        }
      } else {
        // 숫자 범위 처리 (1~10 -> 1&#126;10)
        let processedRemaining = escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(remainingText)))).replace(/<br\s*\/?>/gi, ' · ').replace(/(\d)~(\d)/g, '$1&#126;$2');
        // (제거됨) 한글 볼드 보정 정규식 — remarkCjkFriendly 로 대체. 사유는 위 동일 지점 주석 참조.

        // 스트리밍 중 닫히지 않은 코드 블록 닫기
        const backticks = processedRemaining.match(/```/g);
        if (backticks && backticks.length % 2 !== 0) {
          processedRemaining += '\n```';
        }
        // 스트리밍 중 닫히지 않은 굵게 표시 닫기
        if ((processedRemaining.match(/\*\*/g) || []).length % 2 !== 0) {
          processedRemaining += '**';
        }

        parts.push({
          type: 'text',
          content: processedRemaining
        });
      }
    }

    // 날씨 카드 바로 뒤의 글(한 줄 + 카드 뒤 답)은 카드 위에 그린다 — 모바일에서 카드가 화면을 채워 아래 글이 안 보인다.
    // 서버는 카드를 먼저 보낸다(답을 기다리면 카드가 2~3s 늦는다) → 순서는 화면에서만 바꾼다(DEV_261125 §11-8).
    for (let i = 0; i < parts.length - 1; i++) {
      if (parts[i].type === 'weather' && parts[i + 1].type === 'text') {
        [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]];
        i++;
      }
    }

    return (
      <>
        {parts.map((part, idx) => {
          // 지연 로드 컴포넌트용 로딩 폴백
          const LoadingFallback = () => (
            <div className="w-full my-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-white/5 animate-pulse">
              <div className="h-[280px] flex flex-col items-center justify-center gap-3 text-slate-400">
                <i className="fa-solid fa-spinner fa-spin text-2xl"></i>
                <span className="text-sm font-medium">Loading...</span>
              </div>
            </div>
          );

          if (part.type === 'chart') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <ChartRenderer chartData={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'chemical') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <ChemicalRenderer smiles={part.data.smiles} name={part.data.text || part.data.name} lookupName={part.data.name} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'crystal') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <CrystalRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'bio') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <BioRenderer bioData={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'constellation') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <ConstellationRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'diagram') {
            // parameters 형식만 그린다 — 옛 형식(forces·before/after)은 canvas 를 지우며 안내로 바꿨다(DEV_261103 4-C)
            const physics = normalizePhysics(part.data);
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  {physics ? <PhysicsDiagram data={physics} language={language} /> : <LegacyDiagramNotice language={language} />}
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'mathplot') {
            // 식을 못 읽으면 빈자리 대신 한 줄 — 좌표는 모델이 아니라 lib/mathplot 이 계산한다(PLAN_MATHPLOT_261213)
            const plot = normalizeMathPlot(part.data);
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  {plot ? <MathPlotRenderer data={plot} language={language} /> : <MathPlotUnsupportedNotice language={language} />}
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'biosim') {
            // 프롬프트의 "최대 3개"를 모델이 자주 넘긴다(A/B 실측) — 넘친 카드는 그리지 않고 첫 자리에 한 줄만 알린다
            const ordinal = parts.slice(0, idx).filter(p => p.type === 'biosim').length;
            if (ordinal > MAX_BIOSIM_CARDS) return null;
            if (ordinal === MAX_BIOSIM_CARDS) {
              return (
                <Suspense key={idx} fallback={null}>
                  <BioSimLimitNotice language={language} />
                </Suspense>
              );
            }
            // 모르는 type 은 그리지 않고 지원 범위를 알린다 — 숫자를 LLM 이 만들지 않게 계산은 lib/biosim 이 한다
            const biosim = normalizeBioSim(part.data);
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  {biosim ? <BioSimRenderer data={biosim} language={language} /> : <BioSimUnsupportedNotice language={language} />}
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'drug') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <DrugRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'pharmacy') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <PharmacyRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'hospital') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <HospitalRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'vet') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <VetRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'law') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <LawRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'paper') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <PaperRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'movie') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <MovieRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'weather') {
            return (
              <ErrorBoundary key={idx}>
                <Suspense fallback={<LoadingFallback />}>
                  <WeatherRenderer data={part.data} language={language} />
                </Suspense>
              </ErrorBoundary>
            );
          }
          if (part.type === 'chart_loading') {
            return (
              <div key={idx} className="w-full my-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-white/5 animate-pulse">
                <div className="h-[280px] flex flex-col items-center justify-center gap-3 text-slate-400">
                  <i className="fa-solid fa-flask text-2xl animate-bounce"></i>
                  <span className="text-sm font-medium">{t.analyzing}</span>
                </div>
              </div>
            );
          }
          return (
            <div key={idx} className="prose dark:prose-invert max-w-none prose-p:leading-relaxed [overflow-wrap:anywhere] [word-break:break-word] prose-table:[word-break:normal] prose-table:[overflow-wrap:normal]">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkCjkFriendly]}
                rehypePlugins={[rehypeKatex]}
                components={MarkdownComponents as any}
              >
                {part.content || ''}
              </ReactMarkdown>
            </div>
          );
        })}
      </>
    );
  };

  // 카드는 고정 폭 말풍선 — 말풍선이 내용에 맞춰 줄면 본문 길이(없을 때도 있음)에 따라 같은 카드도 크기가 바뀐다
  const hasFixedCard = !isUser && !!message.content?.match(/```json\s*:\s*(chart|treemap|smiles|bio|biosim|mathplot|diagram|constellation|crystal|drug|paper|pharmacy|hospital|vet|law)\b/i);
  // 영화 카드: 데스크톱에서만 넓힌다(칩 2열에 폭 필요). 모바일은 기본 95%
  const hasMovieBlock = !isUser && !!message.content?.match(/```json\s*:\s*movie/i);
  // Weather cards: 카드 자체가 sm:max-w-[480px]로 상한을 갖는다. 말풍선이 좁으면 그 상한이
  // 발현 못 해 오히려 작아 보이므로, 데스크톱에서 말풍선을 넉넉히 열어 카드 상한이 폭을 결정하게 함.
  const hasWeatherBlock = !isUser && !!message.content?.match(/```json\s*:\s*weather/i);
  const outerMaxWidth = hasFixedCard
    ? 'w-[98%] sm:w-[92%] max-w-[98%] sm:max-w-[92%]'
    : (hasMovieBlock || hasWeatherBlock)
      ? 'max-w-[95%] sm:w-[92%] sm:max-w-[92%]'
      : 'max-w-[95%] sm:max-w-[85%]';

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'} ${isUser ? 'mb-8' : 'mt-4 mb-10 sm:mt-0 sm:mb-8'} group animate-in fade-in slide-in-from-bottom-1`} data-motion={isNew ? 'new' : undefined}>
      <div className={`flex ${outerMaxWidth} ${isUser ? 'flex-row-reverse' : 'flex-row'} items-start gap-3 sm:gap-4`}>

        {!isUser && (
          <div className="flex-shrink-0 mt-1">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 via-primary-500 to-violet-500 flex items-center justify-center shadow-lg shadow-primary-500/10">
              <i className="fa-solid fa-sparkles text-white text-[10px]"></i>
            </div>
          </div>
        )}

        <div className={`flex min-h-0 flex-col ${isUser ? 'items-end' : 'items-start'} min-w-0 flex-1 ${isUser ? 'overflow-hidden' : ''}`}>

          {renderAttachments()}

          {/* YouTube 임베드 */}
          {!isUser && message.groundingSources && message.groundingSources.length > 0 && (
            (() => {
              const youtubeSource = message.groundingSources.find(s => 
                s.uri.includes('youtube.com') || s.uri.includes('youtu.be')
              );
              if (youtubeSource) {
                return (
                  <ErrorBoundary>
                    <Suspense fallback={<div className="w-full aspect-video bg-slate-100 dark:bg-white/5 animate-pulse rounded-2xl mb-4" />}>
                      <YoutubeEmbed url={youtubeSource.uri} />
                    </Suspense>
                  </ErrorBoundary>
                );
              }
              return null;
            })()
          )}

          <div 
            {...userInteractionProps}
            className={`relative transition-all duration-300 cursor-default ${isUser
            ? 'overflow-hidden px-4 sm:px-5 py-3 rounded-[24px] bg-[#e5eaf9] dark:bg-indigo-500/20 dark:border dark:border-indigo-500/30 text-slate-800 dark:text-indigo-100 shadow-sm w-fit max-w-full ml-auto'
            : 'px-1 py-1 text-slate-800 dark:text-[#e3e3e3] w-full'
            }`} style={{ overflowWrap: 'anywhere', wordBreak: 'break-all', touchAction: isUser ? 'pan-y' : 'auto', WebkitTouchCallout: isUser ? 'none' : 'default' }}>
            <div className="font-normal leading-relaxed w-full">
              {message.content ? (
                renderContent(message.content)
              ) : (
                <div className="flex space-x-1.5 py-4">
                  <div className="w-2 h-2 bg-indigo-300 dark:bg-indigo-400 rounded-full animate-bounce [animation-duration:0.8s]"></div>
                  <div className="w-2 h-2 bg-indigo-300 dark:bg-indigo-400 rounded-full animate-bounce [animation-duration:0.8s] [animation-delay:0.2s]"></div>
                  <div className="w-2 h-2 bg-indigo-300 dark:bg-indigo-400 rounded-full animate-bounce [animation-duration:0.8s] [animation-delay:0.4s]"></div>
                </div>
              )}
            </div>

            {!isUser && message.content && (
              <div className="flex items-center gap-4 mt-3 ml-1 select-none">
                <button
                  onClick={handlePlayVoice}
                  className={`flex items-center justify-center w-8 h-8 rounded-full transition-all duration-200 ${isPlaying || isGenerating ? 'text-primary-500 bg-primary-50 dark:bg-primary-900/10 ring-1 ring-primary-200 dark:ring-primary-800' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'}`}
                  title={isGenerating ? t.preparingAudio : isPlaying ? t.stopReading : t.readAloud}
                  aria-label={isGenerating ? t.preparingAudio : isPlaying ? t.stopReading : t.readAloud}
                >
                  <i className={`fa-solid ${isGenerating ? 'fa-spinner fa-spin' : isPlaying ? 'fa-stop' : 'fa-volume-high'} text-[13px]`}></i>
                </button>

                <button
                  onClick={handleCopy}
                  className={`flex items-center justify-center w-8 h-8 rounded-full transition-all duration-200 ${isCopied ? 'text-green-500 bg-green-50 dark:bg-green-900/10 ring-1 ring-green-200 dark:ring-green-800' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'}`}
                  title="Copy Text"
                >
                  <i className={`fa-solid ${isCopied ? 'fa-check' : 'fa-copy'} text-[13px]`}></i>
                </button>
              </div>
            )}
          </div>

          {!isUser && (() => {
            // 본문에서 약 칩 추출
            const drugChips: { name: string; pharmUrl?: string }[] = [];
            if (message.content) {
              const drugRegex = /```json\s*:\s*drug\s*\n([\s\S]*?)\n```/gi;
              let m;
              while ((m = drugRegex.exec(message.content)) !== null) {
                try {
                  const d = JSON.parse(m[1]);
                  if (d.name) drugChips.push({ name: d.name, pharmUrl: d.pharm_url });
                } catch {}
              }
            }
            const hasGrounding = message.groundingSources && message.groundingSources.length > 0;
            if (!hasGrounding && drugChips.length === 0) return null;
            return (
              <div className="mt-6 flex flex-wrap gap-2 animate-in fade-in">
                {/* 출처 성격 라벨은 차트 답변에만 — 범위가 "차트 수치의 근거" 다(PLAN_CHART_SOURCE_261106 §5) */}
                {hasGrounding && (
                  <SourceBar
                    sources={validSources}
                    language={language}
                    showKinds={/```json\s*:\s*chart/i.test(message.content || '')}
                    openAllSignal={openAllSourcesSignal}
                    onRestoreFocus={restoreCitationFocus}
                  />
                )}
                <SourcePreviewSheet
                  id={popoverId}
                  source={previewSource}
                  language={language}
                  totalCount={validSources.length}
                  onClose={handleClosePreview}
                  onRestoreFocus={restoreCitationFocus}
                  onOpenAll={hasGrounding ? handleOpenAllSources : undefined}
                />
                <SourcePreviewPopover
                  source={hoverPreview?.source ?? null}
                  anchorRect={hoverPreview?.rect ?? null}
                  language={language}
                  totalCount={validSources.length}
                  onMouseEnter={clearHoverTimers}
                  onMouseLeave={scheduleCloseHover}
                  onClose={handleClosePopover}
                  id={popoverId}
                  triggerRef={citationTriggerRef}
                  onEscape={handleEscapePopover}
                  onOpenAll={hasGrounding ? handleOpenAllSources : undefined}
                />
                {drugChips.map((chip, idx) => {
                  const normName = chip.name
                    .replace(/\(.*?\)/g, '')
                    .replace(/\s*\d+(\.\d+)?\s*(밀리그[램람]|마이크로그[램람]|그[램람]|mg|mcg|g|%|IU|ml|mL)/gi, '')
                    .trim();
                  const href = `https://www.connectdi.com/mobile/drug/?pap=search_result&search_keyword_type=all&search_keyword=${encodeURIComponent(normName)}`;
                  return (
                    <a
                      key={`drug-${idx}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-4 py-2 rounded-full bg-slate-50 dark:bg-white/[0.07] border border-slate-200 dark:border-white/10 hover:border-primary-500 dark:hover:border-primary-400/60 transition-all group"
                    >
                      <img
                        src="https://www.google.com/s2/favicons?domain=connectdi.com&sz=32"
                        alt=""
                        className="w-3.5 h-3.5 mr-2"
                      />
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[150px]">connectdi.com</span>
                    </a>
                  );
                })}
              </div>
            );
          })()}

          {!isUser && message.isCutOff && (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-amber-400/80 animate-in fade-in">
              <i className="fa-solid fa-triangle-exclamation text-[10px]" />
              <span>응답이 불완전할 수 있습니다</span>
            </div>
          )}
        </div>
      </div>

      {/* 커스텀 컨텍스트 메뉴 — body 로 포털: 메시지 루트의 animate-in 이 쌓임 맥락을 만들어 다음 턴 메시지가 메뉴 위에 그려진다 */}
      <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
      {contextMenu.visible && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed z-[9999] min-w-[140px] overflow-hidden rounded-2xl bg-white/80 dark:bg-[#262626]/90 backdrop-blur-xl border border-slate-200/50 dark:border-white/10 shadow-2xl motion-enabled animate-in fade-in zoom-in-95"
          style={{ 
            left: `${Math.min(contextMenu.x, window.innerWidth - 150)}px`, 
            top: `${Math.min(contextMenu.y, window.innerHeight - 100)}px` 
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-col p-1.5">
            <button
              onClick={() => {
                handleCopy();
                setContextMenu(prev => ({ ...prev, visible: false }));
              }}
              className="group flex items-center justify-between w-full px-3 py-2.5 text-left text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-all active:scale-95"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/5 flex items-center justify-center group-hover:bg-primary-500/10 group-hover:text-primary-500 transition-colors">
                  <i className="fa-solid fa-copy text-[14px]"></i>
                </div>
                <span>{mt.copy}</span>
              </div>
            </button>
            
            {isUser && onEdit && (
              <button
                onClick={() => {
                  if (message.content) onEdit(message.content);
                  setContextMenu(prev => ({ ...prev, visible: false }));
                }}
                className="group flex items-center justify-between w-full px-3 py-2.5 text-left text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-all active:scale-95"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/5 flex items-center justify-center group-hover:bg-primary-500/10 group-hover:text-primary-500 transition-colors">
                    <i className="fa-solid fa-pen text-[14px]"></i>
                  </div>
                  <span>{mt.edit}</span>
                </div>
              </button>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ChatMessage;
