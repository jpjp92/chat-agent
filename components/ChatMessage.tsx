import React, { useMemo, useState, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import ErrorBoundary from './ErrorBoundary';
import SourceBar, { SourceFavicon } from './SourceBar';
import SourcePreviewSheet from './SourcePreviewSheet';
import SourcePreviewPopover from './SourcePreviewPopover';
import ImageLightbox from './ImageLightbox';
import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import { CHAT_REMARK_PLUGINS } from '../utils/chatMarkdown';
import rehypeKatex from 'rehype-katex';
import { Role, Message, UserProfile, type Language } from '../types';
import { extractDrugChips, splitMessageParts } from '../lib/message-parts';
import { FIXED_CARD_RE } from '../lib/chat-blocks';
import { linkPaperMarkers, paperCardJson, paperCitations } from '../lib/paper-markers';
import { answerCopyText } from '../lib/copy-text';
import { CardPart } from './chat-message/CardPart';
import { MessageAttachments } from './chat-message/attachments';
import { useMarkdownComponents } from './chat-message/markdown';
import { useSourcePreview } from './chat-message/useSourcePreview';
import { useMessageActions } from './chat-message/useMessageActions';

// 유튜브 임베드는 지연 로드
const YoutubeEmbed = lazy(() => import('./YoutubeEmbed'));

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

const ChatMessage: React.FC<ChatMessageFullProps> = ({ message, language = 'ko', onEdit, isStreaming = false, isNew = false }) => {
  const isUser = message.role === Role.USER;
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const sp = useSourcePreview(message.groundingSources);
  const { validSources, popoverId, citationTriggerRef, previewSource, hoverPreview, previewGroup, openAllSourcesSignal,
    handleClosePreview, handleClosePopover, handleOpenAllSources, handleEscapePopover, restoreCitationFocus,
    clearHoverTimers, scheduleCloseHover } = sp;
  // 논문 번호 칩 — 카드가 오기 전엔 먼저 받은 목록으로, 온 뒤(저장된 대화 포함)엔 카드로
  const paperJson = isUser ? '' : paperCardJson(message.content || '');
  const paperCites = useMemo(() => {
    if (!paperJson) return paperCitations(message.paperRefs);
    try { return paperCitations(JSON.parse(paperJson)?.papers); } catch { return paperCitations(message.paperRefs); }
  }, [paperJson, message.paperRefs]);
  const { isPlaying, isGenerating, isCopied, handlePlayVoice, handleCopy, contextMenu, closeContextMenu, userInteractionProps } =
    useMessageActions(message.content, language, isUser, () => answerCopyText(message.content || '', validSources, paperCites, language));
  const MarkdownComponents = useMarkdownComponents(language, sp, paperCites);

  const i18n_menu = {
    ko: { copy: '복사', edit: '수정' },
    en: { copy: 'Copy Text', edit: 'Edit' },
    es: { copy: 'Copiar texto', edit: 'Editar' },
    fr: { copy: 'Copier le texte', edit: 'Modifier' }
  };

  const mt = i18n_menu[language] || i18n_menu.ko;

  const i18n = {
    ko: { stopped: '응답을 중지했습니다', cutOff: '중간에 멈춘 답 · “이어서”라고 보내면 계속합니다', pdf: 'PDF 문서', attachment: '첨부파일', analyzing: '분석 중...', readAloud: '소리 내어 읽기', stopReading: '읽기 중지', preparingAudio: '음성 준비 중...' },
    en: { stopped: 'Response stopped', cutOff: 'Stopped partway · Send “continue” to resume', pdf: 'PDF Document', attachment: 'Attachment', analyzing: 'Analyzing...', readAloud: 'Read aloud', stopReading: 'Stop reading', preparingAudio: 'Preparing audio...' },
    es: { stopped: 'Respuesta detenida', cutOff: 'Respuesta a medias · Envíe “continúa”', pdf: 'Documento PDF', attachment: 'Adjunto', analyzing: 'Analizando...', readAloud: 'Leer en voz alta', stopReading: 'Detener lectura', preparingAudio: 'Preparando audio...' },
    fr: { stopped: 'Réponse arrêtée', cutOff: 'Réponse interrompue · Envoyez « continue »', pdf: 'Document PDF', attachment: 'Pièce jointe', analyzing: 'Analyse...', readAloud: 'Lire à voix haute', stopReading: 'Arrêter la lecture', preparingAudio: "Préparation de l'audio..." }
  };

  const t = i18n[language] || i18n.ko;

  const renderContent = (content: string) => {
    const parts = splitMessageParts(content, isStreaming);

    return (
      <>
        {parts.map((part, idx) => {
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
          if (part.type !== 'text') {
            const biosimOrdinal = part.type === 'biosim' ? parts.slice(0, idx).filter(p => p.type === 'biosim').length : 0;
            return <CardPart key={idx} type={part.type} data={part.data} language={language} biosimOrdinal={biosimOrdinal} />;
          }
          return (
            <div key={idx} className="prose dark:prose-invert max-w-none prose-p:leading-relaxed [overflow-wrap:anywhere] [word-break:break-word] prose-table:[word-break:normal] prose-table:[overflow-wrap:normal]">
              <ReactMarkdown
                remarkPlugins={CHAT_REMARK_PLUGINS}
                rehypePlugins={[rehypeKatex]}
                components={MarkdownComponents as any}
              >
                {linkPaperMarkers(part.content || '', paperCites)}
              </ReactMarkdown>
            </div>
          );
        })}
      </>
    );
  };

  // 카드는 고정 폭 말풍선 — 말풍선이 내용에 맞춰 줄면 본문 길이(없을 때도 있음)에 따라 같은 카드도 크기가 바뀐다
  const hasFixedCard = !isUser && !!message.content && FIXED_CARD_RE.test(message.content);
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

          <MessageAttachments message={message} isUser={isUser} onZoom={setZoomSrc} />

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

          {/* 내 질문 — 배경도 연보라라 색을 한 단계 띄우고 선·그림자는 없앤다(그림자는 바깥 overflow-hidden 에 잘려 아래가 끊겨 보였다, DEV_261225 §4) */}
          {/* break-all 을 두지 않는다 — 카드(논문·약·장소)가 물려받아 영어 단어가 넘치지 않아도 중간에서 갈렸다. 넘칠 때만 끊는 overflowWrap 으로 충분(DEV_261219 §6) */}
          <div 
            {...userInteractionProps}
            className={`relative transition-all duration-300 cursor-default ${isUser
            ? 'overflow-hidden px-4 sm:px-5 py-3 rounded-[24px] bg-[#d3daff] dark:bg-[#2b3a78] text-indigo-950 dark:text-indigo-50 w-fit max-w-full ml-auto'
            : 'px-1 py-1 text-slate-800 dark:text-[#e3e3e3] w-full'
            }`} style={{ overflowWrap: 'anywhere', touchAction: isUser ? 'pan-y' : 'auto', WebkitTouchCallout: isUser ? 'none' : 'default' }}>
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
            const drugChips = message.content ? extractDrugChips(message.content) : [];
            const hasGrounding = message.groundingSources && message.groundingSources.length > 0;
            if (!hasGrounding && drugChips.length === 0 && paperCites.length === 0) return null;
            const previews = (
              <>
                <SourcePreviewSheet
                  id={popoverId}
                  source={previewSource}
                  group={previewGroup}
                  webOnly={paperCites.length > 0}
                  language={language}
                  totalCount={validSources.length}
                  onClose={handleClosePreview}
                  onRestoreFocus={restoreCitationFocus}
                  onOpenAll={hasGrounding ? handleOpenAllSources : undefined}
                />
                <SourcePreviewPopover
                  source={hoverPreview?.source ?? null}
                  group={previewGroup}
                  webOnly={paperCites.length > 0}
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
              </>
            );
            // 논문 번호만 있으면 출처 줄이 없다 — 빈 여백 없이 미리보기만
            if (!hasGrounding && drugChips.length === 0) return previews;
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
                {previews}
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
                      <SourceFavicon domain="connectdi.com" className="w-3.5 h-3.5 mr-2" textClassName="text-[8px]" />
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[150px]">connectdi.com</span>
                    </a>
                  );
                })}
              </div>
            );
          })()}

          {!isUser && message.isStopped && (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 animate-in fade-in">
              <i className="fa-solid fa-stop text-[9px]" aria-hidden="true" />
              <span>{t.stopped}</span>
            </div>
          )}

          {!isUser && message.isCutOff && (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300/90 animate-in fade-in">
              <i className="fa-solid fa-triangle-exclamation text-[10px]" />
              <span>{t.cutOff}</span>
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
                closeContextMenu();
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
                  closeContextMenu();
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
