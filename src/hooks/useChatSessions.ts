import { useEffect, useRef, useState } from 'react';
import { deleteSession, fetchSessionMessages, fetchSessions, updateSessionTitle } from '../../services/geminiService';
import { ChatSession, Message, Role } from '../../types';
import { chatPath as chatPathOf, routeFromPath, setChatUrl } from '../../lib/chat-route';

interface UseChatSessionsOptions {
  userId: string | null;
  /** 인증 확인이 끝났는가 — 끝났는데 userId 가 null 이면 로그아웃 상태(회원 전용 뒤로 null 은 잠깐이 아니다) */
  authReady: boolean;
  language?: string;
  onError?: (message: string) => void;
}

const SESSION_ERRORS: Record<string, Record<string, string>> = {
  createSession: {
    ko: '세션 생성에 실패했습니다. 다시 시도해주세요.',
    en: 'Failed to create session. Please try again.',
    es: 'Error al crear la sesión. Por favor, inténtelo de nuevo.',
    fr: 'Échec de la création de la session. Veuillez réessayer.',
  },
  loadSessions: {
    ko: '세션 목록을 불러오지 못했습니다.',
    en: 'Failed to load sessions.',
    es: 'Error al cargar las sesiones.',
    fr: 'Échec du chargement des sessions.',
  },
  loadMessages: {
    ko: '메시지를 불러오지 못했습니다.',
    en: 'Failed to load session messages.',
    es: 'Error al cargar los mensajes.',
    fr: 'Échec du chargement des messages.',
  },
  deleteSession: {
    ko: '세션 삭제에 실패했습니다.',
    en: 'Failed to delete session.',
    es: 'Error al eliminar la sesión.',
    fr: 'Échec de la suppression de la session.',
  },
  notFound: {
    ko: '대화를 찾을 수 없습니다.',
    en: 'Conversation not found.',
    es: 'No se encontró la conversación.',
    fr: 'Conversation introuvable.',
  },
  renameSession: {
    ko: '세션 이름 변경에 실패했습니다.',
    en: 'Failed to rename session.',
    es: 'Error al renombrar la sesión.',
    fr: 'Échec du renommage de la session.',
  },
};

const EXT_MIME: Record<string, string> = {
  pdf:  'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  hwpx: 'application/x-hwpx',
  csv:  'text/csv',
  mp4:  'video/mp4',
  webm: 'video/webm',
  mov:  'video/quicktime',
};

const inferAttachment = (attachmentUrl: string): { fileName: string; mimeType: string; data: string } => {
  // attachment_url 은 HTTP URL(업로드됨) 또는 mimeType 문자열(base64 를 인라인으로 둔 경우)
  if (!attachmentUrl.startsWith('http')) {
    // mimeType 문자열로 저장됨 — 데이터는 복구할 수 없다
    const mime = attachmentUrl;
    const fileName = mime.includes('pdf') ? 'document.pdf'
      : mime.includes('word') ? 'document.docx'
      : mime.includes('sheet') ? 'document.xlsx'
      : mime.includes('presentationml') ? 'document.pptx'
      : mime.includes('hwpx') || mime.includes('x-hwp') ? 'document.hwpx'
      : mime.includes('csv') ? 'document.csv'
      : mime.startsWith('video/') ? 'video.mp4'
      : mime.startsWith('image/') ? 'image_attached'
      : 'document';
    return { fileName, mimeType: mime, data: '' };
  }
  // HTTP URL — 파일 확장자로 mimeType 추론, 다음은 버킷 경로
  const ext = attachmentUrl.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  if (ext && EXT_MIME[ext]) {
    const mimeType = EXT_MIME[ext];
    const fileName = ext === 'pdf' ? 'document.pdf'
      : mimeType.startsWith('video/') ? `video.${ext}`
      : mimeType.startsWith('image/') ? 'image_attached'
      : `document.${ext}`;
    return { fileName, mimeType, data: attachmentUrl };
  }
  // 폴백: 버킷 경로로 추정
  const mimeType = attachmentUrl.includes('/chat-videos/') ? 'video/mp4'
    : attachmentUrl.includes('/chat-docs/') ? 'application/pdf'
    : 'image/jpeg';
  const fileName = mimeType === 'application/pdf' ? 'document.pdf'
    : mimeType.startsWith('video/') ? 'video.mp4'
    : 'image_attached';
  return { fileName, mimeType, data: attachmentUrl };
};

