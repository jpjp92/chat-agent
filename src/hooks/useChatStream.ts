import { useState, useEffect, useRef, useCallback } from 'react';
import { claimHomeUrl, routeFromPath } from '../../lib/chat-route';
import { notifyAuxQuota } from '../lib/aux-quota-notice';
import { createSession, fetchUrlData, streamChatResponse, summarizeConversation, updateSessionTitle, uploadToStorage, QuotaReachedError, AuthRequiredError, UserFacingChatError } from '../../services/geminiService';
import type { ChatFamily } from '../../lib/limits';
import { pickWaitingStatus, SLOW_TURN_MS, type WaitingStatus } from '../lib/loading-status';
import { ChatSession, Language, Message, MessageAttachment, Role } from '../../types';
import { ChatModelId } from '../lib/models';
import { SupabaseUser } from './useAuthSession';
import { writeSessionsCache } from './useChatSessions';
import { getMovieContextText } from '../../lib/movie-context';

// 로딩/에러 상태 문자열 — 이 훅이 유일한 소비처이므로 App.tsx prop 배관 대신 여기서 직접 보유.
// (이전: App.tsx가 statusMessages subset 객체를 만들어 prop으로 전달 → 중복 타입/배관)
const STATUS: Record<Language, {
  uploadFailed: string;
  chatFailed: string;
  uploading: string;
  retrying: string;
  fetchingUrl: string;
  identifyingPill: string;
  analyzingVideo: string;
  analyzingAudio: string;
  analyzingPaper: string;
  analyzingDoc: string;      // {type} 자리 — 형식이 하나일 때
  analyzingDocGeneric: string;
  analyzingImage: string;
  analyzingAttachment: string;
  analyzingWebpage: string;
  searchingWeb: string;      // 서버 status 'searching'
  lookingUp: string;         // 서버 status 'lookup'
  preparing: string;         // 문구 없는 턴이 SLOW_TURN_MS 넘게 첫 조각을 못 받을 때
}> = {
  // 대기 문구는 짧은 진행형 한 줄 — 소요 시간·괄호 설명·모델명 없음(src/lib/loading-status.ts 원칙)
  ko: {
    uploadFailed: '업로드 실패',
    chatFailed: '응답 생성 중 문제가 발생했습니다. 다시 시도해주세요.',
    uploading: '파일을 업로드 중입니다',
    retrying: '재시도 중입니다',
    fetchingUrl: '웹페이지를 가져오는 중입니다',
    identifyingPill: '약품을 식별 중입니다',
    analyzingVideo: '영상을 분석 중입니다',
    analyzingAudio: '오디오를 분석 중입니다',
    analyzingPaper: '논문을 분석 중입니다',
    analyzingDoc: '{type} 문서를 분석 중입니다',
    analyzingDocGeneric: '문서를 분석 중입니다',
    analyzingImage: '이미지를 분석 중입니다',
    analyzingAttachment: '첨부파일을 분석 중입니다',
    analyzingWebpage: '웹페이지를 분석 중입니다',
    searchingWeb: '웹을 검색 중입니다',
    lookingUp: '정보를 조회 중입니다',
    preparing: '답변을 준비 중입니다',
  },
  en: {
    uploadFailed: 'Upload failed',
    chatFailed: 'Failed to generate a response. Please try again.',
    uploading: 'Uploading file',
    retrying: 'Retrying',
    fetchingUrl: 'Fetching web page',
    identifyingPill: 'Identifying medication',
    analyzingVideo: 'Analyzing video',
    analyzingAudio: 'Analyzing audio',
    analyzingPaper: 'Analyzing paper',
    analyzingDoc: 'Analyzing {type} document',
    analyzingDocGeneric: 'Analyzing document',
    analyzingImage: 'Analyzing image',
    analyzingAttachment: 'Analyzing attachment',
    analyzingWebpage: 'Analyzing web page',
    searchingWeb: 'Searching the web',
    lookingUp: 'Looking up information',
    preparing: 'Preparing a response',
  },
  es: {
    uploadFailed: 'Error de subida',
    chatFailed: 'Error al generar la respuesta. Por favor, inténtelo de nuevo.',
    uploading: 'Subiendo archivo',
    retrying: 'Reintentando',
    fetchingUrl: 'Obteniendo página web',
    identifyingPill: 'Identificando medicamento',
    analyzingVideo: 'Analizando video',
    analyzingAudio: 'Analizando audio',
    analyzingPaper: 'Analizando artículo',
    analyzingDoc: 'Analizando documento {type}',
    analyzingDocGeneric: 'Analizando documento',
    analyzingImage: 'Analizando imagen',
    analyzingAttachment: 'Analizando archivo adjunto',
    analyzingWebpage: 'Analizando página web',
    searchingWeb: 'Buscando en la web',
    lookingUp: 'Consultando información',
    preparing: 'Preparando la respuesta',
  },
  fr: {
    uploadFailed: "Échec d'envoi",
    chatFailed: 'Échec de la génération de la réponse. Veuillez réessayer.',
    uploading: 'Envoi du fichier',
    retrying: 'Nouvelle tentative',
    fetchingUrl: 'Récupération de la page web',
    identifyingPill: 'Identification du médicament',
    analyzingVideo: 'Analyse de la vidéo',
    analyzingAudio: "Analyse de l'audio",
    analyzingPaper: "Analyse de l'article",
    analyzingDoc: 'Analyse du document {type}',
    analyzingDocGeneric: 'Analyse du document',
    analyzingImage: "Analyse de l'image",
    analyzingAttachment: 'Analyse de la pièce jointe',
    analyzingWebpage: 'Analyse de la page web',
    searchingWeb: 'Recherche sur le web',
    lookingUp: 'Recherche des informations',
    preparing: 'Préparation de la réponse',
  },
};

