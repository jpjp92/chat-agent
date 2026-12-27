/**
 * 물리 도해 계산·배치 — lib/physics 검산.
 * 방향은 LLM 이 아니라 이 코드가 정하므로(PLAN_PHYSICS_SVG_261103) 방향 오류는 여기서만 잡힌다.
 * 라벨 겹침은 5°~60° × 탭 2 × 폭 2 × 마찰 3 전 장면을 본다 — 각도 하나만 보면 37°~48° 같은 구간 회귀를 놓친다.
 */
import { incline, projectile, collision, collisionMotion, COLLISION_SPAN_S, freeBody, fixFrictionDirection, solveNormal, inclineSlide, SLIDE_DEFAULT_M, FORCE_KINDS, G } from '../lib/physics/model.js';
import { inclineScene, INCLINE_REST_FRAC } from '../lib/physics/incline-scene.js';
import { overlaps, inside, hitsSegment } from '../lib/physics/layout.js';
import { projectileScene } from '../lib/physics/projectile-scene.js';
import { collisionScene } from '../lib/physics/collision-scene.js';
import { freeBodyScene } from '../lib/physics/freebody-scene.js';
import { normalizePhysics } from '../lib/physics/params.js';
import { playFrac, playDurationMs, PLAY_MAX_MS } from '../lib/physics/play.js';
import { clockAt } from '../lib/simclock.js';

let fail = 0;
const ok = (name: string, cond: boolean, d = '') => { console.log(`${cond ? '✅' : '🔴'} ${name}${d ? ` — ${d}` : ''}`); if (!cond) fail++; };
const dot = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x * b.x + a.y * b.y;
const near = (a: number, b: number, e = 0.01) => Math.abs(a - b) <= e;

for (const angleDeg of [5, 30, 37, 60]) {
    const r = incline({ angleDeg, massKg: 2, mu: 0.2 });
    ok(`${angleDeg}° 법선 ⊥ 경사면`, near(dot(r.normal, r.upSlope), 0, 1e-9));
    ok(`${angleDeg}° 법선은 위·왼쪽(오른쪽이 높은 경사면)`, r.normal.y > 0 && r.normal.x < 0);
    const par = r.components.find(c => c.id === 'parallel')!, perp = r.components.find(c => c.id === 'perpendicular')!;
    ok(`${angleDeg}° mg sinθ 는 경사 아래`, near(dot(par.vec, r.upSlope), -r.parallel, 1e-9));
    ok(`${angleDeg}° mg cosθ 는 N 의 정반대`, near(perp.vec.x, -r.forces[1].vec.x, 1e-9) && near(perp.vec.y, -r.forces[1].vec.y, 1e-9));
    ok(`${angleDeg}° 두 성분의 합 = mg`, near(par.vec.x + perp.vec.x, 0, 1e-9) && near(par.vec.y + perp.vec.y, -r.weight, 1e-9));
    const fr = r.forces.find(f => f.id === 'friction');
    if (fr) ok(`${angleDeg}° 마찰은 경사 위`, dot(fr.vec, r.upSlope) > 0);
}
const s = incline({ angleDeg: 37, massKg: 5.5 });
ok('37°·5.5kg mg 53.96 · N 43.09 · mg sinθ 32.47 · a 5.90',
    near(s.weight, 53.96) && near(s.normalForce, 43.09) && near(s.parallel, 32.47) && near(s.accel, 5.90));
const still = incline({ angleDeg: 10, massKg: 5, mu: 0.5 });
ok('μ 큰 완경사 — 정지, 마찰 = mg sinθ, a = 0', !still.moves && near(still.friction, still.parallel, 1e-9) && still.accel === 0);
const slide = incline({ angleDeg: 30, massKg: 5, mu: 0.3 });
ok('30°·μ0.3 — 미끄러짐, a = g(sinθ − μcosθ)', slide.moves && near(slide.accel, G * (Math.sin(Math.PI / 6) - 0.3 * Math.cos(Math.PI / 6))));
const p = projectile({ launchDeg: 45, speed: 20 });
ok('포물선 45° R = v²/g · 착지 y=0 · 최고점 vᵧ=0',
    near(p.R, 400 / G) && near(p.at(p.T).pos.y, 0, 1e-9) && near(p.at(p.T / 2).vel.y, 0, 1e-9));