const mapDbMessage = (message: any): Message => ({
  id: message.id,
  role: message.role === 'user' ? Role.USER : Role.MODEL,
  content: message.content,
  timestamp: new Date(message.created_at).getTime(),
  groundingSources: Array.isArray(message.grounding_sources) ? message.grounding_sources : undefined,
  attachment: message.attachment_url ? inferAttachment(message.attachment_url) : undefined,
  isCutOff: message.end_state ? true : undefined,
});

const SESSIONS_CACHE_KEY = 'chat_sessions_cache_v1';
const SESSION_PAGE_SIZE = 30;
const DEFAULT_SESSION_TITLE = 'New Chat';

/**
 * 캐시에는 **소유자를 새긴다.**
 *
 * 캐시가 유저를 구분하지 않으면 로그아웃 후 새 게스트가 이전 유저의 대화 제목을 본다 —
 * RLS 는 DB 를 지키지만 localStorage 는 못 지킨다.
 *
 * **소유자가 확인되기 전에는 그리지 않는다**(12-23 — 로그아웃 상태에서 이전 사용자의 제목이 보였다).
 * 인증이 끝나 로그인 사용자 = 캐시 소유자일 때만 캐시로 먼저 그리고, 로그아웃·다른 사용자면 버린다.
 */
interface SessionsCache {
  ownerId: string;
  sessions: ChatSession[];
}

