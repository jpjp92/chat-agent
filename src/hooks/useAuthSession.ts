import { useEffect, useState, useMemo, useCallback } from 'react';
import { getSupabaseClient, getSessionUserId } from '../../lib/supabase/client';
import { clearSessionsCache } from './useChatSessions';
import { UserProfile } from '../../types';

/** auth.users + public.profiles 를 합친 클라이언트 표현. id 는 uuid. */
export interface SupabaseUser {
  id: string;
  display_name: string;
  avatar_url?: string | null;
  is_guest: boolean;
  /** profiles 에는 없다. auth 세션에서 채운다 — 설정에서 "어느 계정인가"를 보여주는 용도. */
  email?: string | null;
}

// 예전 기본 사진(외부 서비스) — 이름만 바꿔 저장해도 이 주소가 회원 정보에 들어갔다. 고른 사진이 아니므로 없는 것으로 본다
const OLD_DEFAULT_AVATAR = /^https:\/\/(ui-avatars\.com|images\.unsplash\.com)\//;

const buildUserProfile = (user: SupabaseUser): UserProfile => ({
  name: user.display_name,
  // 비우면 화면이 이름 첫 글자를 그린다(SidebarAccount `Avatar`)
  avatarUrl: user.avatar_url && !OLD_DEFAULT_AVATAR.test(user.avatar_url) ? user.avatar_url : '',
});

/**
 * 리다이렉트 Google 로그인 옵션(GIS 를 못 쓸 때만).
 *
 * prompt=select_account: 없으면 브라우저에 이미 로그인된 Google 계정이 **묻지도 않고**
 * 선택된다. 여러 계정인 사용자는 이게 없으면 원하는 계정을 **아예 못 고른다.**
 */
/**
 * 새로고침하되 **주소의 인증 해시(#access_token=…)를 버린다.**
 * 카카오(리다이렉트, implicit) 로그인 뒤 주소에 `#access_token…` 이 남는다. 그 상태로 `reload()` 하면
 * 끝난 세션의 토큰을 다시 싣고 열려 detectSessionInUrl 이 그 토큰으로 세션을 되살리거나 새 세션과
 * 엇갈린다(카카오 → 로그아웃 → Google 로그인 실패) → DEV_261011
 */
