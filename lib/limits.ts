/**
 * 회원 하루 채팅 한도 — 서버가 넘었을 때 돌려주는 오류 코드(429). 값(횟수)은 DB `plan_limits` 에만 있다
 * (공개 저장소에 숫자를 두지 않는다, docs/guide/db/member-quota.sql). 클라이언트는 계열을 보고 다른 모델로 계속을 안내한다.
 */
export const QUOTA_REACHED_ERROR = 'quota_reached';

/** 로그인이 필요하다(게스트 제거 뒤 세션 없음·옛 익명 세션) — 서버 401 의 reason. 클라이언트가 로그인 창을 연다. */
export const AUTH_REQUIRED = 'auth_required';

/** 한도를 따로 세는 모델 계열. 사용자가 **고른** 모델 기준(서버가 다른 모델로 돌려도). */
export type ChatFamily = 'gpt' | 'gemini';
