/**
 * 경사면 도해의 화면 배치 — 도형·화살표·라벨 위치와 viewBox 를 계산한다. 렌더러와 겹침 하니스가 같은 함수를 쓴다.
 * 라벨은 후보 자리를 차례로 시험해 상자·다른 라벨·다른 화살표와 겹치지 않는 첫 자리에 둔다(라벨 3~5개라 탐욕법으로 충분).
 * 재생 중에는 상자·화살표·라벨이 한 덩어리로 경사를 따라 옮겨진다 — 매 순간 라벨 자리를 다시 고르면 글자가 튄다.
 */
import { incline, type Vec, type InclineParams } from './model';
import { textRect, overlaps, hitsSegment, bounds, fitViewBox, type Rect } from './layout';

interface SceneArrow { id: string; from: Vec; to: Vec; label: string; dashed: boolean }
interface SceneLabel { id: string; x: number; y: number; rect: Rect; text: string; fontSize: number }
interface InclineScene {
    viewBox: Rect; floorY: number; wedge: Vec[]; angleLabel: Vec;
    block: { c: Vec; w: number; h: number; rot: number; rect: Rect };
    arrows: SceneArrow[]; labels: SceneLabel[];
}

const FULL: Record<string, string> = { weight: 'mg', normal: 'N', friction: 'f', parallel: 'mg sinθ', perpendicular: 'mg cosθ' };
// 모바일은 라벨 면적을 줄인다 — 전체 이름은 지표 카드·범례에 있다
const SHORT: Record<string, string> = { ...FULL, parallel: 'mg∥', perpendicular: 'mg⊥' };

/** 처음 보이는 순간(시간 비율) — 상자가 경사 가운데쯤에 온다. 라벨 자리도 여기서 고른다 */
export const INCLINE_REST_FRAC = 0.65;