let bad = 0, total = 0;
const fails: string[] = [];
for (const narrow of [false, true]) for (const tab of ['forces', 'components'] as const) for (const mu of [undefined, 0.3, 0.9]) for (let a = 5; a <= 60; a++) {
    total++;
    const sc = inclineScene({ angleDeg: a, massKg: 5, mu }, { tab, narrow });
    const why: string[] = [];
    sc.labels.forEach((l, i) => {
        if (overlaps(l.rect, sc.block.rect)) why.push(`${l.text}↔상자`);
        sc.labels.slice(i + 1).forEach(m => { if (overlaps(l.rect, m.rect)) why.push(`${l.text}↔${m.text}`); });
        const v = sc.viewBox;
        if (l.rect.x < v.x || l.rect.y < v.y || l.rect.x + l.rect.w > v.x + v.w || l.rect.y + l.rect.h > v.y + v.h) why.push(`${l.text} 잘림`);
    });
    if (why.length) { bad++; if (fails.length < 12) fails.push(`${narrow ? '모바일' : 'PC'} ${tab} μ=${mu ?? '-'} ${a}°: ${why.join(', ')}`); }
}
fails.forEach(f => console.log('🔴', f));
ok(`라벨 겹침·잘림 — ${total}개 장면`, bad === 0, `${bad}개`);
// 작은 힘도 상자 밖으로 나와야 한다 — 11-04 모바일에서 f(3.4 N)가 상자 반폭 안에 묻혔다
{
    let hidden = 0;
    for (const tab of ['forces', 'components'] as const) for (const mu of [0.05, 0.2, 0.9]) for (let a = 5; a <= 60; a += 5) {
        const sc = inclineScene({ angleDeg: a, massKg: 2, mu }, { tab, narrow: true });
        const t = (sc.block.rot * Math.PI) / 180;
        for (const ar of sc.arrows) {
            const dx = ar.to.x - sc.block.c.x, dy = ar.to.y - sc.block.c.y;
            const lx = dx * Math.cos(-t) - dy * Math.sin(-t), ly = dx * Math.sin(-t) + dy * Math.cos(-t);
            if (Math.abs(lx) < sc.block.w / 2 + 4 && Math.abs(ly) < sc.block.h / 2 + 4) hidden++;
        }
    }
    ok('경사면 화살표 끝이 전부 상자 밖', hidden === 0, `${hidden}개 묻힘`);
}

