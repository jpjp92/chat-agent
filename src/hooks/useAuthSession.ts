import { useEffect, useState, useMemo, useCallback } from 'react';
import { getSupabaseClient, getSessionUserId } from '../../lib/supabase/client';
import { clearSessionsCache } from './useChatSessions';
import { UserProfile } from '../../types';
import { GOOGLE_CLIENT_ID, startGoogleSignIn, takeGoogleReturn } from '../lib/google-id';
import { reportClientError } from '../lib/client-error';
import { markSignedOut } from '../lib/auth-return';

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

/**
 * Google 에서 돌아왔으면 ID 토큰으로 세션을 만든다. 실패했으면 true(취소는 실패가 아니다).
 * 한 번만 돈다 — 주소와 저장값을 꺼내며 지우므로 개발 모드의 두 번째 effect 가 빈손으로 끝나지 않게 결과를 나눠 쓴다.
 */
let googleReturn: Promise<boolean> | null = null;
const completeGoogleSignIn = (): Promise<boolean> => (googleReturn ??= (async () => {
  const back = takeGoogleReturn();
  if (!back) return false;
  if ('error' in back) {
    if (back.error === 'cancelled') return false;
    reportClientError('auth.idToken', new Error('google return rejected'));
    return true;
  }
  const { error } = await getSupabaseClient().auth.signInWithIdToken({ provider: 'google', ...back.credential });
  if (error) reportClientError('auth.idToken', error);
  return !!error;
})());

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
  // Google 에서 돌아왔는데 로그인이 안 됐다 — App 이 로그인 창을 오류 문구와 함께 연다
  const [signInFailed, setSignInFailed] = useState(false);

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
      const googleFailed = await completeGoogleSignIn();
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
      setSignInFailed(googleFailed);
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

  /**
   * Google 로그인 — Google 로 갔다가 `/` 로 돌아온다(src/lib/google-id.ts). 보던 주소·질문은 카카오와 같이 되살린다.
   * 클라이언트 ID 가 없는 환경만 Supabase 를 거친다.
   */
  const signInWithGoogle = useCallback(async (language: string) => {
    if (GOOGLE_CLIENT_ID) return startGoogleSignIn(language);
    const { error } = await getSupabaseClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  }, []);

  // ── 카카오 — 리다이렉트 OAuth (DEV_261011 §6) ─────────────────────────────
  // Supabase 를 거친다: 카카오 동의 화면에는 Supabase 주소가 아니라 **앱 이름**("AXVI Agent")이 뜬다.

  /** 카카오로 로그인(리다이렉트 — `/` 로 돌아온다, 보던 주소·질문은 src/lib/auth-return.ts). */
  const signInWithKakao = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signInWithOAuth({ provider: 'kakao', options: KAKAO_OAUTH_OPTIONS() });
    if (error) throw error;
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
      markSignedOut();
      // 네트워크 signOut 이 실패해도 로컬 세션은 지워졌으니 리로드로 마무리한다 — 로그인 전 홈으로.
      reloadHome();
    }
  }, []);

  return {
    currentUser,
    setCurrentUser,
    isAuthLoading,
    isSigningOut,
    signInFailed,
    updateProfile,
    signInWithGoogle,
    signInWithKakao,
    signOut,
    hydratedUserProfile: useMemo(() => currentUser ? buildUserProfile(currentUser) : null, [currentUser]),
  };
};