/** 대기 판정 → 화면 문구. 문서 형식이 하나면 "XLSX 문서를…", 아니면 "문서를…". */
const waitingText = (status: (typeof STATUS)[Language], w: WaitingStatus | null): string | null => {
  if (!w) return null;
  if (w.key === 'analyzingDoc') return w.docType ? status.analyzingDoc.replace('{type}', w.docType) : status.analyzingDocGeneric;
  return status[w.key];
};

interface UseChatStreamOptions {
  sessions: ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  currentUser: SupabaseUser | null;
  language: Language;
  selectedModel: ChatModelId;
  /** `unsent` — 대화를 만들지 못해 보내지 못한 질문(입력칸에 되돌린다) */
  onError: (message: string, unsent?: string) => void;
  /** 게스트 메시지 한도 초과 — 에러 토스트 대신 로그인 유도를 띄운다. */
  /** 오늘 이 계열 한도를 다 씀 — 보낸 질문은 화면에서 거두고 돌려준다(입력칸에 되살리게) */
  onQuota?: (family: ChatFamily, content: string) => void;
  /** 로그인이 필요함 — 보낸 질문을 돌려준다(로그인 뒤 되살리게) */
  onAuthRequired?: (content: string) => void;
}


// 카드가 "아직 화면에 있다"고 볼 창 — 대화 10턴(=메시지 20개).
// 더 짧으면 카드 뒤 잡담 몇 턴에 창을 벗어나 후속 판정이 꺼진다. 스크롤하면 카드는 여전히 화면에 있고
// 사용자는 "아까 그거 다시"라고 말한다 — 그 체감에 맞춘다.
const CARD_WINDOW = 20;
const hasRecentCard = (messages: { role: Role; content?: string }[], fence: string): boolean =>
  messages.slice(-CARD_WINDOW).some(m => m.role === Role.MODEL && !!m.content?.includes(fence));

type FollowupCardKind = 'pharmacy' | 'hospital' | 'vet' | 'law';
const FOLLOWUP_CARD_KINDS: FollowupCardKind[] = ['pharmacy', 'hospital', 'vet', 'law'];
const getRecentCardBlock = (messages: { role: Role; content?: string }[], kind: FollowupCardKind): string | undefined => {
  const pattern = new RegExp('```json:' + kind + '\\s*\\n[\\s\\S]*?\\n```');
  for (const message of messages.slice(-CARD_WINDOW).reverse()) {
    if (message.role !== Role.MODEL) continue;
    const match = message.content?.match(pattern);
    if (match) return match[0];
  }
  return undefined;
};

const getLatestFollowupCardKind = (messages: { role: Role; content?: string }[]): FollowupCardKind | undefined => {
  for (const message of messages.slice(-CARD_WINDOW).reverse()) {
    if (message.role !== Role.MODEL) continue;
    const kind = FOLLOWUP_CARD_KINDS.find(candidate => message.content?.includes(`\`\`\`json:${candidate}`));
    if (kind) return kind;
  }
  return undefined;
};