// ── 경사면 미끄러짐 재생 — 화면 속도가 계산된 가속도와 정확히 같아야 한다 ──
{
    const a = incline({ angleDeg: 30, massKg: 2, mu: 0.2 }).accel, sl = inclineSlide(a, 5)!;
    ok('미끄러짐: L = ½aT², 끝 속력 = √(2aL)', near(sl.at(sl.T).s, 5, 1e-9) && near(sl.at(sl.T).v, Math.sqrt(2 * a * 5), 1e-9));
    ok('미끄러짐: 절반 시각엔 1/4 거리·절반 속력, 끝을 넘지 않는다', near(sl.at(sl.T / 2).s, 1.25, 1e-9) && near(sl.at(sl.T / 2).v, sl.at(sl.T).v / 2, 1e-9) && sl.at(sl.T * 3).s === sl.at(sl.T).s);
    ok('미끄러짐: 마찰 없는 30° 5 m 는 1.43 s · 7.00 m/s', near(inclineSlide(G / 2)!.T, 1.428, 0.001) && near(inclineSlide(G / 2)!.at(9).v, 7.0036, 0.001) && SLIDE_DEFAULT_M === 5);
    ok('미끄러짐: 정지 판정이면 재생 없음', inclineSlide(incline({ angleDeg: 10, massKg: 5, mu: 0.5 }).accel) === null);
    let bad = 0, n = 0; const why = new Set<string>();
    for (const narrow of [false, true]) for (const tab of ['forces', 'components'] as const) for (const mu of [undefined, 0.05]) for (let deg = 5; deg <= 60; deg++) {
        const p = { angleDeg: deg, massKg: 5, mu }, at = (frac: number) => inclineScene(p, { tab, narrow, frac });
        const s0 = at(0), s1 = at(1), t = (deg * Math.PI) / 180, moved = (x: typeof s0) => (s0.block.c.x - x.block.c.x) / Math.cos(t);
        for (const f of [0, 0.25, 0.5, INCLINE_REST_FRAC, 0.9, 1]) {
            n++;
            const s = at(f), hit = (c: boolean, m: string) => { if (c) { bad++; why.add(`${m} ${deg}°`); } };
            hit(JSON.stringify(s.viewBox) !== JSON.stringify(s0.viewBox), '배율 변함');
            hit(!near(moved(s), f * f * moved(s1), 1e-6), '위치가 ½at² 아님');
            hit(s.labels.some(l => !inside(l.rect, s.viewBox)) || !inside(s.block.rect, s.viewBox), '잘림');
            hit(s.labels.some((l, i) => overlaps(l.rect, s.block.rect) || s.labels.slice(i + 1).some(m => overlaps(l.rect, m.rect))), '겹침');
            hit(s.labels.some((l, i) => !near(l.x - s.block.c.x, s0.labels[i].x - s0.block.c.x, 1e-6) || !near(l.y - s.block.c.y, s0.labels[i].y - s0.block.c.y, 1e-6)), '라벨이 튐');
        }
        // 상자 아래 모서리가 빗면 끝을 넘지 않는다(바닥을 뚫지 않음)
        const c = s1.block.c, foot = { x: c.x + 24 * Math.sin(t) - 38 * Math.cos(t), y: c.y + 24 * Math.cos(t) + 38 * Math.sin(t) };
        if (!near(foot.x, s1.wedge[0].x, 0.01) || !near(foot.y, s1.floorY, 0.01)) { bad++; why.add(`끝 자리 ${deg}°`); }
    }
    ok(`미끄러짐 장면 ${n}개 — 배율 고정·½at²·잘림·겹침·라벨 고정·끝 자리`, bad === 0, [...why].slice(0, 6).join(', '));
    const ratio = (mu: number, narrow: boolean) => { const v = inclineScene({ angleDeg: 20, massKg: 5, mu }, { tab: 'forces', narrow }).viewBox; return v.w / v.h; };
    ok('정지 ↔ 미끄러짐에서 그림 비율이 같다(슬라이더가 밀리지 않게)', [false, true].every(n => near(ratio(0.1, n), ratio(0.9, n), 1e-9)));
    // 같은 중력인데 정지로 넘어갈 때 화살표가 1.6배 길어져 힘이 커진 것처럼 보였다(12-27 아이폰)
    const mgLen = (deg: number, mu: number, narrow: boolean) => { const v = inclineScene({ angleDeg: deg, massKg: 2, mu }, { tab: 'forces', narrow }), g = v.arrows.find(x => x.id === 'weight')!; return Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) / v.viewBox.w; };
    const jumps = [10, 20, 30, 40].flatMap(deg => [false, true].map(n => { const c = Math.tan((deg * Math.PI) / 180); return mgLen(deg, c + 0.01, n) / mgLen(deg, c - 0.01, n); }));
    ok('정지 ↔ 미끄러짐에서 중력 화살표의 화면 길이가 같다(2% 안)', jumps.every(j => Math.abs(j - 1) < 0.02), jumps.map(j => j.toFixed(3)).join(' '));
    const still = { angleDeg: 10, massKg: 5, mu: 0.5 };
    ok('정지 판정이면 시각이 달라도 그대로', JSON.stringify(inclineScene(still, { tab: 'forces', narrow: false, frac: 0 })) === JSON.stringify(inclineScene(still, { tab: 'forces', narrow: false, frac: 1 })));
}
ok('거리는 문제에 있을 때만, 이상한 값은 버리고 도해는 그린다', (normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: 30, massKg: 2, lengthM: 10 } })?.parameters as { lengthM?: number }).lengthM === 10
    && [undefined, '10m', NaN].every(lengthM => { const n = normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: 30, massKg: 2, lengthM } }); return n !== null && !('lengthM' in n.parameters); }));

