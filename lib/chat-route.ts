/**
 * 대화 주소 규칙 — 새 채팅은 `/`, 대화는 `/c/<세션 UUID>` (docs/plans/platform/PLAN_CHAT_URL_261221.md).
 *
 * 주소는 `window.history.pushState/replaceState` 로만 바꾼다. `router.push` 는 앱 트리를 다시 그려
 * 받고 있던 답 스트림이 끊긴다. Next 16 이 두 메서드를 라우터에 연동한다.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isSessionId = (value: string): boolean => UUID.test(value);

export const chatPath = (sessionId: string | null): string => (sessionId ? `/c/${sessionId}` : '/');

/** 주소가 가리키는 곳. `bad` = `/c/` 인데 UUID 가 아님(잘린 링크 등) — 화면은 `/` 로 돌리고 안내한다. */
type ChatRoute = { kind: 'home' } | { kind: 'chat'; id: string } | { kind: 'bad' };

export const routeFromPath = (pathname: string): ChatRoute => {
  const path = pathname.replace(/\/+$/, '');
  if (path === '') return { kind: 'home' };
  const m = /^\/c\/([^/]+)$/.exec(path);
  if (!m) return { kind: path === '/c' || path.startsWith('/c/') ? 'bad' : 'home' };
  let id = m[1];
  try { id = decodeURIComponent(id); } catch { return { kind: 'bad' }; }
  // DB 의 uuid 는 소문자로 돌아온다 — 대문자 주소도 같은 대화로 보이게 맞춘다
  return isSessionId(id) ? { kind: 'chat', id: id.toLowerCase() } : { kind: 'bad' };
};

/**
 * 주소를 대화에 맞춘다. 이미 그 주소면 아무것도 하지 않는다 — 같은 항목을 두 번 쌓으면
 * 뒤로가기를 두 번 눌러야 한다. 쿼리(`?vv=1` 같은 디버그 스위치)는 남긴다.
 */
export const setChatUrl = (sessionId: string | null, mode: 'push' | 'replace'): void => {
  if (typeof window === 'undefined') return;
  const next = chatPath(sessionId);
  const { pathname, search, hash } = window.location;
  if (pathname === next && !hash) return;
  const url = next + search;
  if (mode === 'push') window.history.pushState(null, '', url);
  else window.history.replaceState(null, '', url);
};

/**
 * 첫 메시지로 생긴 대화에 주소를 준다 — **아직 새 채팅 주소(`/`)일 때만.** 대화를 만드는 동안
 * 사용자가 다른 대화로 옮겼으면 그 주소를 덮지 않는다. replace 라 빈 `/` 가 뒤로가기에 끼지 않는다.
 */
export const claimHomeUrl = (sessionId: string): void => {
  if (typeof window === 'undefined') return;
  if (routeFromPath(window.location.pathname).kind !== 'home') return;
  setChatUrl(sessionId, 'replace');
};