export const useChatStream = ({
  sessions,
  setSessions,
  currentSessionId,
  setCurrentSessionId,
  currentUser,
  language,
  selectedModel,
  onError,
  onQuota,
  onAuthRequired,
}: UseChatStreamOptions) => {
  const [isTyping, setIsTyping] = useState(false);
  /** 새 대화의 첫 질문 — 대화가 만들어지기 전까지 화면에만 둔다(같은 id 로 대화에 들어가 이어진다) */
  const [pendingMessage, setPendingMessage] = useState<Message | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [editingMessageContent, setEditingMessageContent] = useState<string | undefined>(undefined);
  // 지금 보내는 턴의 응답 중지(■) — 보낼 때마다 새로, 끝나면 비운다
  const stopRef = useRef<AbortController | null>(null);
  const stopStreaming = useCallback(() => { stopRef.current?.abort(); }, []);

  const prevSessionIdRef = useRef(currentSessionId);
  useEffect(() => {
    const prev = prevSessionIdRef.current;
    prevSessionIdRef.current = currentSessionId;
    // null → sessionId 전환은 새 세션 생성(handleSendMessage 내부) — 리셋 생략
    // sessionId → anything 전환은 사용자 세션 전환 — isTyping/loadingStatus 리셋
    if (prev === null && currentSessionId !== null) return;
    setIsTyping(false);
    setLoadingStatus(null);
  }, [currentSessionId]);

  const handleEditMessage = (content: string) => {
    setEditingMessageContent(content);
  };

  const handleSendMessage = async (content: string, _oldAttachment?: MessageAttachment, attachments: MessageAttachment[] = []) => {
    if (!content.trim() && attachments.length === 0) return;

    const status = STATUS[language] || STATUS.ko;
    const stop = new AbortController();
    stopRef.current = stop;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: Role.USER,
      content,
      timestamp: Date.now(),
      attachments,
      attachment: attachments.length > 0 ? attachments[0] : undefined,
    };

    const docs = attachments.filter(attachment => attachment.extractedText || attachment.mimeType === 'application/pdf');
    const lastDoc = docs.length > 0 ? docs[docs.length - 1] : undefined;

    let activeSessionId = currentSessionId;
    let latestHistory: Message[] = [];

    if (!activeSessionId) {
      // 세션 소유자는 서버가 Bearer 토큰으로 정한다. 로그인 전이면 로그인 창으로(App 이 먼저 막지만 한 번 더)
      if (!currentUser?.id) { onAuthRequired?.(content); return; }
      setIsTyping(true);
      // 대화 행을 만드는 왕복(보통 0.3초, 함수가 깨어날 땐 1초 넘게)을 기다리지 않고 질문과 오브를 바로 그린다
      setPendingMessage(userMessage);
      try {
        const { session, error } = await createSession();
        if (error || !session) {
          setPendingMessage(null);
          setIsTyping(false);
          onError(error || 'Failed to create session', content);
          return;
        }

        latestHistory = [userMessage];
        const newSession: ChatSession = {
          id: session.id,
          title: session.title,
          messages: latestHistory,
          createdAt: new Date(session.created_at).getTime(),
          lastActiveDoc: lastDoc ?? undefined,
        };
        setPendingMessage(null);
        setSessions(prev => {
          const updated = [newSession, ...prev];
          writeSessionsCache(updated, currentUser?.id ?? null);
          return updated;
        });
        // 대화를 만드는 동안 다른 대화로 옮겼으면 화면을 끌고 오지 않는다 — 답은 새 대화에 그대로 저장된다
        if (routeFromPath(window.location.pathname).kind === 'home') {
          setCurrentSessionId(session.id);
          claimHomeUrl(session.id);
        }
        activeSessionId = session.id;
      } catch (error: any) {
        setPendingMessage(null);
        setIsTyping(false);
        onError(error.message, content);
        return;
      }
    } else {
      // 보낸 세션을 맨 위로 — 사이드바는 마지막 대화 순이다(DB 는 session-activity.sql 트리거가 같은 순서를 만든다).
      setSessions(prev => {
        const current = prev.find(session => session.id === activeSessionId);
        if (!current) return prev;
        latestHistory = [...current.messages, userMessage];
        const moved = {
          ...current,
          messages: latestHistory,
          lastActiveDoc: lastDoc ? lastDoc : current.lastActiveDoc,
        };
        return [moved, ...prev.filter(session => session.id !== activeSessionId)];
      });
    }

    setIsTyping(true);

    const finalAttachments: MessageAttachment[] = [];

    if (attachments.length > 0) {
      try {
        for (const attachment of attachments) {
          const isImage = attachment.mimeType.startsWith('image/');
          const isVideo = attachment.mimeType.startsWith('video/');
          const isBase64 = !attachment.data.startsWith('http');
          const base64Data = attachment.data.includes(',') ? attachment.data.split(',')[1] : attachment.data;
          const estimatedSize = isBase64 ? (base64Data.length * 0.75) : 0;

          // 이미지: 크기 무관하게 항상 Supabase 업로드 (히스토리 미리보기 복원을 위해)
          // 비디오: 항상 업로드 (크기 이슈)
          // 문서: 1MB 미만 base64 inline 허용 (Vercel payload 4.5MB 제한 우회)
          if (!isImage && !isVideo && estimatedSize < (1 * 1024 * 1024) && isBase64) {
            finalAttachments.push(attachment);
            continue;
          }

          // 이미지는 업로드가 짧아 "업로드 중" 이 잠깐 비쳤다 "분석 중" 으로 바뀌어 깜빡인다 — 처음부터 분석 문구로.
          setLoadingStatus(isImage ? status.analyzingImage : status.uploading);

          const bucket = isVideo ? 'chat-videos' : isImage ? 'chat-imgs' : 'chat-docs';
          const uploadResult = await uploadToStorage({
            fileName: attachment.fileName || (attachment.mimeType.includes('pdf') ? 'document.pdf' : isVideo ? 'video.mp4' : 'image.png'),
            data: attachment.data,
            mimeType: attachment.mimeType,
          }, bucket);

          finalAttachments.push(isImage
            ? { ...attachment, storageUrl: uploadResult.url }
            : { ...attachment, data: uploadResult.url }
          );
        }
      } catch (error: any) {
        // 원본은 uploadToStorage 가 서버 로그로 보냈다(client-error.ts). 사용자에겐 안내 문구만.
        onError(status.uploadFailed);
        setLoadingStatus(null);
        setIsTyping(false);
        return;
      } finally {
        setLoadingStatus(null);
      }
    }

    latestHistory = latestHistory.map((message, index) => {
      if (index === latestHistory.length - 1) {
        return {
          ...message,
          attachments: finalAttachments,
          attachment: finalAttachments.length > 0 ? finalAttachments[0] : undefined,
        };
      }
      return message;
    });

    // 업로드 URL 치환을 세션 상태에도 반영한다. 안 하면 세션엔 원본 base64 가 남아 다음 턴 히스토리로
    // 재전송된다(큰 PDF 는 base64 × (attachment + attachments) 로 본문 한도를 넘김) → DEV_261013
    if (attachments.length > 0) {
      setSessions(prev => prev.map(session => session.id !== activeSessionId ? session : {
        ...session,
        messages: session.messages.map(msg => msg.id === userMessage.id
          ? { ...msg, attachments: finalAttachments, attachment: finalAttachments[0] }
          : msg),
      }));
    }

    let modelResponse = '';
    let pendingSources: any[] = [];
    let paperRefs: Message['paperRefs'];
    const modelMessageId = (Date.now() + 1).toString();

    // 대기 문구는 URL 처리 뒤에 한 번 정한다(pickWaitingStatus). 여기서 미리 정하면 URL 분기가 덮어쓴다.
    const urlKind = { youtube: false, arxiv: false, urlFetched: false };

    const activeSession = sessions.find(session => session.id === activeSessionId);
    let webContext = '';

    if (finalAttachments.length > 0) {
      finalAttachments.forEach(attachment => {
        if (attachment.extractedText) {
          webContext += `\n[EXTRACTED_CONTENT: ${attachment.fileName}]\n${attachment.extractedText}\n`;
        }
      });
    }

    // PDF 는 extractedText 가 없고 pdfText(텍스트층)만 있다 — 후속 턴 근거로 같은 경로에 태운다(lib/pdf-text.ts).
    const lastDocText = activeSession?.lastActiveDoc?.extractedText || activeSession?.lastActiveDoc?.pdfText;
    if (webContext === '' && activeSession?.lastActiveDoc && lastDocText) {
      const isVideoContext = activeSession.lastActiveDoc.mimeType?.startsWith('video/');
      const tag = isVideoContext ? 'VIDEO_ANALYSIS_SUMMARY' : 'PREVIOUSLY_UPLOADED_DOCUMENT_CONTENT';
      const MAX_DOC_CHARS = 30_000;
      const raw = lastDocText;
      const body = raw.length > MAX_DOC_CHARS
        ? raw.slice(0, MAX_DOC_CHARS) + '\n[CONTENT_TRUNCATED: 문서가 길어 일부만 전달됩니다]'
        : raw;
      webContext = `[${tag}: ${activeSession.lastActiveDoc.fileName}]\n${body}`;
    }

    // 코드 블럭(``` ... ```, ~~~ ... ~~~, 인덴트 블럭) 제거 후 URL 추출 — 코드 안의 URL은 fetch 대상 아님
    const contentWithoutCode = content
      .replace(/```[\s\S]*?```/g, '')
      .replace(/~~~[\s\S]*?~~~/g, '')
      .replace(/^( {4}|\t).*/gm, '');
    const urlRegex = /(https?:\/\/[^\s\)]+)/g;
    const urls = contentWithoutCode.match(urlRegex);
    const manualGroundingSources = (urls || [])
      .map(url => url.replace(/[.\)\]\!,?]+$/, ''))
      .filter(cleanUrl => { try { new URL(cleanUrl); return true; } catch { return false; } })
      .map(cleanUrl => {
      const isYt = cleanUrl.includes('youtube.com') || cleanUrl.includes('youtu.be');
      // YouTube URL 을 표준형으로 — 백엔드 출처는 youtube.com/watch?v=ID 를 쓰므로
      // 원래 형식(youtu.be, shorts 등)과 무관하게 uri 키 Map 중복 제거가 맞게 동작한다
      let normalizedUrl = cleanUrl;
      if (isYt) {
        const ytIdMatch = cleanUrl.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
        if (ytIdMatch) normalizedUrl = `https://www.youtube.com/watch?v=${ytIdMatch[1]}`;
      }
      return {
        title: isYt ? 'YouTube Video' : 'Web Link',
        uri: normalizedUrl,
      };
    });

    let youtubeContextUrl = '';
    // 링크로 받은 PDF — 아래에서 세션 메시지·lastActiveDoc 에 기록해 후속 턴 근거로 쓴다(DEV_261014).
    let urlPdf: MessageAttachment | undefined;
    const pdfFileName = (u: string) => {
      try {
        const base = decodeURIComponent(new URL(u).pathname.split('/').pop() || '') || 'document';
        return /\.pdf$/i.test(base) ? base : base.replace(/\.[a-z0-9]+$/i, '') + '.pdf';
      } catch { return 'document.pdf'; }
    };

    if (urls && urls.length > 0) {
      const rawUrl = urls[0].replace(/[.\)\]\!,?]+$/, '');
      let url = rawUrl;
      let isArxiv = false;
      let isPdf = false;
      let isYoutube = false;
      let isValidUrl = false;

      try {
        const parsedUrl = new URL(rawUrl);
        isValidUrl = true;
        const paramsToStrip = ['fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
        let hasStripped = false;

        paramsToStrip.forEach(param => {
          if (parsedUrl.searchParams.has(param)) {
            parsedUrl.searchParams.delete(param);
            hasStripped = true;
          }
        });

        if (hasStripped) {
          url = parsedUrl.toString();
        }

        isArxiv = parsedUrl.hostname.includes('arxiv.org');
        isYoutube = parsedUrl.hostname.includes('youtube.com') || parsedUrl.hostname.includes('youtu.be');
        isPdf = parsedUrl.pathname.toLowerCase().endsWith('.pdf');
      } catch {
        isArxiv = url.includes('arxiv.org');
        isYoutube = url.includes('youtube.com') || url.includes('youtu.be');
        isPdf = url.toLowerCase().endsWith('.pdf');
      }

      if (isArxiv) {
        urlKind.arxiv = true;
        finalAttachments.push({ fileName: 'arxiv.pdf', mimeType: 'application/pdf', data: url });
        webContext += '\n[ARXIV_PDF_LINK_QUEUED]';
      } else if (isYoutube) {
        // fetch-url.ts 호출 제거: Gemini가 fileData로 영상을 직접 분석하므로 중복
        // 제목/채널/description 텍스트 사전 수집 불필요 → 8~10초 절감
        urlKind.youtube = true;
        youtubeContextUrl = url;
      } else if (isPdf) {
        // 첫 턴은 모델이 URL 을 직접 읽는다. 텍스트층은 후속 턴 근거용으로 서버에서 받아 둔다(실패해도 진행).
        setLoadingStatus(status.fetchingUrl);
        const pdfText = await fetchUrlData(url).then(d => { if (d.quota) notifyAuxQuota('fetch_url', language); return d.pdfText; }).catch(() => undefined);
        setLoadingStatus(null);
        urlPdf = { fileName: pdfFileName(url), mimeType: 'application/pdf', data: url, pdfText };
        finalAttachments.push(urlPdf);
        webContext += '\n[URL_PDF_LINK_QUEUED]';
      } else if (!isValidUrl) {
        // URL 파싱 실패 — fetch 시도하지 않음
      } else {
        try {
          setLoadingStatus(status.fetchingUrl);
          const urlData = await fetchUrlData(url);
          const { content } = urlData;
          if (urlData.quota) notifyAuxQuota('fetch_url', language);

          if (urlData.isPdf) {
            // 확장자 없는 다운로드형 PDF — 서버가 응답으로 판별했다(fetch-url isPdfResponse). .pdf 링크와 같은 경로.
            urlPdf = { fileName: pdfFileName(url), mimeType: 'application/pdf', data: url, pdfText: urlData.pdfText };
            finalAttachments.push(urlPdf);
            webContext += '\n[URL_PDF_LINK_QUEUED]';
          } else if (content && !content.startsWith('[FETCH_ERROR')) {
            urlKind.urlFetched = true;
            webContext += `\n\n[URL_CONTENT: ${url}]\n${content}`;
          } else {
            const isSecurityBlock = content?.includes('보안 인증이 필요한');
            console.warn('[useChatStream] URL fetch failed —', isSecurityBlock ? 'security block' : 'empty/error');
            if (isSecurityBlock) {
              webContext += `\n\n[URL_SECURITY_BLOCKED: ${url}]\n이 URL은 보안 인증(CAPTCHA/Cloudflare 차단), 접속 제한 또는 사이트 정책으로 인해 서버에서 직접 접근할 수 없습니다. 사용자에게 이 사실을 간단히 알리세요. 다른 검색 결과로 대체하지 마세요.`;
            } else {
              webContext += `\n\n[URL_FETCH_FAILED: ${url}]\nExact URL content could not be retrieved. Do not summarize other search results or similarly titled pages as a substitute for this URL.`;
            }
          }
          setLoadingStatus(null);
        } catch (urlError: any) {
          console.error('[useChatStream] URL fetch error:', urlError);
          setLoadingStatus(null);
          webContext += `\n\n[URL_FETCH_FAILED: ${url}]\nExact URL content could not be retrieved. Do not summarize other search results or similarly titled pages as a substitute for this URL.`;
        }
      }

      // URL fetch 실패 시 정확한 URL 요약을 포기하고 안내 메시지를 반환한다.
      // 검색 fallback은 비슷한 다른 문서를 요약할 수 있어 명시 URL 요약에서는 사용하지 않는다.
    }

    // 링크 PDF 는 위 업로드 반영(setSessions)보다 늦게 붙으므로 여기서 세션 메시지에 기록한다 — 안 남기면
    // 다음 턴 history 에 PDF 도 텍스트 근거도 없어 후속 질문을 웹 검색으로 답한다 → DEV_261014
    if (urlPdf) {
      const pdf = urlPdf;
      setSessions(prev => prev.map(session => session.id !== activeSessionId ? session : {
        ...session,
        messages: session.messages.map(msg => msg.id === userMessage.id
          ? { ...msg, attachments: [...(msg.attachments ?? []), pdf], attachment: msg.attachment ?? pdf }
          : msg),
        lastActiveDoc: pdf.pdfText ? pdf : session.lastActiveDoc,
      }));
    }

    // 모델을 기다리는 동안의 문구 — 첫 응답 조각에서 내린다(아래 onChunk).
    const initialWaiting = waitingText(status, pickWaitingStatus({
      text: content,
      attachments: finalAttachments,
      ...urlKind,
    }));
    setLoadingStatus(initialWaiting);

    // 문구 없는 턴(일반 질문)은 오브만 둔다. 다만 SLOW_TURN_MS 안에 첫 조각도 서버 단계 알림도 없으면
    // "답변을 준비 중입니다" 를 띄운다 — 빠른 답에서 문구가 깜빡이지 않게, 느린 답에서 멈춘 것처럼 보이지 않게.
    let slowTimer: ReturnType<typeof setTimeout> | undefined = initialWaiting ? undefined
      : setTimeout(() => { if (!modelResponse) setLoadingStatus(status.preparing); }, SLOW_TURN_MS);
    const cancelSlowTimer = () => { if (slowTimer) { clearTimeout(slowTimer); slowTimer = undefined; } };

    const attemptStream = async (attempt: number) => {
      // 재시도 시 이전 부분 응답 초기화
      if (attempt > 0) {
        modelResponse = '';
        setSessions(prev => prev.map(session => {
          if (session.id !== activeSessionId) return session;
          return {
            ...session,
            messages: session.messages.map(msg =>
              msg.id === modelMessageId ? { ...msg, content: '' } : msg
            ),
          };
        }));
        cancelSlowTimer();
        setLoadingStatus(status.retrying);
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      await streamChatResponse(
        content,
        activeSession?.messages || [],
        (chunk, isReset) => {
          if (isReset) modelResponse = '';
          // 첫 조각이 오면 대기 표시(Thinking Orb + 상태 문구)를 내린다 — 남겨 두면 답변 아래에서 대기 표시가 계속 돈다.
          if (!modelResponse && chunk) { cancelSlowTimer(); setLoadingStatus(null); }
          modelResponse += chunk;

          setSessions(prev => prev.map(session => {
            if (session.id === activeSessionId) {
              const existingMsgIndex = session.messages.findIndex(message => message.id === modelMessageId);
              if (existingMsgIndex > -1) {
                const updatedMessages = [...session.messages];
                updatedMessages[existingMsgIndex] = { ...updatedMessages[existingMsgIndex], content: modelResponse };
                return { ...session, messages: updatedMessages };
              }

              const newModelMessage: Message = {
                id: modelMessageId,
                role: Role.MODEL,
                content: modelResponse,
                timestamp: Date.now(),
                groundingSources: manualGroundingSources.length > 0 ? manualGroundingSources : undefined,
                paperRefs,
              };
              return { ...session, messages: [...session.messages, newModelMessage] };
            }
            return session;
          }));
        },
        language,
        undefined,
        webContext,
        'text',
        (sources) => {
          // 출처는 스트리밍이 끝난 뒤 적용 — 칩이 중간에 나타나지 않게
          pendingSources = sources || [];
        },
        activeSessionId ?? undefined,
        finalAttachments,
        selectedModel,
        () => {
          // cutOff: 서버가 mid-stream 에러로 부분 응답만 반환한 경우
          setSessions(prev => prev.map(session => {
            if (session.id === activeSessionId) {
              return {
                ...session,
                messages: session.messages.map(msg =>
                  msg.id === modelMessageId ? { ...msg, isCutOff: true } : msg
                ),
              };
            }
            return session;
          }));
        },
        // 현재 대화에 영화 카드가 실제로 있을 때만 movieContext 전송(타 대화 stale 데이터 누출 방지)
        ((activeSession?.messages || []).some(m => m.role === Role.MODEL && m.content?.includes('```json:movie'))
          ? getMovieContextText() || undefined
          : undefined),
        // 화면에 떠 있는 카드 판정 — 서버는 최근 10개 메시지만 받아 카드가 창 밖으로 밀리면
        // 후속 판정이 통째로 꺼진다. 전체 히스토리를 가진 여기서 최근 CARD_WINDOW 메시지로 판정한다.
        (() => {
          const messages = activeSession?.messages || [];
          const contexts = Object.fromEntries(FOLLOWUP_CARD_KINDS
            .map(kind => [kind, getRecentCardBlock(messages, kind)])
            .filter(([, value]) => Boolean(value)));
          return {
            weather: hasRecentCard(messages, '```json:weather'),
            // 논문 카드도 넣는다. 서버 창(10개)을 벗어나도 후속 질문("두번째 논문 설명해줘")이
            //   재조회로 떨어지지 않게 — 밀려난 건 서버의 창이지 사용자의 화면이 아니다.
            paper: hasRecentCard(messages, '```json:paper'),
            pharmacy: Boolean(contexts.pharmacy), hospital: Boolean(contexts.hospital),
            vet: Boolean(contexts.vet), law: Boolean(contexts.law),
            latest: getLatestFollowupCardKind(messages),
          };
        })(),
        (() => {
          const messages = activeSession?.messages || [];
          return Object.fromEntries(FOLLOWUP_CARD_KINDS
            .map(kind => [kind, getRecentCardBlock(messages, kind)])
            .filter(([, value]) => Boolean(value)));
        })(),
        // 서버 진행 상태 — 본문이 아직 없을 때만 문구로(첫 조각에서 내려가는 기존 규칙과 같다)
        (serverStatus) => {
          if (modelResponse) return;
          cancelSlowTimer();
          if (serverStatus === 'searching') setLoadingStatus(status.searchingWeb);
          else if (serverStatus === 'lookup') setLoadingStatus(status.lookingUp);
        },
        (refs) => { paperRefs = refs; },
        stop.signal,
        (meta) => {
          // 첫 턴은 제목 짓기를 기다리느라 출처가 아직 말풍선에 안 붙었을 수 있다 — 대기 중인 것과 붙은 것을 같이 고친다
          const withMeta = (sources: NonNullable<Message['groundingSources']>) => sources.map(source => ({ ...source, ...meta[source.uri] }));
          pendingSources = withMeta(pendingSources);
          setSessions(prev => prev.map(session => session.id !== activeSessionId ? session : {
            ...session,
            messages: session.messages.map(message => message.id === modelMessageId && message.groundingSources
              ? { ...message, groundingSources: withMeta(message.groundingSources) } : message),
          }));
        },
      );

      const videoAttachment = finalAttachments.find(attachment => attachment.mimeType?.startsWith('video/'));
      if (videoAttachment && modelResponse) {
        setSessions(prev => prev.map(session => {
          if (session.id === activeSessionId) {
            return {
              ...session,
              lastActiveDoc: {
                ...videoAttachment,
                extractedText: modelResponse,
              },
            };
          }
          return session;
        }));
      }

      if (youtubeContextUrl && modelResponse) {
        setSessions(prev => prev.map(session => {
          if (session.id === activeSessionId) {
            return {
              ...session,
              lastActiveDoc: {
                fileName: youtubeContextUrl,
                mimeType: 'video/youtube',
                data: youtubeContextUrl,
                extractedText: modelResponse,
              },
            };
          }
          return session;
        }));
      }

      if (latestHistory.length <= 2) {
        const newTitle = await summarizeConversation([
          ...latestHistory,
          { id: modelMessageId, role: Role.MODEL, content: modelResponse, timestamp: Date.now() },
        ], language);
        setSessions(prev => {
          const updated = prev.map(session => (session.id === activeSessionId ? { ...session, title: newTitle } : session));
          writeSessionsCache(updated, currentUser?.id ?? null);
          return updated;
        });
        try {
          await updateSessionTitle(activeSessionId!, newTitle);
        } catch (error) {
          console.error('Failed to update session title in DB', error);
        }
      }
    };

    // 중지된 답 표시 — 아무것도 못 받았으면 빈 말풍선에 "중지했습니다" 한 줄만
    const markStopped = () => setSessions(prev => prev.map(session => {
      if (session.id !== activeSessionId) return session;
      const exists = session.messages.some(message => message.id === modelMessageId);
      return {
        ...session,
        messages: exists
          ? session.messages.map(message => message.id === modelMessageId ? { ...message, isStopped: true } : message)
          : [...session.messages, { id: modelMessageId, role: Role.MODEL, content: '', timestamp: Date.now(), isStopped: true }],
      };
    }));

    try {
      try {
        await attemptStream(0);
      } catch (firstError: any) {
        if (stop.signal.aborted) throw firstError;
        // cold start / 일시 무응답 / 모바일 네트워크 에러 시 1회 자동 재시도
        const isRetryable = firstError.message?.includes('응답을 받지 못했습니다') ||
                            firstError.message?.includes('LLM returned empty response') ||
                            firstError.message?.includes('Failed to fetch') ||
                            firstError.name === 'TypeError';  // 네트워크 오류
        if (isRetryable) {
          console.warn('[useChatStream] Retrying after empty response...');
          await attemptStream(1);
        } else {
          throw firstError;
        }
      }
      if (stop.signal.aborted) markStopped();
    } catch (error: any) {
      // 중지 뒤의 오류(업로드·제목 등)는 알리지 않는다 — 사용자가 멈춘 것이다
      if (stop.signal.aborted) markStopped();
      // 하루 한도·로그인 필요는 실패가 아니라 안내 지점 — 보낸 질문을 화면에서 거두고(답이 없으니) 입력칸으로 돌려준다
      else if (error instanceof QuotaReachedError || error instanceof AuthRequiredError) {
        setSessions(prev => prev.map(session => session.id !== activeSessionId ? session : {
          ...session, messages: session.messages.filter(message => message.id !== userMessage.id && message.id !== modelMessageId),
        }));
        if (error instanceof QuotaReachedError) onQuota?.(error.family, content);
        else onAuthRequired?.(content);
      }
      else if (error instanceof UserFacingChatError) onError(error.message);
      else {
        console.error('[useChatStream] Internal chat error hidden from UI:', error);
        onError(status.chatFailed);
      }
    } finally {
      // 스트리밍이 끝난 뒤 대기 중인 출처 적용 — 칩은 응답이 끝난 뒤에만
      if (pendingSources.length > 0) {
        setSessions(prev => prev.map(session => {
          if (session.id !== activeSessionId) return session;
          return {
            ...session,
            messages: session.messages.map(message => {
              if (message.id !== modelMessageId) return message;
              const allSources = [...manualGroundingSources, ...pendingSources];
              const uniqueSources = Array.from(new Map(allSources.map(item => [item.uri, item])).values());
              return { ...message, groundingSources: uniqueSources.length > 0 ? uniqueSources : undefined };
            }),
          };
        }));
      }
      cancelSlowTimer();
      if (stopRef.current === stop) stopRef.current = null;
      setIsTyping(false);
      setLoadingStatus(null);
      setEditingMessageContent(undefined);
    }
  };

  return {
    isTyping,
    pendingMessage,
    loadingStatus,
    editingMessageContent,
    handleEditMessage,
    handleSendMessage,
    stopStreaming,
  };
};