// 포물선 — 발사각 10°~80° × 속력 3 × 시각 5 × 폭 2. 시간 슬라이더 위치마다 라벨이 화살표·공·서로를 피해야 한다
{
    let bad = 0, total = 0, unstable = 0;
    const fails: string[] = [];
    for (const narrow of [false, true]) for (let deg = 10; deg <= 80; deg += 5) for (const speed of [5, 20, 40, 120]) {
        const vbs = new Set<string>();
        for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
            total++;
            const sc = projectileScene({ launchDeg: deg, speed }, { frac, narrow });
            vbs.add(JSON.stringify(sc.viewBox));
            const why: string[] = [];
            sc.labels.forEach((l, i) => {
                if (!inside(l.rect, sc.viewBox)) why.push(`${l.text} 잘림`);
                if (overlaps(l.rect, sc.ballRect) && l.id !== 'v0' && l.id !== 'theta') why.push(`${l.text}↔공`);
                sc.labels.slice(i + 1).forEach(m => { if (overlaps(l.rect, m.rect)) why.push(`${l.text}↔${m.text}`); });
                sc.arrows.forEach(a => { if (hitsSegment(l.rect, a.from, a.to)) why.push(`${l.text}↔${a.id} 화살표`); });
            });
            if (why.length) { bad++; if (fails.length < 12) fails.push(`${narrow ? '모바일' : 'PC'} ${deg}° ${speed}m/s t=${frac}: ${why.join(', ')}`); }
        }
        if (vbs.size !== 1) unstable++;
    }
    fails.forEach(f => console.log('🔴', f));
    ok(`포물선 라벨 겹침·잘림 — ${total}개 장면`, bad === 0, `${bad}개`);
    ok('포물선 viewBox 는 시간 슬라이더와 무관', unstable === 0, `${unstable}개 조건에서 흔들림`);
}