/** frac = 미끄러지는 시간의 비율(0 위 끝, 1 아래 끝). 정지 판정이면 무시하고 가운데에 둔다 */
export const inclineScene = (p: InclineParams, opts: { tab: 'forces' | 'components'; narrow: boolean; frac?: number }): InclineScene => {
    const r = incline(p), t = (p.angleDeg * Math.PI) / 180;
    const fs = opts.narrow ? 26 : 15, names = opts.narrow ? SHORT : FULL;
    // 미끄러지는 장면은 위 끝·아래 끝의 화살표까지 한 배율에 담는다 — 경사와 화살표를 줄이고 세로를 더 써야 상자·글자가 작아지지 않는다
    const ox = 150, oy = 380, L = r.moves ? Math.min(400, 240 / Math.max(Math.sin(t), 0.2)) : Math.min(520, 300 / Math.max(Math.sin(t), 0.2));
    const S = (q: Vec): Vec => ({ x: ox + q.x, y: oy - q.y });
    const top = S({ x: L * Math.cos(t), y: L * Math.sin(t) });
    const bw = 76, bh = 48;
    // 상자 전체가 빗면 위에 있는 범위. 거리는 시간 비율의 제곱(등가속도)
    const along = (f: number) => L - bw / 2 - f * f * (L - bw);
    const rest = along(INCLINE_REST_FRAC), contact = { x: rest * Math.cos(t), y: rest * Math.sin(t) };
    const centerP = { x: contact.x + r.normal.x * bh / 2, y: contact.y + r.normal.y * bh / 2 };
    const c = S(centerP);
    // 회전한 상자의 외접 사각형
    const ex = (Math.abs(Math.cos(t)) * bw + Math.abs(Math.sin(t)) * bh) / 2, ey = (Math.abs(Math.sin(t)) * bw + Math.abs(Math.cos(t)) * bh) / 2;
    const blockRect = { x: c.x - ex, y: c.y - ey, w: ex * 2, h: ey * 2 };
    // 화살표는 상자 가운데서 나가되, 상자 밖으로 보이는 길이만 힘에 비례한다. 가운데부터 비례로 그리면
    // 작은 힘(30°·μ0.2 의 f 3.4 N ≈ 22px)이 상자 반폭(38px) 안에 묻혀 보이지 않았다(11-04 모바일)
    const k = (r.moves ? 80 : 110) / r.weight;
    const edge = (d: Vec) => {
        const a = Math.abs(d.x * r.upSlope.x + d.y * r.upSlope.y), b = Math.abs(d.x * r.normal.x + d.y * r.normal.y);
        return Math.min(a > 1e-9 ? bw / 2 / a : Infinity, b > 1e-9 ? bh / 2 / b : Infinity);
    };
    const tip = (v: Vec) => {
        // 상자 밖 길이 최소 14px — 화살촉(12px)을 그릴 수 있는 최소. μ 0.05·60° 의 f(0.7 N)가 3px 로 방향이 안 보였다
        const m = Math.hypot(v.x, v.y) || 1, d = { x: v.x / m, y: v.y / m }, L = edge(d) + Math.max(14, m * k);
        return S({ x: centerP.x + d.x * L, y: centerP.y + d.y * L });
    };
    const vecs = opts.tab === 'forces' ? r.forces : [r.forces[0], ...r.components];
    const arrows: SceneArrow[] = vecs.map(f => ({ id: f.id, from: c, to: tip(f.vec), label: names[f.id], dashed: f.id === 'parallel' || f.id === 'perpendicular' }));

    const angleLabel = { x: ox + 76, y: oy - 12 };
    const fixed: Rect[] = [blockRect, textRect(angleLabel.x + 30, angleLabel.y - 4, `θ = ${p.angleDeg}°`, opts.narrow ? 24 : 14)];
    const labels: SceneLabel[] = [];
    // 긴 화살표부터 자리를 잡는다 — 짧은 화살표 라벨이 옮겨 갈 여지가 더 많다
    for (const a of [...arrows].sort((m, n) => Math.hypot(n.to.x - n.from.x, n.to.y - n.from.y) - Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y))) {
        const dx = a.to.x - a.from.x, dy = a.to.y - a.from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, px = -uy, py = ux;
        const tw = [...a.label].length * fs * 0.62 + 6, gap = Math.abs(ux) * tw / 2 + Math.abs(uy) * fs * 0.6 + 6;
        const mid = { x: a.from.x + dx * 0.6, y: a.from.y + dy * 0.6 };
        const side = Math.abs(px) * tw / 2 + Math.abs(py) * fs * 0.6 + 8;
        const cands: Vec[] = [
            ...(len > 40 ? [{ x: a.to.x + ux * gap, y: a.to.y + uy * gap }] : []),
            { x: a.to.x + px * side, y: a.to.y + py * side }, { x: a.to.x - px * side, y: a.to.y - py * side },
            { x: mid.x + px * side, y: mid.y + py * side }, { x: mid.x - px * side, y: mid.y - py * side },
            { x: a.to.x + ux * (gap + fs), y: a.to.y + uy * (gap + fs) },
            { x: a.to.x + px * side * 2, y: a.to.y + py * side * 2 }, { x: a.to.x - px * side * 2, y: a.to.y - py * side * 2 },
            // 짧은 화살표는 끝점이 상자 안에 있다 — 화살표 방향으로 조금씩 밀어 상자 밖 빈자리를 찾는다
            ...Array.from({ length: 24 }, (_, i) => ({ x: a.to.x + ux * (gap + 8 * (i + 1)), y: a.to.y + uy * (gap + 8 * (i + 1)) })),
        ];
        const others = arrows.filter(o => o.id !== a.id);
        const ok = (rc: Rect) => !fixed.some(f => overlaps(rc, f)) && !labels.some(l => overlaps(rc, l.rect)) && !others.some(o => hitsSegment(rc, o.from, o.to));
        const pick = cands.map(q => ({ q, rc: textRect(q.x, q.y, a.label, fs) })).find(({ rc }) => ok(rc))
            ?? { q: cands[0], rc: textRect(cands[0].x, cands[0].y, a.label, fs) };
        labels.push({ id: a.id, x: pick.q.x, y: pick.q.y, rect: pick.rc, text: a.label, fontSize: fs });
    }

    // viewBox 를 내용에 맞춘다(가로세로 비율 고정) — 완경사에서 위쪽 빈 공간이 도해를 작게 만들었다
    const wedge = [{ x: ox, y: oy }, top, { x: top.x, y: oy }];
    // 움직이는 장면은 처음부터 끝까지 다 들어오는 한 크기로 — 순간마다 맞추면 재생 중 그림이 커졌다 작아진다
    const shift = (f: number): Vec => ({ x: (along(f) - rest) * Math.cos(t), y: -(along(f) - rest) * Math.sin(t) });
    const mv = (q: Vec, d: Vec): Vec => ({ x: q.x + d.x, y: q.y + d.y });
    const mvRect = (q: Rect, d: Vec): Rect => ({ ...q, x: q.x + d.x, y: q.y + d.y });
    const spans = r.moves ? [shift(0), shift(1)] : [{ x: 0, y: 0 }];
    const content = bounds([...wedge, ...spans.flatMap(d => arrows.map(a => mv(a.to, d)))], [...fixed.slice(1), ...spans.flatMap(d => [blockRect, ...labels.map(l => l.rect)].map(q => mvRect(q, d)))]);
    // 비율은 정지·미끄러짐이 같다 — 다르면 마찰 슬라이더로 경계를 넘을 때 그림 높이가 바뀌어 잡고 있던 슬라이더가 움직인다
    const viewBox = fitViewBox(content, opts.narrow, undefined, opts.narrow ? 1.3 : 1.55);
    const d = r.moves ? shift(opts.frac ?? INCLINE_REST_FRAC) : { x: 0, y: 0 };
    return {
        viewBox, floorY: oy, wedge, angleLabel, block: { c: mv(c, d), w: bw, h: bh, rot: -p.angleDeg, rect: mvRect(blockRect, d) },
        arrows: arrows.map(a => ({ ...a, from: mv(a.from, d), to: mv(a.to, d) })),
        labels: labels.map(l => ({ ...l, x: l.x + d.x, y: l.y + d.y, rect: mvRect(l.rect, d) })),
    };
};
