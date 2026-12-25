import type { Language } from '../types';

const SUPPORTED: readonly Language[] = ['ko', 'en', 'es', 'fr'];

/**
 * 처음 쓸 화면 언어 — 직접 고른 적이 있으면 그 언어, 없으면 브라우저가 원하는 순서에서 우리가 가진 첫 언어, 하나도 없으면 영어.
 * 전에는 무조건 한국어라 한국어를 모르면 로그인 창부터 막혔다(12-25). 자동으로 정한 값은 저장하지 않는다 —
 * 저장하면 "고른 언어"가 돼, 브라우저 언어를 바꾸거나 새 언어가 생겨도 따라가지 않는다.
 */
export const initialLanguage = (saved: string | null, browser: readonly string[]): Language => {
    const known = (tag: string | null): Language | undefined => SUPPORTED.find(lang => lang === tag?.toLowerCase().split(/[-_]/)[0]);
    return known(saved) ?? browser.map(known).find(Boolean) ?? 'en';
};