// 충돌 — 운동량 보존은 모든 종류, 운동에너지 보존은 탄성만
{
    const c = collision({ m1: 2, v1: 3, m2: 1, v2: 0, kind: 'perfectly_inelastic' });
    ok('2kg·3m/s → 정지 1kg 완전비탄성 = 함께 2 m/s', c.merged && near(c.u1, 2, 1e-9) && near(c.u2, 2, 1e-9) && near(c.keLoss, 3, 1e-9));
    const el = collision({ m1: 1, v1: 4, m2: 1, v2: 0, kind: 'elastic' });
    ok('같은 질량 탄성 — 속도 교환', near(el.u1, 0, 1e-9) && near(el.u2, 4, 1e-9) && near(el.keLoss, 0, 1e-9));
    let bad = 0;
    for (const kind of ['elastic', 'inelastic', 'perfectly_inelastic'] as const) for (const [m1, v1, m2, v2] of [[2, 3, 1, 0], [1, 5, 4, -2], [10, 1, 0.5, -8], [3, -1, 2, -4]]) {
        const r = collision({ m1, v1, m2, v2, kind, e: 0.4 });
        if (!near(r.pBefore, r.pAfter, 1e-9) || r.keLoss < -1e-9 || (kind === 'elastic' && !near(r.keLoss, 0, 1e-9)) || r.u1 > r.u2 + 1e-9) bad++;
    }
    ok('운동량 보존 · 에너지 증가 없음 · 충돌 후 1 이 2 를 통과하지 않음 — 12 조합', bad === 0, `${bad}개`);
    const miss = collision({ m1: 1, v1: 1, m2: 1, v2: 3, kind: 'elastic' });
    ok('서로 멀어지면 충돌 없음 — 속도 그대로', !miss.collides && miss.u1 === 1 && miss.u2 === 3);

    let lb = 0, lt = 0;
    const fails: string[] = [];
    for (const narrow of [false, true]) for (const kind of ['elastic', 'inelastic', 'perfectly_inelastic'] as const)
        for (const m1 of [0.5, 2, 20]) for (const m2 of [0.5, 2, 20]) for (const [v1, v2] of [[3, 0], [5, -5], [20, -1], [-1, -6], [1, 3], [0.05, 0]]) {
            lt++;
            const sc = collisionScene({ m1, v1, m2, v2, kind, e: 0.5 }, { narrow, rowBefore: '충돌 전', rowAfter: '충돌 후', rowMotion: '움직임 (t = 0 에 충돌)', still: '정지' });
            const why: string[] = [];
            sc.labels.forEach((l, i) => {
                if (!inside(l.rect, sc.viewBox)) why.push(`${l.text} 잘림`);
                sc.labels.slice(i + 1).forEach(m => { if (overlaps(l.rect, m.rect)) why.push(`${l.text}↔${m.text}`); });
                sc.balls.forEach(b => { if (overlaps(l.rect, { x: b.c.x - b.r, y: b.c.y - b.r, w: b.r * 2, h: b.r * 2 })) why.push(`${l.text}↔${b.id}`); });
                sc.arrows.forEach(a => { if (hitsSegment(l.rect, a.from, a.to)) why.push(`${l.text}↔${a.id} 화살표`); });
            });
            sc.arrows.forEach(a => sc.balls.filter(b => b.id !== a.id && b.c.y === a.from.y).forEach(b => {
                if (hitsSegment({ x: b.c.x - b.r, y: b.c.y - b.r, w: b.r * 2, h: b.r * 2 }, a.from, a.to)) why.push(`${a.id} 화살표↔${b.id}`);
            }));
            if (why.length) { lb++; if (fails.length < 12) fails.push(`${narrow ? '모바일' : 'PC'} ${kind} m ${m1}/${m2} v ${v1}/${v2}: ${why.join(', ')}`); }
        }
    fails.forEach(f => console.log('🔴', f));
    ok(`충돌 라벨 겹침·잘림 — ${lt}개 장면`, lb === 0, `${lb}개`);

    // 재생 — 화면에서 잰 속도가 계산된 속도와 같은 배율인지, 두 공이 겹치거나 줄 밖으로 나가지 않는지
    let mt = 0;
    const mf: string[] = [];
    for (const narrow of [false, true]) for (const kind of ['elastic', 'inelastic', 'perfectly_inelastic'] as const)
        for (const m1 of [0.5, 2, 20]) for (const m2 of [0.5, 2, 20]) for (const [v1, v2] of [[3, 0], [5, -5], [20, -1], [-1, -6], [20, 19], [0.05, 0]]) {
            const p = { m1, v1, m2, v2, kind, e: 0.5 }, r = collision(p);
            const S = (frac: number) => collisionScene(p, { narrow, rowBefore: '충돌 전', rowAfter: '충돌 후', rowMotion: '움직임 (t = 0 에 충돌)', still: '정지', frac });
            const why = new Set<string>(), base = S(0), k = base.lane.pxPerM!;
            for (const f of [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]) {
                mt++;
                const sc = S(f), [a, b] = sc.lane.balls, gap = b.c.x - b.r - (a.c.x + a.r);
                if (gap < -1e-6) why.add('겹침');
                if ((f === 0.5 || (r.merged && f > 0.5)) && Math.abs(gap) > 1e-6) why.add('맞닿지 않음');
                if (a.c.x - a.r < sc.lane.x0 - 1e-6 || b.c.x + b.r > sc.lane.x1 + 1e-6) why.add('줄 밖');
                if (JSON.stringify(sc.viewBox) !== JSON.stringify(base.viewBox) || sc.lane.pxPerM !== k || sc.lane.hitX !== base.lane.hitX) why.add('배율 바뀜');
                sc.labels.forEach(l => sc.lane.balls.forEach(q => { if (overlaps(l.rect, { x: q.c.x - q.r, y: q.c.y - q.r, w: q.r * 2, h: q.r * 2 })) why.add(`${l.text}↔${q.id}`); }));
            }
            const v = (i: 0 | 1, f0: number, f1: number) => (S(f1).lane.balls[i].c.x - S(f0).lane.balls[i].c.x) / k / ((f1 - f0) * 2 * COLLISION_SPAN_S);
            [[v(0, 0.1, 0.4), v1], [v(1, 0.1, 0.4), v2], [v(0, 0.6, 0.9), r.u1], [v(1, 0.6, 0.9), r.u2]].forEach(([got, want], i) => { if (!near(got, want, 1e-6)) why.add(`속도${i} ${got} ≠ ${want}`); });
            if (why.size) mf.push(`${narrow ? '모바일' : 'PC'} ${kind} m ${m1}/${m2} v ${v1}/${v2}: ${[...why].join(', ')}`);
        }
    mf.slice(0, 12).forEach(f => console.log('🔴', f));
    ok(`충돌 재생 — 화면 속도 = 계산 속도, t=0 에 맞닿음, 겹침·이탈·배율 변화 없음(${mt}개 장면)`, mf.length === 0, `${mf.length}개`);
    const opt = { narrow: false, rowBefore: '충돌 전', rowAfter: '충돌 후', rowMotion: '움직임', still: '정지' };
    const hit = collisionScene({ m1: 1, v1: 3, m2: 1, v2: 1, kind: 'elastic' }, opt), noHit = collisionScene({ m1: 1, v1: 1, m2: 1, v2: 3, kind: 'elastic' }, opt);
    ok('부딪히지 않으면 재생 없음, 카드 크기는 그대로', collisionMotion({ m1: 1, v1: 1, m2: 1, v2: 1, kind: 'elastic' }) === null && noHit.lane.now === null && JSON.stringify(hit.viewBox) === JSON.stringify(noHit.viewBox));
}

