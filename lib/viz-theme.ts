// 3D 뷰어(NGL) 배경 — 결정·생물 3D 카드가 같이 쓴다(PLAN_DARK_VIZ_CARDS_261211).
// 다크는 남색 앱 배경에 맞춘 원형 그라데이션. 단색 #111112 는 남색 위에서 검은 상자로 떠 보였다.

/** 뷰어 div 의 CSS 배경 */
export const viewerBackground = (isDark: boolean) =>
    isDark ? 'radial-gradient(ellipse at 50% 45%, #2b3a55 0%, #1a2438 50%, #111a2e 100%)' : '#f8fafc';

/** NGL backgroundColor — 안개(먼 원자 흐림)와 이미지 저장 배경이 이 색이라 그라데이션 중간 톤 */
export const nglBackground = (isDark: boolean) => (isDark ? '#1a2438' : '#f8fafc');

/**
 * NGL 캔버스의 CSS 배경을 걷어 뷰어 div 의 그라데이션이 비치게 한다.
 * NGL 은 투명으로 지우고(alpha: true, clear alpha 0) 배경색은 캔버스 CSS 로만 칠한다 — setParameters 마다 다시 칠하므로 그 뒤에 부른다.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- NGL Stage 타입에 viewer.renderer 가 노출되지 않는다
export const clearNglCanvas = (stage: any) => {
    const el: HTMLElement | undefined = stage?.viewer?.renderer?.domElement;
    if (el) el.style.background = 'transparent';
};
