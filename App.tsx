
import React, { useState, useEffect, lazy, Suspense } from 'react';
import SidebarAccount from './components/SidebarAccount';
import ModelSelect from './components/ModelSelect';
import ChatSidebar from './components/ChatSidebar';
import ChatInput from './components/ChatInput';
import Dialog from './components/Dialog';
import AuthModal from './components/AuthModal';
import Toast from './components/Toast';
import LoadingScreen from './components/LoadingScreen';
import WelcomeMessage from './components/WelcomeMessage';
import SuggestChips from './components/SuggestChips';
import ChatArea from './components/ChatArea';
import { LOGO_AVATAR } from './src/lib/avatar';
import { UserProfile, Language, MessageAttachment } from './types';
import { useAuthSession } from './src/hooks/useAuthSession';
import { consumeOAuthError, getSupabaseClient } from './lib/supabase/client';
import { entryLoginShown, markEntryLoginShown, restoreAuthReturnPath, stashAuthReturn, takeAuthReturn } from './src/lib/auth-return';
import { routeFromPath } from './lib/chat-route';
import type { ChatFamily } from './lib/limits';
import { useChatSessions } from './src/hooks/useChatSessions';
import { useChatStream } from './src/hooks/useChatStream';
import { resolveStoredModel, type ChatModelId } from './src/lib/models';
import { loadGoogleIdentity } from './src/lib/google-id';
// `?vv=1` 진단 표시 — 켰을 때만 받는다
const ViewportDebug = lazy(() => import('./components/ViewportDebug'));
// katex CSS 는 ChatMessage.tsx(지연 로드 청크) 안에서 import 한다 — 초기 CSS 를 키우지 않으려고