const readSessionsCacheRaw = (): SessionsCache | null => {
  try {
    const raw = localStorage.getItem(SESSIONS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // 소유자가 없는 구버전 캐시는 신뢰할 수 없다 → 버린다.
    if (!parsed?.ownerId || !Array.isArray(parsed.sessions)) return null;
    return {
      ownerId: parsed.ownerId,
      sessions: parsed.sessions.filter(
        (session: ChatSession) => !(session.title === DEFAULT_SESSION_TITLE && session.messages.length === 0)
      ),
    };
  } catch { return null; }
};

export const clearSessionsCache = () => {
  try { localStorage.removeItem(SESSIONS_CACHE_KEY); } catch {}
};

export const writeSessionsCache = (sessions: ChatSession[], ownerId: string | null) => {
  // 소유자를 모르면 쓰지 않는다. 주인 없는 캐시가 다음 유저에게 새는 걸 막는다.
  if (!ownerId) return;
  try {
    // 메시지는 캐시하지 않는다 — DB(chat_messages)가 메시지의 단일 출처.
    // 과거엔 부분 스냅샷(1턴)만 캐시에 남아 멀티턴 재로드 시 나머지 턴이 가려졌다.
    // 세션 목록 메타(title 등)만 캐시해 즉시 렌더하고, 메시지는 selectSession에서 DB lazy-load.
    const metaOnly = sessions.slice(0, 30).map(session => ({ ...session, messages: [] }));
    localStorage.setItem(SESSIONS_CACHE_KEY, JSON.stringify({ ownerId, sessions: metaOnly }));
  } catch {}
};

const mergeSessionsPreservingLocalMessages = (localSessions: ChatSession[], dbSessions: ChatSession[]) => {
  const localById = new Map(localSessions.map(session => [session.id, session]));
  const dbIds = new Set(dbSessions.map(session => session.id));

  const mergedDbSessions = dbSessions.map(dbSession => {
    const localSession = localById.get(dbSession.id);
    if (!localSession) return dbSession;

    return {
      ...dbSession,
      title: localSession.title !== DEFAULT_SESSION_TITLE ? localSession.title : dbSession.title,
      messages: localSession.messages.length > 0 ? localSession.messages : dbSession.messages,
      lastActiveDoc: localSession.lastActiveDoc ?? dbSession.lastActiveDoc,
    };
  });

  // DB 첫 페이지에 없는 로컬 세션은 이 탭에서 방금 대화한 것(메시지 있음)만 남긴다.
  // 캐시에서 온 세션(메시지 없음)은 DB 순위가 30위 밖으로 밀렸거나 지워진 것이라 맨 위에 두면
  // 날짜순이 섞인다 — 다른 기기·탭에서 새 대화가 쌓인 뒤 다시 열면 오래된 대화가 위로 올라왔다(11-29).
  // 30위 밖 세션은 "더 보기"(loadMoreSessions)가 제자리에서 다시 가져온다.
  const localOnlySessions = localSessions.filter(session => !dbIds.has(session.id) && session.messages.length > 0);
  return [...localOnlySessions, ...mergedDbSessions];
};

export const useChatSessions = ({ userId, authReady, language, onError }: UseChatSessionsOptions) => {
  // localStorage 캐시는 소유자가 확인된 뒤에만 그린다(아래 effect) — 처음엔 빈 목록. API 갱신은 그 뒤 백그라운드
  const cachedRef = useRef(readSessionsCacheRaw());
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  // 지금 목록의 주인 — 늦게 온 이전 사용자의 목록 응답을 버리는 데 쓴다
  const ownerRef = useRef<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [sessionOffset, setSessionOffset] = useState(0);
  // 처음 들어온 주소의 대화 — 인증·첫 목록 로드가 끝난 뒤 한 번 연다(아래 딥링크 effect).
  // 주소를 currentSessionId 에 맞춰 따라가게 하면 인증 초기화 중 잠깐 null 인 순간 딥링크가 지워진다(PLAN_APP_ROUTING_260802)
  // → 주소는 사용자 행동에서만 바꾸고, 여기선 처음 주소를 붙잡아 둔다.
  const [initialRoute] = useState(() => routeFromPath(window.location.pathname));
  // 메시지 로딩 표시는 마지막 요청 것만 끈다 — 앞 요청의 finally 가 뒤 요청 로딩을 끄지 않게
  const loadSeqRef = useRef(0);
  /** 응답이 온 뒤에도 사용자가 아직 그 대화 주소에 있는가 — 늦게 온 응답이 옮겨 간 화면·주소를 되돌리지 않게 */
  const stillAt = (id: string) => {
    const route = routeFromPath(window.location.pathname);
    return route.kind === 'chat' && route.id === id;
  };
  const deepLinkRef = useRef<string | null>(initialRoute.kind === 'chat' ? initialRoute.id : null);

  const lang = (['ko', 'en', 'es', 'fr'].includes(language ?? '')) ? language! : 'ko';

  const reportError = (key: keyof typeof SESSION_ERRORS) => {
    onError?.(SESSION_ERRORS[key][lang]);
  };

  // 유저가 바뀌면 남의 캐시를 즉시 버린다. signOut 이 미리 지우지만, signInWithGoogle
  // (다른 uuid 로 로그인)로도 전환이 일어나므로 여기서 한 번 더 막는다.
  useEffect(() => {
    if (!authReady) return;
    if (!userId) {
      // 로그아웃·세션 만료·다른 탭 로그아웃 — 화면·메모리·저장소의 목록을 모두 비운다
      ownerRef.current = null;
      cachedRef.current = null;
      clearSessionsCache();
      setSessions([]);
      setCurrentSessionId(null);
      // 목록을 부르지 않으니 로딩을 여기서 끈다(안 끄면 로그인 전 사이드바가 스켈레톤으로 남는다)
      setIsLoadingSessions(false);
      return;
    }
    // 새로고침 없이 다른 계정으로 바뀐 경우(다른 탭 로그인) — 캐시가 이미 비어 있어도 메모리의 이전 목록은 남는다.
    // 이전 주인과 비교해 먼저 비운다(뒤의 목록 응답이 남의 목록에 합쳐지지 않게)
    const prevOwner = ownerRef.current;
    ownerRef.current = userId;
    if (prevOwner && prevOwner !== userId) {
      cachedRef.current = null;
      clearSessionsCache();
      setSessions([]);
      setCurrentSessionId(null);
      setChatUrl(null, 'replace');
      return;
    }
    const cached = cachedRef.current;
    if (cached && cached.ownerId === userId) {
      setSessions(prev => (prev.length ? prev : cached.sessions));
    } else if (cached) {
      cachedRef.current = null;
      clearSessionsCache();
      setSessions([]);
      setCurrentSessionId(null);
      // 처음 들어온 대화 주소는 새 사용자 것일 수 있다 — 딥링크 effect 가 열어 보고 판단한다
      if (!deepLinkRef.current) setChatUrl(null, 'replace');
    }
  }, [userId, authReady]);

  // `/c/` 뒤가 uuid 가 아닌 주소(잘린 링크) — 열 대화가 없으니 새 채팅 주소로 돌리고 알린다
  useEffect(() => {
    if (initialRoute.kind !== 'bad') return;
    setChatUrl(null, 'replace');
    reportError('notFound');
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showWelcome = (targetUserId?: string) => {
    const resolvedUserId = targetUserId ?? userId;
    if (!resolvedUserId) {
      return null;
    }

    // DB 세션은 만들지 않고 빈 화면(웰컴)으로만 돌린다 — 첫 메시지를 보낼 때 useChatStream 이 만든다.
    // 미리 만들면 들어오기만 하고 안 쓴 세션이 빈 "New Chat" 으로 쌓인다 → DEV_261016
    setCurrentSessionId(null);
    return true;
  };

  /** 사용자가 "새 채팅"을 눌렀을 때 — 주소도 `/` 로 쌓는다. 목록이 비어 웰컴으로 가는 경우(showWelcome)는 주소를 건드리지 않는다. */
  const createNewSession = async (targetUserId?: string) => {
    const ok = showWelcome(targetUserId);
    if (ok) setChatUrl(null, 'push');
    return ok;
  };

  const loadUserSessions = async (targetUserId?: string) => {
    const resolvedUserId = targetUserId ?? userId;
    if (!resolvedUserId) {
      return;
    }

    setIsLoadingSessions(true);
    try {
      const { sessions: dbSessions, hasMore: apiHasMore } = await fetchSessions(0, SESSION_PAGE_SIZE);
      // 기다리는 사이 로그아웃·계정 전환 — 이전 사용자의 목록을 그리지 않는다
      if (ownerRef.current !== resolvedUserId) return;

      if (dbSessions && dbSessions.length > 0) {
        const mappedSessions: ChatSession[] = dbSessions.map((session: any) => ({
          id: session.id,
          title: session.title,
          messages: [],
          createdAt: new Date(session.created_at).getTime(),
        }));
        setSessions(prev => {
          const updated = mergeSessionsPreservingLocalMessages(prev, mappedSessions);
          writeSessionsCache(updated, resolvedUserId);
          return updated;
        });
        setSessionOffset(SESSION_PAGE_SIZE);
        setHasMore(apiHasMore ?? false);
        return;
      }

      showWelcome(resolvedUserId);
    } catch (error) {
      console.error('Failed to load sessions', error);
      reportError('loadSessions');
    } finally {
      setIsLoadingSessions(false);
    }
  };

  const loadMoreSessions = async () => {
    if (!userId || isLoadingMore || !hasMore) return;

    setIsLoadingMore(true);
    try {
      const requestedBy = userId;
      const { sessions: dbSessions, hasMore: apiHasMore } = await fetchSessions(sessionOffset, SESSION_PAGE_SIZE);
      if (ownerRef.current !== requestedBy) return;
      if (dbSessions && dbSessions.length > 0) {
        const mappedSessions: ChatSession[] = dbSessions.map((session: any) => ({
          id: session.id,
          title: session.title,
          messages: [],
          createdAt: new Date(session.created_at).getTime(),
        }));
        setSessions(prev => {
          const existingIds = new Set(prev.map(s => s.id));
          const newSessions = mappedSessions.filter(s => !existingIds.has(s.id));
          return [...prev, ...newSessions];
        });
        setSessionOffset(prev => prev + SESSION_PAGE_SIZE);
        setHasMore(apiHasMore ?? false);
      } else {
        setHasMore(false);
      }
    } catch (error) {
      console.error('Failed to load more sessions', error);
    } finally {
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    // 인증 확인 전·로그아웃이면 부르지 않는다(비우기는 위 소유자 effect 몫)
    if (!authReady || !userId) return;
    // 주인은 위 effect 가 정한다(여기서 덮어쓰면 계정 전환을 못 알아챈다)
    void loadUserSessions(userId);
  }, [userId, authReady]);

  const selectSession = async (id: string, opts: { pushUrl?: boolean } = {}) => {
    setCurrentSessionId(id);
    if (opts.pushUrl !== false) setChatUrl(id, 'push');

    const session = sessions.find(item => item.id === id);
    if (!session || session.messages.length > 0) {
      return;
    }

    const seq = ++loadSeqRef.current;
    setIsLoadingMessages(true);
    try {
      const { messages, error } = await fetchSessionMessages(id);
      if (error) {
        throw new Error(error);
      }

      if (messages) {
        const mappedMessages = messages.map(mapDbMessage);
        setSessions(prev => prev.map(item => (item.id === id ? { ...item, messages: mappedMessages } : item)));
      }
    } catch (error) {
      if (stillAt(id)) reportError('loadMessages');
    } finally {
      if (seq === loadSeqRef.current) setIsLoadingMessages(false);
    }
  };

  const removeSession = async (id: string) => {
    try {
      await deleteSession(id);
      const updated = sessions.filter(session => session.id !== id);
      setSessions(updated);
      writeSessionsCache(updated, userId);
      // 보던 대화를 지우면 새 채팅으로 — 다른 대화로 옮기면 그 대화 메시지를 불러오지 않은 채 열렸다.
      // replace: 지운 대화 주소가 뒤로가기에 남지 않게
      if (currentSessionId === id) {
        showWelcome();
        setChatUrl(null, 'replace');
      }
    } catch (error) {
      reportError('deleteSession');
    }
  };

  /**
   * 목록(첫 30개)에 없는 대화를 주소로 연다 — 단건 조회. 404(없음·남의 것)·400 이면 새 채팅으로 돌리고 알린다.
   * 찾은 대화는 목록 **끝**에 붙인다: 첫 페이지보다 오래된 대화라 날짜순 자리가 거기다("더 보기"는 id 로 중복을 거른다).
   */
  const openById = async (id: string) => {
    const seq = ++loadSeqRef.current;
    setIsLoadingMessages(true);
    try {
      const { session, messages, status } = await fetchSessionMessages(id);
      if (status === 404 || status === 400 || !session) {
        if (status !== 404 && status !== 400) throw new Error(`session ${status}`);
        // 그새 다른 대화로 옮겼으면 그 주소를 지우지 않는다
        if (!stillAt(id)) return;
        setCurrentSessionId(null);
        setChatUrl(null, 'replace');
        reportError('notFound');
        return;
      }
      const opened: ChatSession = {
        id: session.id,
        title: session.title,
        messages: (messages ?? []).map(mapDbMessage),
        createdAt: new Date(session.created_at).getTime(),
      };
      setSessions(prev => (prev.some(item => item.id === id) ? prev : [...prev, opened]));
      // 그새 다른 대화로 옮겼으면 목록에만 넣고 화면은 그대로
      if (stillAt(id)) setCurrentSessionId(id);
    } catch {
      if (stillAt(id)) reportError('loadMessages');
    } finally {
      if (seq === loadSeqRef.current) setIsLoadingMessages(false);
    }
  };

  /** 주소가 가리키는 대화를 화면에 — 주소는 이미 그 값이라 다시 쌓지 않는다(딥링크·뒤로가기 공용). */
  const showRoute = (pathname: string) => {
    const route = routeFromPath(pathname);
    if (route.kind === 'chat') {
      if (route.id === currentSessionId) return;
      if (sessions.some(item => item.id === route.id)) void selectSession(route.id, { pushUrl: false });
      else void openById(route.id);
    } else {
      showWelcome();
      if (route.kind === 'bad') setChatUrl(null, 'replace');
    }
  };

  // 딥링크: 인증과 첫 목록 로드가 끝난 뒤 한 번
  useEffect(() => {
    const id = deepLinkRef.current;
    if (!id || !userId || isLoadingSessions) return;
    deepLinkRef.current = null;
    showRoute(chatPathOf(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isLoadingSessions]);

  // 뒤로·앞으로 — 리스너는 한 번 걸고, 매 렌더의 최신 목록을 ref 로 본다
  const showRouteRef = useRef(showRoute);
  useEffect(() => { showRouteRef.current = showRoute; });
  useEffect(() => {
    const onPop = () => showRouteRef.current(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const renameSession = async (id: string, newTitle: string) => {
    try {
      await updateSessionTitle(id, newTitle);
      setSessions(prev => {
        const updated = prev.map(session => (session.id === id ? { ...session, title: newTitle } : session));
        writeSessionsCache(updated, userId);
        return updated;
      });
    } catch (error) {
      console.error('Failed to rename session', error);
      reportError('renameSession');
    }
  };

  return {
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    isLoadingMessages,
    isLoadingSessions,
    isLoadingMore,
    hasMore,
    currentSession: sessions.find(session => session.id === currentSessionId),
    loadUserSessions,
    loadMoreSessions,
    createNewSession,
    selectSession,
    removeSession,
    renameSession,
  };
};