// 자유물체도 — 알짜힘, 평형 판정, 라벨 배치
{
    const float = freeBody([{ kind: 'gravity', angleDeg: 270, magnitudeN: 49.05 }, { kind: 'buoyancy', angleDeg: 90, magnitudeN: 49 }]);
    ok('물에 뜬 공(49.05 vs 49 N) — 반올림 차는 평형', float.balanced && float.known);
    const push = freeBody([{ kind: 'gravity', angleDeg: 270, magnitudeN: 10 }, { kind: 'normal', angleDeg: 90, magnitudeN: 10 }, { kind: 'applied', angleDeg: 0, magnitudeN: 5 }, { kind: 'friction', angleDeg: 180, magnitudeN: 2 }]);
    ok('수평으로 민 상자 — 알짜힘 3 N 오른쪽', !push.balanced && near(push.netMag!, 3, 1e-9) && near(push.netDeg!, 0, 1e-9));
    // 11-04 Gemini: 30° 경사면 물체를 free_body 로, 마찰을 150° 로 넣어 ΣF 11.88 N(실제 6.41 N 빗면 아래)
    const slope = fixFrictionDirection([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 120, magnitudeN: 16.99 }, { kind: 'friction', angleDeg: 150, magnitudeN: 3.4 }]);
    const sf = freeBody(slope);
    ok('경사면 마찰 150° → 빗면 위 30° 로, ΣF 6.41 N 빗면 아래(210°)', slope[2].angleDeg === 30 && near(sf.netMag!, 9.81 - 3.4, 0.01) && near(sf.netDeg!, -150, 0.5));
    const pushed = fixFrictionDirection([{ kind: 'gravity', angleDeg: 270, magnitudeN: 10 }, { kind: 'normal', angleDeg: 90, magnitudeN: 10 }, { kind: 'applied', angleDeg: 0, magnitudeN: 5 }, { kind: 'friction', angleDeg: 0, magnitudeN: 2 }]);
    ok('수평으로 민 상자 — 마찰을 미는 방향(0°)으로 넣어도 반대(180°)로', pushed[3].angleDeg === 180);
    const rest = fixFrictionDirection([{ kind: 'gravity', angleDeg: 270 }, { kind: 'normal', angleDeg: 90 }, { kind: 'friction', angleDeg: 170 }]);
    ok('면을 따라 미는 힘 없음 — 가까운 면 방향(180°)으로만', rest[2].angleDeg === 180);
    // 12-20 gpt-6-luna: 2kg 상자를 30° 위로 20N — 모델이 N 2.54(실제 9.62)를 써서 ΣF 가 바닥 속으로(−7.08)
    const pull = solveNormal([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 90 }, { kind: 'applied', angleDeg: 30, magnitudeN: 20 }]);
    const pf = freeBody(pull.forces);
    ok('수직항력 풀기: 30° 위로 20N → N 9.62, ΣF 17.32 N 수평(0°)', pull.normal === 'solved' && near(pull.forces[1].magnitudeN!, 9.62, 1e-9) && near(pf.netMag!, 17.32, 0.01) && near(pf.netDeg!, 0, 0.01));
    const hang = solveNormal([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 90 }, { kind: 'applied', angleDeg: 0, magnitudeN: 10 }, { kind: 'friction', angleDeg: 180, magnitudeN: 4 }]);
    ok('수직항력 풀기: 수평으로 당김 → N = mg(19.62)', near(hang.forces[1].magnitudeN!, 19.62, 1e-9));
    const lift = solveNormal([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 90 }, { kind: 'applied', angleDeg: 90, magnitudeN: 30 }, { kind: 'friction', angleDeg: 180, magnitudeN: 2 }]);
    ok('수직항력 풀기: 위로 30N(mg 19.62 보다 큼) → 면에서 떨어짐, 수직항력·마찰 뺌', lift.normal === 'lift_off' && lift.forces.every(f => f.kind !== 'normal' && f.kind !== 'friction') && lift.forces.length === 2);
    const slopeN = solveNormal([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 120 }]);
    ok('수직항력 풀기: 기운 면(법선 120°) → mg cos30° = 16.99', near(slopeN.forces[1].magnitudeN!, 19.62 * Math.cos(Math.PI / 6), 1e-9));
    const elev = solveNormal([{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 90, magnitudeN: 23.62 }]);
    ok('수직항력 풀기: N 을 준 경우(엘리베이터)는 그대로', elev.normal === undefined && elev.forces[1].magnitudeN === 23.62);
    ok('수직항력 풀기: 다른 힘 크기가 없으면 손대지 않음', solveNormal([{ kind: 'gravity', angleDeg: 270 }, { kind: 'normal', angleDeg: 90 }]).normal === undefined);
    ok('normalizePhysics 가 풀어 normal: solved 표시', (() => { const d = normalizePhysics({ type: 'free_body', parameters: { forces: [{ kind: 'gravity', angleDeg: 270, magnitudeN: 19.62 }, { kind: 'normal', angleDeg: 90 }, { kind: 'applied', angleDeg: 30, magnitudeN: 20 }] } }); return d?.type === 'free_body' && d.parameters.normal === 'solved' && near(d.parameters.forces[1].magnitudeN!, 9.62, 1e-9); })());
    ok('크기 일부 없음 — 알짜힘 내지 않음', freeBody([{ kind: 'gravity', angleDeg: 270, magnitudeN: 10 }, { kind: 'tension', angleDeg: 90 }]).net === null);

    // 각도 조합: 흔한 배치(상하·좌우·대각) + 같은 방향 중복 + 30° 간격 다수
    const sets: number[][] = [[270, 90], [270, 90, 0, 180], [270, 90, 0], [270, 120, 60], [270, 45, 135, 0, 180], [270, 270, 90], [0, 30, 60, 90, 120, 150, 180, 210],
        [270, 90, 180], [250, 110, 20], [270, 0], [90], [300, 60, 180, 270, 90, 0]];
    let bad = 0, total = 0;
    const fails: string[] = [];
    for (const narrow of [false, true]) for (const shape of ['circle', 'rectangle'] as const) for (const showNet of [false, true]) for (const mags of ['equal', 'mixed', 'none'] as const)
        for (const angles of sets) {
            total++;
            const forces = angles.map((a, i) => ({ kind: FORCE_KINDS[i % FORCE_KINDS.length], angleDeg: a,
                ...(mags === 'none' ? {} : { magnitudeN: mags === 'equal' ? 10 : [49, 30, 5, 12, 80, 2, 20, 9][i] }) }));
            const sc = freeBodyScene(forces, { narrow, shape, showNet });
            const why: string[] = [];
            sc.labels.forEach((l, i) => {
                if (!inside(l.rect, sc.viewBox)) why.push(`${l.text} 잘림`);
                if (overlaps(l.rect, sc.body)) why.push(`${l.text}↔물체`);
                sc.labels.slice(i + 1).forEach(m => { if (overlaps(l.rect, m.rect)) why.push(`${l.text}↔${m.text}`); });
                sc.arrows.forEach(a => { if (hitsSegment(l.rect, a.from, a.to)) why.push(`${l.text}↔${a.id}`); });
            });
            if (why.length) { bad++; if (fails.length < 12) fails.push(`${narrow ? '모바일' : 'PC'} ${shape} net=${showNet} ${mags} [${angles}]: ${why.join(', ')}`); }
        }
    fails.forEach(f => console.log('🔴', f));
    ok(`자유물체도 라벨 겹침·잘림 — ${total}개 장면`, bad === 0, `${bad}개`);
    const horiz = [{ kind: 'applied' as const, angleDeg: 0, magnitudeN: 10 }, { kind: 'friction' as const, angleDeg: 180, magnitudeN: 2 }];
    const off = freeBodyScene(horiz, { narrow: true, shape: 'rectangle', showNet: false }), on = freeBodyScene(horiz, { narrow: true, shape: 'rectangle', showNet: true });
    ok('알짜힘 표시를 켜고 꺼도 viewBox 그대로', JSON.stringify(off.viewBox) === JSON.stringify(on.viewBox));
    ok('가로 힘만 있으면 납작하게(세로/가로 < 0.6)', off.viewBox.h / off.viewBox.w < 0.6, `${(off.viewBox.h / off.viewBox.w).toFixed(2)}`);
}

