/**
 * 확대·이동 — 보이는 범위(창)만 바꾸는 순수 계산(PLAN_MATHPLOT_261213 §10-5).
 * 처음 범위(home)를 기준으로 배율을 재서, 카드마다 좌표 크기가 달라도 한도가 같다.
 */
export interface Win { xMin: number; xMax: number; yMin: number; yMax: number }

export const ZOOM_STEP = 1.5;
/** 처음 범위의 1/20 ~ 20배 */
const ZOOM_LIMIT = 20;
/** params 의 COORD_MAX 와 같다 — 넘으면 눈금 간격이 부동소수 정밀도 아래로 간다 */
const COORD_MAX = 1e6;

/** 폭은 그대로 두고 좌표 상한 안으로 민다 — 끝에서 창이 찌그러지지 않게 */
const slide = (lo: number, hi: number): [number, number] => {
    const by = lo < -COORD_MAX ? -COORD_MAX - lo : hi > COORD_MAX ? COORD_MAX - hi : 0;
    return [lo + by, hi + by];
};

/** 지금 폭 ÷ 처음 폭. 1 보다 작으면 확대된 상태 */
const ratio = (w: Win, home: Win) => (w.xMax - w.xMin) / (home.xMax - home.xMin);

/** 축소 한도 — 창이 좌표 상한보다 넓어지지 않는 배율까지 */
const outLimit = (home: Win) => Math.max(1, Math.min(ZOOM_LIMIT, (2 * COORD_MAX) / (home.xMax - home.xMin), (2 * COORD_MAX) / (home.yMax - home.yMin)));

/** `by` 배 확대(1 보다 작으면 축소). `at`(0~1, 왼쪽 위부터)의 좌표는 제자리에 둔다. 가로·세로 배율이 같아 모양이 유지된다 */
export function zoomWin(w: Win, home: Win, by: number, at = { x: 0.5, y: 0.5 }): Win {
    if (!(by > 0) || !Number.isFinite(by)) return w;
    const now = ratio(w, home), k = Math.min(outLimit(home), Math.max(1 / ZOOM_LIMIT, now / by)) / now;
    if (Math.abs(k - 1) < 1e-9) return w;
    const sx = w.xMax - w.xMin, sy = w.yMax - w.yMin, cx = w.xMin + sx * at.x, cy = w.yMax - sy * at.y;
    const [xMin, xMax] = slide(cx - sx * k * at.x, cx + sx * k * (1 - at.x));
    const [yMin, yMax] = slide(cy - sy * k * (1 - at.y), cy + sy * k * at.y);
    return { xMin, xMax, yMin, yMax };
}

/** 끈 만큼 옮긴다 — dx·dy 는 창 폭·높이에 대한 비(오른쪽·아래로 끌면 +) */
export function panWin(w: Win, dx: number, dy: number): Win {
    const mx = dx * (w.xMax - w.xMin), my = dy * (w.yMax - w.yMin);
    const [xMin, xMax] = slide(w.xMin - mx, w.xMax - mx), [yMin, yMax] = slide(w.yMin + my, w.yMax + my);
    return { xMin, xMax, yMin, yMax };
}

export const canZoom = (w: Win, home: Win) => ({ in: ratio(w, home) > (1 / ZOOM_LIMIT) * (1 + 1e-9), out: ratio(w, home) < outLimit(home) * (1 - 1e-9) });
