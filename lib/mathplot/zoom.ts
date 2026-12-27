/**
 * 확대·이동 — 보이는 범위(창)만 바꾸는 순수 계산(PLAN_MATHPLOT_261213 §10-5).
 * 처음 범위(home)를 기준으로 배율을 재서, 카드마다 좌표 크기가 달라도 한도가 같다.
 */
import type { Pt } from './sample';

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

const MID = { x: 0.5, y: 0.5 };

/** `by` 배 확대(1 보다 작으면 축소). `at`(0~1, 왼쪽 위부터)의 좌표는 제자리에 둔다. 가로·세로 배율이 같아 모양이 유지된다 */
export function zoomWin(w: Win, home: Win, by: number, at: { x: number; y: number } = MID): Win {
    if (!(by > 0) || !Number.isFinite(by)) return w;
    const now = ratio(w, home), k = Math.min(outLimit(home), Math.max(1 / ZOOM_LIMIT, now / by)) / now;
    if (Math.abs(k - 1) < 1e-9) return w;
    const sx = w.xMax - w.xMin, sy = w.yMax - w.yMin, cx = w.xMin + sx * at.x, cy = w.yMax - sy * at.y;
    const [xMin, xMax] = slide(cx - sx * k * at.x, cx + sx * k * (1 - at.x));
    const [yMin, yMax] = slide(cy - sy * k * (1 - at.y), cy + sy * k * at.y);
    // 되돌아온 창이 8 대신 7.999… 이면 맨 끝 눈금이 빠진다
    const near = (a: number, b: number, size: number) => Math.abs(a - b) < 1e-9 * size, hx = home.xMax - home.xMin, hy = home.yMax - home.yMin;
    if (near(xMin, home.xMin, hx) && near(xMax, home.xMax, hx) && near(yMin, home.yMin, hy) && near(yMax, home.yMax, hy)) return home;
    return { xMin, xMax, yMin, yMax };
}

const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

/** ＋ 버튼의 기준점(0~1, 왼쪽 위부터) — 칠한 넓이가 보이면 그 넓이를 좌우로 반씩 나누는 자리, 아니면 가운데에서 가장 가까운 특징점, 그것도 없으면 가장 가까운 곡선 위의 점. 한가운데 기준이면 몇 번 만에 빈 곳만 남는다 */
export function zoomFocus(w: Win, curves: Pt[][], fills: Pt[][] = [], points: Pt[] = []): { x: number; y: number } {
    const sx = w.xMax - w.xMin, sy = w.yMax - w.yMin, u = (p: Pt) => ({ x: (p.x - w.xMin) / sx, y: (w.yMax - p.y) / sy });
    const cut = (v: number) => Math.max(0, Math.min(1, v)), floor = cut(w.yMax / sy);
    // 칠한 조각 — 보이는 높이만 센다
    const bars = fills.flatMap((s) => s.slice(1).map((p, i) => {
        const a = u(s[i]), b = u(p), x = (a.x + b.x) / 2, y = cut((a.y + b.y) / 2);
        return { x, y: (y + floor) / 2, size: x >= 0 && x <= 1 ? Math.abs(b.x - a.x) * Math.abs(y - floor) : 0 };
    })).sort((a, b) => a.x - b.x);
    const total = bars.reduce((n, b) => n + b.size, 0);
    if (total > 1e-6) {
        let sum = 0;
        for (const b of bars) if ((sum += b.size) >= total / 2) return { x: b.x, y: b.y };
    }
    const far = (p: Pt) => Math.hypot(p.x - MID.x, p.y - MID.y);
    const marks = points.map(u).filter(inside);
    if (marks.length) return marks.reduce((a, b) => (far(b) < far(a) - 1e-9 ? b : a));
    let best = MID, d = Infinity;
    for (const s of curves) for (let i = 0; i < s.length; i++) {
        const a = u(s[i]), b = u(s[Math.min(i + 1, s.length - 1)]), vx = b.x - a.x, vy = b.y - a.y, len = vx * vx + vy * vy;
        // 가파른 곡선은 이웃한 두 점이 모두 화면 밖일 수 있어 선분 위의 가장 가까운 점도 본다
        const k = len ? cut(((MID.x - a.x) * vx + (MID.y - a.y) * vy) / len) : 0;
        for (const p of [a, { x: a.x + vx * k, y: a.y + vy * k }]) {
            const e = far(p);
            if (e < d && inside(p)) { best = p; d = e; }
        }
    }
    return best;
}

/** − 버튼의 기준점 — 확대된 창이 처음 범위 안이면 처음 범위로 되돌아가는 자리. 아니면 null */
export function homeFocus(w: Win, home: Win): { x: number; y: number } | null {
    const dx = home.xMax - home.xMin - (w.xMax - w.xMin), dy = home.yMax - home.yMin - (w.yMax - w.yMin);
    if (ratio(w, home) > 1 - 1e-9) return null;
    const at = { x: (w.xMin - home.xMin) / dx, y: (home.yMax - w.yMax) / dy };
    return inside(at) ? at : null;
}

/** 끈 만큼 옮긴다 — dx·dy 는 창 폭·높이에 대한 비(오른쪽·아래로 끌면 +) */
export function panWin(w: Win, dx: number, dy: number): Win {
    const mx = dx * (w.xMax - w.xMin), my = dy * (w.yMax - w.yMin);
    const [xMin, xMax] = slide(w.xMin - mx, w.xMax - mx), [yMin, yMax] = slide(w.yMin + my, w.yMax + my);
    return { xMin, xMax, yMin, yMax };
}

export const canZoom = (w: Win, home: Win) => ({ in: ratio(w, home) > (1 / ZOOM_LIMIT) * (1 + 1e-9), out: ratio(w, home) < outLimit(home) * (1 - 1e-9) });