// 형식 판정 — 옛 대화(forces 형식)는 canvas 로 남아야 한다
ok('forces 형식은 SVG 대상 아님', normalizePhysics({ type: 'inclined_plane', angle: 30, forces: [] }) === null);
ok('parameters 경사면 → 범위로 잘림', JSON.stringify(normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: 80, massKg: 0, mu: 2 } })?.parameters)
    === JSON.stringify({ angleDeg: 60, massKg: 0.1, mu: 1 }));
{
    const n = normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: 30, massKg: 100 } });
    ok('100kg 은 자르지 않는다(카드 mg = 981 N)', n?.type === 'inclined_plane' && n.parameters.massKg === 100);
}
ok('μ 없으면 마찰 없는 경사면', normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: 30, massKg: 2 } })?.parameters.hasOwnProperty('mu') === false);
ok('숫자 아닌 값은 null(canvas 로)', normalizePhysics({ type: 'inclined_plane', parameters: { angleDeg: '30도', massKg: 2 } }) === null);
ok('parameters 포물선', normalizePhysics({ type: 'projectile', parameters: { launchDeg: 45, speed: 20 } })?.type === 'projectile');
ok('충돌 parameters', normalizePhysics({ type: 'collision', parameters: { m1: 2, v1: 3, m2: 1, v2: 0, kind: 'perfectly_inelastic' } })?.type === 'collision');
ok('옛 충돌 before/after 형식은 canvas', normalizePhysics({ type: 'collision', before: [], after: [] }) === null);
ok('충돌 kind 모르면 canvas', normalizePhysics({ type: 'collision', parameters: { m1: 2, v1: 3, m2: 1, v2: 0, kind: 'sticky' } }) === null);
ok('옛 free_body(최상위 forces) 는 canvas', normalizePhysics({ type: 'free_body', forces: [{ label: '중력', angle: 270, magnitude: 1 }] }) === null);
ok('free_body parameters', normalizePhysics({ type: 'free_body', parameters: { forces: [{ kind: 'gravity', angleDeg: 270, magnitudeN: 49 }, { kind: 'buoyancy', angleDeg: 90 }] } })?.type === 'free_body');
ok('free_body kind 모르면 canvas', normalizePhysics({ type: 'free_body', parameters: { forces: [{ kind: 'magic', angleDeg: 90 }] } }) === null);
ok('free_body 각도 정규화(-90 → 270)', (normalizePhysics({ type: 'free_body', parameters: { forces: [{ kind: 'gravity', angleDeg: -90 }] } }) as { parameters: { forces: { angleDeg: number }[] } } | null)?.parameters.forces[0].angleDeg === 270);