const App: React.FC = () => {
  const [language, setLanguage] = useState<Language>('ko');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ChatModelId>(() => {
    const storedModel = localStorage.getItem('preferred_model');
    return resolveStoredModel(storedModel);
  });
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [vvDebug] = useState(() => new URLSearchParams(window.location.search).get('vv') === '1');
  // 추천 칩 클릭 → 입력창 채움 (ts로 같은 칩 재클릭도 재발화)
  const [prefill, setPrefill] = useState<{ text: string; ts: number; attach?: boolean } | null>(null);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // 안드로이드 크롬은 주소창에 페이지 배경이 아니라 theme-color 를 칠한다. 테마가 시스템 설정이 아닌
  // 앱 설정(html.dark)이라 미디어쿼리 meta 로는 못 따라간다 → 바뀔 때 위 띠 색(globals.css --edge-top)을 넣는다
  useEffect(() => {
    const top = getComputedStyle(document.documentElement).getPropertyValue('--edge-top').trim();
    if (!top) return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = top;
  }, [isDark]);

  // iOS Chrome(CriOS)은 WKWebView 키보드 + 100dvh 충돌로 타이핑마다 문서 스크롤이 흔들린다.
  // Safari·구글 앱·Android·데스크톱은 그대로 두고 CriOS 에서만 visualViewport 에 맞춰 고정한다.
  useEffect(() => {
    if (!/\bCriOS\//i.test(navigator.userAgent)) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    root.classList.add('ios-chrome-viewport-lock');

    // 값은 셸 요소에 직접 쓴다 — html 의 CSS 변수는 전 요소에 상속돼 바뀔 때마다 문서 전체 스타일을 다시 계산한다.
    // 위치는 transform 으로 — top 은 레이아웃을 다시 돌리지만 transform 은 합성만 한다.
    // rAF 로 미루지 않는다 — vv 이벤트는 rAF 보다 먼저 오므로 매 프레임 취소돼 키보드 애니메이션이 끝나야 한 번에 반영됐다.
    let shell: HTMLElement | null = null;
    let lastHeight = -1;
    let lastTop = -1;

    const applyViewport = () => {
      // 로딩 화면 뒤에 셸이 나타나므로 매번 찾는다
      const el = document.querySelector<HTMLElement>('.app-viewport-shell');
      if (!el) return;
      if (el !== shell) { shell = el; lastHeight = -1; lastTop = -1; }
      const nextHeight = Math.round(vv.height);
      const nextTop = Math.round(vv.offsetTop);
      if (nextHeight !== lastHeight) {
        el.style.height = `${nextHeight}px`;
        // 문서 높이도 보이는 영역에 맞춘다 — 키보드 전 높이(640)가 남으면 iOS 가 입력창을 보이려 문서를 스크롤하고,
        // 크롬 도구줄 때문에 창 높이가 입력마다 흔들리며 그 스크롤이 0.3 s 출렁여 셸이 한두 프레임씩 늦는다(DEV_261218 §3)
        root.style.height = `${nextHeight}px`;
        document.body.style.height = `${nextHeight}px`;
        lastHeight = nextHeight;
      }
      if (nextTop !== lastTop) {
        el.style.transform = nextTop ? `translate3d(0, ${nextTop}px, 0)` : '';
        lastTop = nextTop;
      }
    };

    applyViewport();
    vv.addEventListener('resize', applyViewport);
    vv.addEventListener('scroll', applyViewport);
    // 셸이 로딩 뒤에 붙는 경우 — 첫 포커스에서 한 번 맞춘다
    document.addEventListener('focusin', applyViewport);

    return () => {
      vv.removeEventListener('resize', applyViewport);
      vv.removeEventListener('scroll', applyViewport);
      document.removeEventListener('focusin', applyViewport);
      root.classList.remove('ios-chrome-viewport-lock');
      if (shell) { shell.style.height = ''; shell.style.transform = ''; }
      root.style.height = '';
      document.body.style.height = '';
    };
  }, []);

  // 다이얼로그·토스트 상태
  const [dialogConfig, setDialogConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'danger' | 'info';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'info',
    onConfirm: () => { }
  });

  const [toast, setToast] = useState<{
    message: string;
    type: 'error' | 'success' | 'info';
  } | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: 'User',
    avatarUrl: LOGO_AVATAR // 로그인 전 — AXVI 심볼. 외부 아이콘 서비스를 쓰면 방문자 IP 가 그쪽으로 간다
  });

  const { currentUser, isAuthLoading, isSigningOut, updateProfile, signInWithGoogle, signInGoogleIdToken, signInWithKakao, signOut, hydratedUserProfile } = useAuthSession();
  // 카카오 로그인은 `/` 로 돌아온다 — 보던 대화 주소로 되돌리기. 대화 목록 훅이 처음 주소를 읽기 **전**이어야 해서 여기(아래 useChatSessions 보다 위)
  useState(() => { restoreAuthReturnPath(); return 0; });
  // null 이면 닫힘. 'send' = 보내기·첨부를 눌러서, 'login' = 계정 메뉴·대화 주소에서.
  const [authModalReason, setAuthModalReason] = useState<'send' | 'login' | null>(null);
  const signedOut = !currentUser;

  useEffect(() => {
    // OAuth 리다이렉트 뒤 오류(취소·거절)는 예외가 아니라 URL 로 온다 — 읽고 주소에서 지운다
    const code = consumeOAuthError();
    if (code) console.error('[Auth] OAuth 리다이렉트 에러:', code);
  }, []);
  const {
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    currentSession,
    isLoadingMessages,
    isLoadingSessions,
    isLoadingMore,
    hasMore,
    createNewSession,
    loadMoreSessions,
    selectSession,
    removeSession,
    renameSession,
  } = useChatSessions({
    userId: currentUser?.id ?? null,
    authReady: !isAuthLoading,
    language,
    onError: (message) => showToast(message, 'error'),
  });

  // 로그인 전이면 언젠가 로그인 창을 연다 — GIS 스크립트를 한가할 때 미리 받아 두면 창에서 구글 버튼이 카카오보다 늦게 뜨지 않는다
  useEffect(() => {
    if (!signedOut || isAuthLoading) return;
    const run = () => { loadGoogleIdentity().catch(() => { /* 실패해도 모달에서 다시 시도하고, 안 되면 리다이렉트 버튼 */ }); };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) { const id = w.requestIdleCallback(run, { timeout: 4000 }); return () => w.cancelIdleCallback?.(id); }
    const t = setTimeout(run, 2000);
    return () => clearTimeout(t);
  }, [signedOut, isAuthLoading]);

  // 로그인 전에 대화 주소(/c/…)로 들어오면 로그인 창 — 로그인 뒤 같은 주소로 돌아와 그 대화가 열린다.
  // 홈으로 들어와도 탭마다 한 번은 띄운다(회원 전용이라 보낼 때까지 미루면 늦게 알게 된다). 닫으면 다시 띄우지 않고 보낼 때만 —
  // 이 탭에서 로그인한 적이 있으면(로그아웃 직후) 띄우지 않는다.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!signedOut) { markEntryLoginShown(); return; }
    const path = window.location.pathname;
    if (routeFromPath(path).kind === 'chat') {
      stashAuthReturn({ path });
      setAuthModalReason('login');
      return;
    }
    if (entryLoginShown()) return;
    // 홈이 그려진 뒤에 띄운다(창이 먼저 번쩍이지 않게)
    const t = setTimeout(() => {
      markEntryLoginShown();
      setAuthModalReason(prev => prev ?? 'login');
    }, 300);
    return () => clearTimeout(t);
  }, [isAuthLoading, signedOut]);

  /** 로그인 창 — 쓰던 질문·모델·보던 대화 주소를 붙잡아 둔다(카카오는 `/` 로 돌아온다). 질문은 입력칸에 그대로 */
  const askLogin = (draft?: string) => {
    const path = window.location.pathname;
    stashAuthReturn({ draft, model: selectedModel, path: routeFromPath(path).kind === 'chat' ? path : undefined });
    if (draft) setPrefill({ text: draft, ts: Date.now() });
    setIsSidebarOpen(false);
    setAuthModalReason(draft ? 'send' : 'login');
  };

  // 로그인된 뒤 한 번 — 붙잡아 둔 질문·모델을 되살린다(자동 전송은 하지 않는다)
  useEffect(() => {
    if (!currentUser?.id) return;
    const back = takeAuthReturn();
    if (back?.model) handleModelChange(resolveStoredModel(back.model));
    if (back?.draft) setPrefill({ text: back.draft, ts: Date.now() });
    // 로그인 직후 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // 오늘 남은 횟수(계정 메뉴) — 한도 없는 계열은 빠진다. 로그인 때·답이 끝날 때 다시 읽는다
  const [quotaLeft, setQuotaLeft] = useState<{ gpt?: number; gemini?: number } | null>(null);
  const refreshQuota = async (): Promise<{ gpt?: number; gemini?: number } | null> => {
    if (!currentUser?.id) { setQuotaLeft(null); return null; }
    const { data, error } = await getSupabaseClient().rpc('get_chat_quota');
    if (error || !data) { setQuotaLeft(null); return null; }
    const left = (f: { used?: number; limit?: number | null } | undefined) =>
      f && typeof f.limit === 'number' ? Math.max(0, f.limit - (f.used ?? 0)) : undefined;
    const next = { gpt: left(data.gpt), gemini: left(data.gemini) };
    setQuotaLeft(next);
    return next;
  };

  // 다른 계열도 0 이면 바꾸라는 안내가 틀리다 — 그땐 다시 채워지는 시각(KST 0시, 사용량이 KST 날짜로 나뉜다)을 알린다
  const quotaMessage = (family: ChatFamily, otherLeft: number | undefined) => {
    const other = family === 'gemini' ? 'GPT' : 'Gemini';
    const name = family === 'gemini' ? 'Gemini' : 'GPT';
    if (otherLeft === 0) return {
      ko: '오늘 한도를 다 썼어요 · 자정에 다시 채워져요',
      en: "Today's limit reached · Resets at midnight KST",
      es: 'Límite de hoy alcanzado · Se renueva a medianoche (KST)',
      fr: 'Limite du jour atteinte · Renouvelée à minuit (KST)',
    }[language] ?? '';
    return {
      ko: `오늘 ${name} 한도를 다 썼어요 · ${other}로 계속할 수 있어요`,
      en: `Today's ${name} limit reached · Continue with ${other}`,
      es: `Límite de ${name} de hoy alcanzado · Continúa con ${other}`,
      fr: `Limite ${name} du jour atteinte · Continuez avec ${other}`,
    }[language] ?? '';
  };



  const i18n = {
    ko: { profileUpdateFailed: "프로필 변경에 실패했습니다. 다시 시도해주세요." },
    en: { profileUpdateFailed: "Failed to update profile. Please try again." },
    es: { profileUpdateFailed: "Error al actualizar el perfil. Por favor, inténtelo de nuevo." },
    fr: { profileUpdateFailed: "Échec de la mise à jour du profil. Veuillez réessayer." },
  };

  const t = i18n[language] || i18n.ko;

  const {
    isTyping,
    pendingMessage,
    loadingStatus,
    editingMessageContent,
    handleEditMessage,
    handleSendMessage,
    stopStreaming,
  } = useChatStream({
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    currentUser,
    language,
    selectedModel,
    onError: (message, unsent) => {
      showToast(message, 'error');
      if (unsent) setPrefill({ text: unsent, ts: Date.now() });
    },
    onQuota: (family, content) => {
      setPrefill({ text: content, ts: Date.now() });
      void refreshQuota().then(left => showToast(quotaMessage(family, family === 'gemini' ? left?.gpt : left?.gemini), 'info'));
    },
    onAuthRequired: (content) => askLogin(content),
  });

  // 말풍선 코드(마크다운·수식)를 홈에서 한가할 때 미리 받는다 — 첫 질문 뒤에 받으면 질문이 늦게 그려진다
  useEffect(() => {
    const id = setTimeout(() => { void import('./components/ChatMessage'); }, 1500);
    return () => clearTimeout(id);
  }, []);

  // 로그인 때·답이 끝날 때 남은 횟수를 다시 읽는다
  useEffect(() => {
    if (isTyping) return;
    void refreshQuota();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isTyping]);

  useEffect(() => {
    const savedLang = localStorage.getItem('gemini_language') as Language;
    if (savedLang) setLanguage(savedLang);
  }, []);

  useEffect(() => {
    if (hydratedUserProfile) {
      setUserProfile(hydratedUserProfile);
    }
  }, [hydratedUserProfile]);

  // '초기화' 버튼은 제거했다. localStorage 시절엔 로컬이 곧 원천이라 "신원 초기화"가
  // 의미를 가졌지만, 대화가 DB로 옮겨간 뒤엔 지워도 새로고침 즉시 복원돼 아무 일도
  // 하지 않는 껍데기가 됐다. 같은 의도(=새 사람으로 시작)는 signOut 이 정확히 수행한다.
  // Supabase 연동으로 인해 로컬스토리지 자동 저장은 비활성화하거나 유저 프로필만 남깁니다.
  useEffect(() => {
    // profile만 저장
  }, [userProfile]);


  const handleNewSession = async (userId?: string) => {
    const newSession = await createNewSession(userId);
    // 추천 칩 prefill은 현재 작성 중인 draft일 뿐 세션 데이터가 아니다. 부모 상태를
    // 비우지 않으면 새 웰컴 ChatInput이 마운트될 때 과거 추천 문구가 다시 주입된다.
    if (newSession) setPrefill(null);
    setIsSidebarOpen(false);
  };

  const handleSelectSession = async (id: string) => {
    setPrefill(null);
    await selectSession(id);
    setIsSidebarOpen(false);
  };

  const handleModelChange = (model: ChatModelId) => {
    setSelectedModel(model);
    localStorage.setItem('preferred_model', model);
  };

  // ChatInput은 전송 후 자신의 input을 비우지만 추천 원본은 App에 있다. 전송 성공 경로에
  // 진입하는 순간 부모 prefill도 소진해 이후 새 채팅/재마운트에서 복원되지 않게 한다.
  const handleSendWithPrefillReset = (
    message: string,
    attachment?: MessageAttachment,
    attachments: MessageAttachment[] = [],
  ) => {
    // 회원 전용 — 로그인 전이면 보내지 않고 로그인 창. 질문은 입력칸에 그대로 되돌린다(첨부는 다시 골라야 한다)
    if (signedOut) { askLogin(message); return; }
    setPrefill(null);
    return handleSendMessage(message, attachment, attachments);
  };

  const handleDeleteSession = async (id: string) => {
    await removeSession(id);
  };

  const handleUpdateProfile = async (profile: UserProfile) => {
    try {
      // RLS가 본인 행만 허용하므로 클라이언트가 profiles를 직접 갱신한다(라우트 불필요).
      // 훅이 currentUser 상태까지 갱신하므로 로컬 캐시 동기화가 필요 없다.
      if (currentUser) {
        await updateProfile({ display_name: profile.name, avatar_url: profile.avatarUrl });
      }
      setUserProfile(profile);
    } catch (e: any) {
      showToast(t.profileUpdateFailed, "error");
    }
  };

  const handleLanguageChange = (lang: Language) => {
    setLanguage(lang);
    localStorage.setItem('gemini_language', lang);
  };

  const handleRenameSession = async (id: string, newTitle: string) => {
    await renameSession(id, newTitle);
  };

  const showConfirmDialog = (title: string, message: string, onConfirm: () => void, type: 'danger' | 'info' = 'info') => {
    setDialogConfig({
      isOpen: true,
      title,
      message,
      type,
      onConfirm: () => {
        onConfirm();
        setDialogConfig(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const showToast = (message: string, type: 'error' | 'success' | 'info' = 'info') => {
    setToast({ message, type });
  };

  useEffect(() => {
    const handleCustomToast = (e: Event) => {
      const customEvent = e as CustomEvent<{message: string, type: 'error' | 'success' | 'info'}>;
      setToast(customEvent.detail);
    };
    window.addEventListener('custom-toast', handleCustomToast);
    return () => window.removeEventListener('custom-toast', handleCustomToast);
  }, []);


  // 로그아웃은 currentUser 를 null 로 만들지만 실패가 아니다 — 리로드 직전까지
  // 에러 화면 대신 "로그아웃 중" 로딩을 그려 "연결 실패" 번쩍임을 막는다.
  if (isSigningOut) {
    // 정적 "…" 대신 LoadingScreen 의 애니메이션 점(children 없을 때 렌더)으로 말줄임을 대신한다 — 초기 로딩과 일관.
    const outMsg = language === 'es' ? 'Cerrando sesión' : language === 'fr' ? 'Déconnexion' : language === 'en' ? 'Signing out' : '로그아웃 중';
    return <LoadingScreen message={outMsg} />;
  }

  // 새 대화를 만드는 동안엔 보낸 질문을 먼저 보인다. 그사이 다른 대화를 열었으면 그 대화가 우선
  const shownMessages = currentSession?.messages ?? (pendingMessage && !currentSessionId ? [pendingMessage] : []);
  const isWelcome = shownMessages.length === 0;

  return (
    <div
      className="app-viewport-shell isolate flex h-screen h-dvh w-full text-slate-900 dark:text-[#e3e3e3] overflow-hidden font-sans"
      style={{ background: isDark
        ? 'radial-gradient(ellipse at top left, #1a2b5c 0%, transparent 60%), radial-gradient(ellipse at bottom right, #0f1e3d 0%, transparent 55%), linear-gradient(160deg, #080d1a 0%, #0f1830 100%)'
        : 'linear-gradient(135deg, #f0f2ff 0%, #eef2ff 40%, #e6fff7 100%)'
      }}
    >
      {vvDebug && <Suspense fallback={null}><ViewportDebug /></Suspense>}
      {/* 배경 오브 — 셸이 isolate(쌓임 맥락)라 -z-10 이 셸 배경 위·내용 아래에 그려진다.
          isolate 가 없으면 셸 배경 뒤로 숨어, 셸에 transform 이 붙는 iOS 크롬에서만 보였다(PLAN_EDGE_COLOR_ORB_261221).
          색은 --orb 로만 — 흐림은 globals.css .orb 의 방사형 그라데이션이 만든다 */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {isDark ? (
          <>
            <div className="orb w-[520px] h-[520px] -top-20 -left-24" style={{'--orb':'oklch(0.45 0.18 240)', opacity:0.30, animationDelay:'0s'} as React.CSSProperties} />
            <div className="orb w-[640px] h-[640px] -bottom-48 -right-36" style={{'--orb':'oklch(0.5 0.16 270)', opacity:0.21, animationDelay:'-7s'} as React.CSSProperties} />
            <div className="orb w-[400px] h-[400px]" style={{'--orb':'oklch(0.42 0.2 210)', opacity:0.17, top:'40%', left:'55%', animationDelay:'-13s'} as React.CSSProperties} />
          </>
        ) : (
          <>
            <div className="orb w-[600px] h-[600px] -top-32 right-0" style={{'--orb':'#c7d2fe', opacity:0.4, animationDelay:'0s'} as React.CSSProperties} />
            <div className="orb w-[500px] h-[500px] bottom-0 -left-24" style={{'--orb':'#bae6fd', opacity:0.32, animationDelay:'-8s'} as React.CSSProperties} />
            <div className="orb w-[400px] h-[400px]" style={{'--orb':'#ddd6fe', opacity:0.25, top:'50%', left:'50%', animationDelay:'-15s'} as React.CSSProperties} />
          </>
        )}
      </div>
      <ChatSidebar
        sessions={sessions}
        currentSessionId={currentSessionId}
        language={language}
        isOpen={isSidebarOpen}
        isCollapsed={isSidebarCollapsed}
        isLoadingSessions={isLoadingSessions}
        isLoadingMore={isLoadingMore}
        hasMore={hasMore}
        onLoadMore={loadMoreSessions}
        onClose={() => setIsSidebarOpen(false)}
        toggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        account={<SidebarAccount
          userProfile={userProfile}
          onUpdateProfile={handleUpdateProfile}
          showToast={showToast}
          signedOut={signedOut}
          quotaLeft={quotaLeft}
          userEmail={currentUser?.email}
          onLogin={() => askLogin()}
          onSignOut={signOut}
          language={language}
          onLanguageChange={handleLanguageChange}
          compact={isSidebarCollapsed && !isSidebarOpen}
        />}
        onSelectSession={handleSelectSession}
        onNewSession={() => handleNewSession()}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        showConfirmDialog={showConfirmDialog}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full relative overflow-hidden">
        <header className="relative z-40 grid shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center px-3 pt-3 text-slate-700 dark:text-slate-200 md:hidden">
          <button type="button" onClick={() => setIsSidebarOpen(true)}
            aria-label={{ ko: '사이드바 열기', en: 'Open sidebar', es: 'Abrir barra lateral', fr: 'Ouvrir la barre latérale' }[language]}
            className="h-11 w-11 rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10">
            <i className="fa-solid fa-bars" aria-hidden="true" />
          </button>
          <div className="min-w-0 justify-self-start">
            <ModelSelect language={language} selectedModel={selectedModel} onModelChange={handleModelChange} opensDown alignStart />
          </div>
          <SidebarAccount
            userProfile={userProfile}
            onUpdateProfile={handleUpdateProfile}
            showToast={showToast}
            signedOut={signedOut}
            quotaLeft={quotaLeft}
            userEmail={currentUser?.email}
            onLogin={() => askLogin()}
            onSignOut={signOut}
            language={language}
            onLanguageChange={handleLanguageChange}
            compact
            mobileTrigger
          />
        </header>

        <main data-chat-scroll-container className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-10 lg:px-20 custom-scrollbar flex flex-col">
          <div className="flex-1 min-h-0 max-w-3xl w-full mx-auto flex flex-col relative">

            {/* 로딩 오버레이 — 환영 문구·지난 메시지를 흐리게 하고 스피너 표시 */}
            {isLoadingMessages && (
              <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none animate-in fade-in duration-300">
                {/* 스피너 */}
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full"
                    style={{
                      background: 'conic-gradient(from 0deg, transparent 0%, rgba(99,102,241,0.15) 40%, #6366f1 100%)',
                      animation: 'spin 0.9s linear infinite',
                      WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))',
                      mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))',
                    }}
                  />
                </div>
              </div>
            )}

            {/* 본문 — 로딩 중엔 흐리게 */}
            <div className={`flex-1 flex flex-col transition-all duration-300 ${isLoadingMessages ? 'opacity-25 blur-[1.5px] pointer-events-none select-none' : 'opacity-100 blur-0'}`}>
              {isWelcome ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-6 sm:gap-9 py-4">
                  <WelcomeMessage language={language} />
                  <div className="hidden w-full max-w-3xl sm:px-2 sm:mt-7 md:block">
                    <ChatInput
                      onSend={handleSendWithPrefillReset}
                      disabled={isTyping || isAuthLoading}
              isResponding={isTyping}
              onStop={stopStreaming}
                      language={language}
                      showToast={showToast}
                      editValue={editingMessageContent}
                      selectedModel={selectedModel}
                      onModelChange={handleModelChange}
                      welcome
                      prefill={prefill}
                    />
                  </div>
                  <div className="hidden w-full md:block">
                    <SuggestChips language={language} onSelect={(s, attach) => setPrefill({ text: s, ts: Date.now(), attach })} />
                  </div>
                </div>
              ) : (
                <ChatArea
                  messages={shownMessages}
                  userProfile={userProfile}
                  language={language}
                  isTyping={isTyping}
                  loadingStatus={loadingStatus}
                  isLoadingHistory={isLoadingMessages}
                  sessionId={currentSessionId}
                  onEdit={handleEditMessage}
                />
              )}
            </div>
          </div>
        </main>

        <footer className="w-full max-w-3xl mx-auto shrink-0 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className={isWelcome ? 'md:hidden' : undefined}>
            <ChatInput
              onSend={handleSendWithPrefillReset}
              disabled={isTyping || isAuthLoading}
              isResponding={isTyping}
              onStop={stopStreaming}
              language={language}
              showToast={showToast}
              editValue={editingMessageContent}
              selectedModel={selectedModel}
              onModelChange={handleModelChange}
            />
          </div>
          <div className="mt-1 text-center">
            <p className="text-[8px] sm:text-[11px] text-slate-400 dark:text-slate-500 px-4 opacity-70">
              {/* 공급자 중립 — Gemini 와 GPT 를 함께 쓰므로 특정 모델명을 쓰지 않는다 */}
              {language === 'ko' ? 'AI는 실수할 수 있습니다. 중요한 정보는 확인하세요.' :
                language === 'es' ? 'La IA puede cometer errores. Verifica la información importante.' :
                  language === 'fr' ? "L'IA peut faire des erreurs. Vérifiez les informations importantes." :
                    'AI can make mistakes. Check important info.'}
            </p>
          </div>
        </footer>
      </div>

      {/* 전역 다이얼로그 */}
      <Dialog
        isOpen={dialogConfig.isOpen}
        title={dialogConfig.title}
        message={dialogConfig.message}
        type={dialogConfig.type}
        onConfirm={dialogConfig.onConfirm}
        onCancel={() => setDialogConfig(prev => ({ ...prev, isOpen: false }))}
        language={language}
      />

      <AuthModal
        isOpen={authModalReason !== null}
        reason={authModalReason ?? 'login'}
        onClose={() => setAuthModalReason(null)}
        onGoogleRedirect={signInWithGoogle}
        onCredential={signInGoogleIdToken}
        onKakao={signInWithKakao}
        isDark={isDark}
        language={language}
      />

      {/* 전역 토스트 */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

export default App;
