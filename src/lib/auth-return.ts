/**
 * 로그인하는 동안 쓰던 것 붙잡아 두기 — 질문·고른 모델·보던 대화 주소(PLAN_MEMBERS_ONLY_261222 §3-2).
 * Google·카카오 모두 다른 사이트에 갔다가 `/` 로 돌아온다 → sessionStorage(탭 단위, 왕복에 살아남는다).
 * 질문은 자동 전송하지 않고 입력칸에만 되살린다(로그인 뒤 무엇이 나갈지 사용자가 본다).
 */
const KEY = 'axvi.authReturn';

type Stash = { path?: string; draft?: string; model?: string };

export const stashAuthReturn = (stash: Stash): void => {
    try { sessionStorage.setItem(KEY, JSON.stringify(stash)); } catch { /* 저장 불가 — 되살리지 못할 뿐 */ }
};

const read = (): Stash | null => {
    try { const raw = sessionStorage.getItem(KEY); return raw ? JSON.parse(raw) as Stash : null; } catch { return null; }
};

/** 카카오·Google 이 로그인 결과(토큰·오류)를 달고 돌아온 주소인가 */
const AUTH_RESULT = /[?#&](access_token|id_token|code|error|error_code)=/;

/**
 * 로그인하고 `/` 에 돌아왔으면 보던 대화 주소로 되돌린다 — 대화 목록 훅이 **처음 주소를 읽기 전에** 불러야 한다(App 맨 앞).
 * 🔴 해시를 그대로 옮긴다: 로그인 토큰이 `#access_token=…` 으로 오고 supabase-js(카카오)와 google-id.ts(`#id_token=…`)는 이 뒤에 읽는다. 버리면 로그인이 조용히 사라진다.
 * 그냥 홈을 연 것이면 옮기지 않고 옛 주소를 잊는다 — 남겨 두면 다른 계정으로 로그인할 때 남의 대화 주소가 열린다.
 * 대화 주소(`/c/…`)만 받는다 — 다른 경로를 넣어 엉뚱한 곳으로 보내지 못하게.
 */
export const restoreAuthReturnPath = (): void => {
    const s = read();
    const { pathname, search, hash } = window.location;
    if (!s?.path || pathname !== '/') return;
    if (!AUTH_RESULT.test(search + hash)) { stashAuthReturn({ ...s, path: undefined }); return; }
    if (!/^\/c\/[0-9a-f-]{36}$/i.test(s.path)) return;
    window.history.replaceState(null, '', s.path + search + hash);
};

/** 되살릴 질문·모델을 꺼내고 지운다(로그인된 뒤 한 번). */
export const takeAuthReturn = (): Stash | null => {
    const s = read();
    try { sessionStorage.removeItem(KEY); } catch { /* 무시 */ }
    return s;
};

/**
 * 방금 로그아웃했는가 — 홈 로그인 창은 들어올 때마다 띄우는데, 나가자마자 다시 로그인하라고 하지 않게 그 한 번만 뺀다.
 * 로그아웃은 새로고침으로 끝나 표시를 남겼다가 다음 화면에서 한 번 읽고 지운다. 읽은 값은 그 화면 동안 기억한다(effect 가 다시 돌아도 같게).
 */
const SIGNED_OUT_KEY = 'axvi.signedOut';
let signedOutJustNow: boolean | undefined;
export const markSignedOut = (): void => {
    try { sessionStorage.setItem(SIGNED_OUT_KEY, '1'); } catch { /* 창이 한 번 더 뜰 뿐 */ }
};
export const justSignedOut = (): boolean => {
    if (signedOutJustNow === undefined) {
        try { signedOutJustNow = sessionStorage.getItem(SIGNED_OUT_KEY) === '1'; sessionStorage.removeItem(SIGNED_OUT_KEY); } catch { signedOutJustNow = false; }
    }
    return signedOutJustNow;
};