// ── 포물선 재생 시각 — 0 에서 시작·착지(1)에서 멈춤·긴 비행은 배속 ──
ok('재생: 시작은 0', playFrac(0, 2) === 0);
ok('재생: 실제 시간 그대로(T 2 s 의 1 s = 절반)', Math.abs(playFrac(1000, 2) - 0.5) < 1e-9);
ok('재생: 착지 뒤엔 1 에서 멈춤', playFrac(5000, 2) === 1 && playFrac(1e9, 2) === 1);
ok(`재생: 긴 비행은 ${PLAY_MAX_MS / 1000} s 안에 끝(T 20 s)`, playDurationMs(20) === PLAY_MAX_MS && playFrac(PLAY_MAX_MS, 20) === 1 && playFrac(PLAY_MAX_MS / 2, 20) === 0.5);
ok('재생: 이어서 재생은 멈춘 자리부터', Math.abs(playFrac(500, 2, 0.4) - 0.65) < 1e-9);
ok('재생: T 0·음수 경과는 안전(1·시작점)', playFrac(100, 0) === 1 && playFrac(-50, 2, 0.3) === 0.3);
ok('시계: 배속 2 면 절반 시간에 끝', clockAt(500, { durationMs: 1000, speed: 2 }) === 1 && Math.abs(clockAt(250, { durationMs: 1000, speed: 2 }) - 0.5) < 1e-9);
ok('시계: 반복이면 끝에서 처음으로(1.25 → 0.25)', Math.abs(clockAt(1250, { durationMs: 1000, loop: true }) - 0.25) < 1e-9);
ok('시계: 반복 없으면 1 에서 멈춤', clockAt(1250, { durationMs: 1000 }) === 1);

console.log(`\n✅ 통과 · 실패 ${fail}`);
if (fail) process.exit(1);