const AUTH_HASH = /(^|&)(access_token|refresh_token|provider_token|expires_at|token_type|error_code)=/;
const stripAuthHash = () => {
  if (typeof window === 'undefined') return;
  // supabase-js 는 토큰을 읽고 해시를 비우는데 `#` 하나가 주소 끝에 남는다(location.hash 는 '' 라 위 검사로는 못 잡는다)
  const danglingHash = window.location.hash === '' && window.location.href.endsWith('#');
  if (danglingHash || AUTH_HASH.test(window.location.hash.replace(/^#/, ''))) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
};
/** 로그인 뒤 새로고침 — 보던 주소 그대로(대화 주소면 그 대화가 열린다). */
const reloadWithoutAuthHash = () => {
  window.location.replace(window.location.pathname + window.location.search);
};
/** 로그아웃 뒤 새로고침 — 새 채팅 주소로. 남의 대화 주소에서 "찾을 수 없음"이 뜨지 않게. */
const reloadHome = () => {
  window.location.replace('/' + window.location.search);
};


/**
 * 카카오 OAuth 옵션. scopes 를 **명시한다** — 명시하지 않으면 Supabase identity_data 에
 * `avatar_url`·`picture` 가 오지 않는다(동의 화면엔 사진이 보여도). 동의항목 ID 그대로 요청한다.
 */
const KAKAO_OAUTH_OPTIONS = () => ({
  redirectTo: window.location.origin,
  scopes: 'profile_nickname profile_image account_email',
});

const oauthOptions = (chooseAccount = true) => ({
  redirectTo: window.location.origin,
  ...(chooseAccount ? { queryParams: { prompt: 'select_account' } } : {}),
});

/**
 * 회원 전용 — 세션이 없으면 로그인 전 상태(currentUser null, 오류 아님). 익명 게스트·계정 연결(linkIdentity)은 없앴다
 * (PLAN_MEMBERS_ONLY_261222). 브라우저에 남은 옛 익명 세션은 시작할 때 로그아웃한다.
 *
 * profiles 행은 auth.users INSERT 트리거가 만들고, 승격 시 동기화 트리거가 맞춘다.
 * 클라이언트는 읽기만 한다.
 */
export const useAuthSession = () => {
  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  // 로그아웃은 의도적으로 currentUser 를 null 로 만든다. 그 순간을 "인증 실패"
  // 에러 화면과 구분하지 않으면, 리로드 직전 한 프레임 "연결 실패"가 번쩍인다.
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const supabase = getSupabaseClient();

    const loadProfile = async (userId: string): Promise<SupabaseUser | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_url, is_guest')
        .eq('id', userId)
        .maybeSingle();
      if (error) {
        console.error('Profile load failed:', error.message);
        return null;
      }
      if (!data) return null;

      // getSession() 은 로컬 캐시에서 읽는다 — 네트워크 왕복 없음.
      const { data: { session } } = await supabase.auth.getSession();
      return { ...(data as SupabaseUser), email: session?.user?.email ?? null };
    };

    const initAuth = async () => {
      // 회원 전용 — 세션이 없으면 로그인 전 상태(오류 아님). 익명 게스트를 만들지 않는다(PLAN_MEMBERS_ONLY_261222).
      const userId = await getSessionUserId();
      // 세션을 URL 에서 읽어 들인 뒤엔 토큰을 주소에 남기지 않는다(새로고침·공유·히스토리에 토큰 노출 방지).
      stripAuthHash();
      const profile = userId ? await loadProfile(userId) : null;
      if (profile?.is_guest) {
        // 옛 익명 세션 — 서버가 401 로 막으니 로그인 전 상태로 돌린다(이 브라우저의 대화 목록 캐시도)
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        clearSessionsCache();
      }
      if (!isMounted) return;
      setCurrentUser(profile && !profile.is_guest ? profile : null);
      setIsAuthLoading(false);
    };

    initAuth().catch(error => {
      console.error('initAuth failed:', error);
      if (isMounted) {
        setCurrentUser(null);
        setIsAuthLoading(false);
      }
    });

    // 콜백 안에서 다른 supabase 호출을 하면 데드락 위험 → 상태만 세팅하고 밖에서 처리.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setCurrentUser(null);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        const uid = session.user.id;
        queueMicrotask(() => {
          loadProfile(uid).then(p => { if (isMounted && p && !p.is_guest) setCurrentUser(p); });
        });
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  /** display_name / avatar_url 갱신. RLS 가 본인 행만 허용하므로 라우트가 필요 없다. */
  const updateProfile = useCallback(async (patch: { display_name?: string; avatar_url?: string }) => {
    if (!currentUser) return;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', currentUser.id)
      .select('id, display_name, avatar_url, is_guest')
      .single();
    if (error) throw new Error(`Profile update failed: ${error.message}`);
    setCurrentUser(data as SupabaseUser);
  }, [currentUser]);

  /** Google 리다이렉트 로그인 — GIS 버튼을 못 쓸 때(클라이언트 ID 없음·스크립트 차단)만. */
  const signInWithGoogle = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signInWithOAuth({
      provider: 'google',
      options: oauthOptions(),
    });
    if (error) throw error;
  }, []);

  // ── 카카오 — 리다이렉트 OAuth (DEV_261011 §6) ─────────────────────────────
  // Google 과 달리 리다이렉트로 둔다: 카카오 동의 화면에는 Supabase 주소가 아니라 **앱 이름**("AXVI Agent")이 뜬다.

  /** 카카오로 로그인(리다이렉트 — `/` 로 돌아온다, 보던 주소·질문은 src/lib/auth-return.ts). */
  const signInWithKakao = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signInWithOAuth({ provider: 'kakao', options: KAKAO_OAUTH_OPTIONS() });
    if (error) throw error;
  }, []);

  // ── ID 토큰 경로(GIS) — 리다이렉트 없이 앱 안에서 끝난다(src/lib/google-id.ts) ──────────
  // 성공하면 **새로고침**한다 —
  // 리다이렉트 경로는 돌아오며 페이지를 새로 그렸고, 세션·대화 캐시·프로필이 그 전제로 짜여 있다.
  // 제자리 갱신으로 바꾸면 그 전제가 조용히 깨질 수 있으므로 같은 끝맺음을 유지한다.

  /** ID 토큰으로 로그인 — 로그인 전 화면에서만 열리므로 같은 주소로 새로고침(보던 대화 주소면 그 대화가 열린다). */
  const signInGoogleIdToken = useCallback(async (cred: { token: string; nonce: string }) => {
    const { error } = await getSupabaseClient().auth.signInWithIdToken({ provider: 'google', token: cred.token, nonce: cred.nonce });
    if (error) throw error;
    reloadWithoutAuthHash();
  }, []);

  const signOut = useCallback(async () => {
    // 이 플래그로 App 이 새로고침 전까지 "로그아웃 중" 로딩을 그린다 — signOut() 이 currentUser 를 null 로 만든 순간
    // 로그인 전 화면이 한 프레임 번쩍이지 않게.
    setIsSigningOut(true);
    try {
      await getSupabaseClient().auth.signOut();
    } catch (e) {
      console.error('signOut error:', e);
    } finally {
      // 대화 캐시를 반드시 지운다 — 안 지우면 다음 사용자가 이전 유저의 대화 제목을 본다.
      // RLS 는 DB 를 지키지만 localStorage 는 못 지킨다.
      clearSessionsCache();
      // 네트워크 signOut 이 실패해도 로컬 세션은 지워졌으니 리로드로 마무리한다 — 로그인 전 홈으로.
      reloadHome();
    }
  }, []);

  return {
    currentUser,
    setCurrentUser,
    isAuthLoading,
    isSigningOut,
    updateProfile,
    signInWithGoogle,
    signInGoogleIdToken,
    signInWithKakao,
    signOut,
    hydratedUserProfile: useMemo(() => currentUser ? buildUserProfile(currentUser) : null, [currentUser]),
  };
};
