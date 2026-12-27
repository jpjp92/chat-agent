/**
 * 물리 도해 계산 — 그림 좌표는 전부 여기서 나온다. 렌더러는 그리기만 한다.
 * LLM 이 만든 시안 5개 중 4개가 경사면 벡터 방향을 틀렸다(DEV 로그) — 방향은 LLM 이 아니라 이 함수가 정한다.
 * 좌표: 물리 좌표(x 오른쪽, y 위). 화면 변환은 렌더러에서 y 만 뒤집는다.
 */
export const G = 9.81;
export type Vec = { x: number; y: number };
const v = (x: number, y: number): Vec => ({ x, y });
const rad = (d: number) => (d * Math.PI) / 180;

export interface InclineParams { angleDeg: number; massKg: number; mu?: number }
interface InclineResult {
    /** 단위 벡터 — 경사 위쪽, 면 바깥 법선 */
    upSlope: Vec; normal: Vec;
    weight: number; normalForce: number; parallel: number; perpendicular: number;
    friction: number; moves: boolean; accel: number;
    /** 힘 벡터(N) — 실제 힘과 중력 분해 성분 */
    forces: { id: 'weight' | 'normal' | 'friction'; vec: Vec; mag: number }[];
    components: { id: 'parallel' | 'perpendicular'; vec: Vec; mag: number }[];
}

/** 오른쪽이 높은 경사면. 마찰은 μs=μk 로 단순화(정지면 필요한 만큼, 미끄러지면 μN). */
export const incline = ({ angleDeg, massKg, mu = 0 }: InclineParams): InclineResult => {
    const t = rad(angleDeg);
    const upSlope = v(Math.cos(t), Math.sin(t));
    const normal = v(-Math.sin(t), Math.cos(t));
    const weight = massKg * G, normalForce = weight * Math.cos(t), parallel = weight * Math.sin(t);
    const fMax = mu * normalForce, moves = parallel > fMax + 1e-9;
    const friction = moves ? fMax : parallel;
    const accel = moves ? (parallel - fMax) / massKg : 0;
    const scale = (u: Vec, k: number) => v(u.x * k, u.y * k);
    return {
        upSlope, normal, weight, normalForce, parallel, perpendicular: normalForce, friction, moves, accel,
        forces: [
            { id: 'weight', vec: v(0, -weight), mag: weight },
            { id: 'normal', vec: scale(normal, normalForce), mag: normalForce },
            ...(friction > 1e-9 ? [{ id: 'friction' as const, vec: scale(upSlope, friction), mag: friction }] : []),
        ],
        components: [
            { id: 'parallel', vec: scale(upSlope, -parallel), mag: parallel },
            { id: 'perpendicular', vec: scale(normal, -normalForce), mag: normalForce },
        ],
    };
};

/** 문제에 거리가 없을 때 재생이 쓰는 미끄러지는 거리(m) — 카드가 이 값을 밝힌다 */
export const SLIDE_DEFAULT_M = 5;
/** 경사 위에서 가만히 놓은 물체 — s = ½at². 정지 마찰이 버티면 null(움직이지 않는다) */
export const inclineSlide = (accel: number, lengthM = SLIDE_DEFAULT_M) => {
    if (accel <= 0) return null;
    const T = Math.sqrt((2 * lengthM) / accel);
    const at = (time: number) => {
        const t = Math.max(0, Math.min(T, time));
        return { t, s: 0.5 * accel * t * t, v: accel * t };
    };
    return { T, at };
};

export interface ProjectileParams { launchDeg: number; speed: number }
export const projectile = ({ launchDeg, speed }: ProjectileParams) => {
    const t = rad(launchDeg), vx = speed * Math.cos(t), vy = speed * Math.sin(t);
    const T = (2 * vy) / G, R = vx * T, H = (vy * vy) / (2 * G);
    const at = (time: number) => {
        const tt = Math.max(0, Math.min(T, time));
        return { t: tt, pos: v(vx * tt, vy * tt - 0.5 * G * tt * tt), vel: v(vx, vy - G * tt) };
    };
    return { vx, vy, T, R, H, at };
};

export type CollisionKind = 'elastic' | 'inelastic' | 'perfectly_inelastic';
export interface CollisionParams { m1: number; v1: number; m2: number; v2: number; kind: CollisionKind; e?: number }
/**
 * 1차원 충돌 — 1 이 왼쪽, 오른쪽(+)이 양의 방향. 반발계수 e 로 세 종류를 한 식에 둔다(탄성 1, 완전비탄성 0).
 * LLM 이 충돌 후 속도를 직접 쓰던 canvas 형식은 계산이 틀려도 그대로 그려졌다 — 여기서 계산한다.
 */
export const collision = ({ m1, v1, m2, v2, kind, e: eIn }: CollisionParams) => {
    const e = kind === 'elastic' ? 1 : kind === 'perfectly_inelastic' ? 0 : Math.min(1, Math.max(0, eIn ?? 0.5));
    // 서로 다가가지 않으면 부딪히지 않는다
    const collides = v1 > v2;
    const M = m1 + m2, P = m1 * v1 + m2 * v2;
    const u1 = collides ? (P + m2 * e * (v2 - v1)) / M : v1;
    const u2 = collides ? (P + m1 * e * (v1 - v2)) / M : v2;
    const ke = (a: number, b: number) => 0.5 * m1 * a * a + 0.5 * m2 * b * b;
    const keBefore = ke(v1, v2), keAfter = ke(u1, u2);
    return { e, collides, merged: collides && e === 0, u1, u2, pBefore: P, pAfter: m1 * u1 + m2 * u2, keBefore, keAfter, keLoss: keBefore - keAfter };
};

/** 재생이 보여 주는 구간 — 충돌 전·후 각각 이 시간(초). 문제에는 두 물체 사이 거리가 없어서, 거리를 지어내지 않고 시간을 정한다 */
export const COLLISION_SPAN_S = 1;
/** 부딪힌 순간(t = 0)의 자리에서 각 물체가 옮겨 간 거리(m)와 그 순간 속도. 부딪히지 않으면 null */
export const collisionMotion = (p: CollisionParams) => {
    const r = collision(p);
    if (!r.collides) return null;
    const at = (time: number) => {
        const t = Math.max(-COLLISION_SPAN_S, Math.min(COLLISION_SPAN_S, time));
        const [w1, w2] = t < 0 ? [p.v1, p.v2] : [r.u1, r.u2];
        return { t, s1: w1 * t, s2: w2 * t, w1, w2 };
    };
    return { at };
};

export const FORCE_KINDS = ['gravity', 'normal', 'friction', 'tension', 'buoyancy', 'drag', 'applied', 'spring', 'other'] as const;
export type ForceKind = typeof FORCE_KINDS[number];
export interface BodyForce { kind: ForceKind; angleDeg: number; magnitudeN?: number; label?: string }
/**
 * 자유물체도 — 각도는 물리 관례(0 = 오른쪽, 90 = 위). 크기가 전부 있을 때만 알짜힘을 낸다:
 * 일부만 있으면 나머지를 0 으로 볼 수도, 같다고 볼 수도 없다.
 */
export const freeBody = (forces: BodyForce[]) => {
    const vecs = forces.map(f => {
        const t = rad(f.angleDeg), m = f.magnitudeN ?? 1;
        return v(m * Math.cos(t), m * Math.sin(t));
    });
    const known = forces.length > 0 && forces.every(f => f.magnitudeN !== undefined);
    const net = known ? vecs.reduce((a, b) => v(a.x + b.x, a.y + b.y), v(0, 0)) : null;
    const netMag = net ? Math.hypot(net.x, net.y) : null;
    // 크기 합의 0.5% 미만이면 평형으로 본다 — LLM 이 49.05 와 49 를 섞어 쓰는 반올림을 흡수
    const scale = forces.reduce((s, f) => s + (f.magnitudeN ?? 0), 0);
    const balanced = netMag !== null && netMag <= Math.max(1e-9, scale * 0.005);
    const netDeg = net && !balanced ? (Math.atan2(net.y, net.x) * 180) / Math.PI : null;
    return { vecs, known, net, netMag, netDeg, balanced };
};

/**
 * 수직항력 풀기 — 면에 수직으로 가속하지 않으면 N 은 다른 힘의 법선 성분과 맞선다(N = −Σ 다른 힘 · n̂).
 * 모델이 이 값을 직접 쓰면 틀렸다(12-20 gpt-6-luna: 2kg·30° 위로 20N 에서 N 2.54, 실제 9.62 → 알짜힘이 바닥 속으로).
 * 그래서 N 크기만 비워 보내면 여기서 계산한다. N 을 준 경우(엘리베이터처럼 면에 수직으로 가속)는 그대로 둔다.
 * 계산값이 0 이하면 다른 힘이 물체를 면에서 떼어 낸 것 — 접촉이 없으니 수직항력·마찰을 뺀다.
 */
export const solveNormal = (forces: BodyForce[]): { forces: BodyForce[]; normal?: 'solved' | 'lift_off' } => {
    const normals = forces.filter(f => f.kind === 'normal');
    if (normals.length !== 1 || normals[0].magnitudeN !== undefined) return { forces };
    const n = normals[0], others = forces.filter(f => f !== n);
    if (!others.length || others.some(f => f.magnitudeN === undefined)) return { forces };
    const nx = Math.cos(rad(n.angleDeg)), ny = Math.sin(rad(n.angleDeg));
    const along = others.reduce((s, f) => s + f.magnitudeN! * (Math.cos(rad(f.angleDeg)) * nx + Math.sin(rad(f.angleDeg)) * ny), 0);
    if (-along <= 1e-9) return { forces: others.filter(f => f.kind !== 'friction'), normal: 'lift_off' };
    return { forces: forces.map(f => (f === n ? { ...f, magnitudeN: -along } : f)), normal: 'solved' };
};

/**
 * 마찰 방향 바로잡기 — 마찰은 접촉면을 따라(수직항력에 수직), 다른 힘이 면을 따라 미는 쪽의 반대로 작용한다.
 * 자유물체도는 각도를 LLM 이 정하는데, 경사면 물체의 마찰을 수직항력과 수직이 아닌 방향으로 넣어(11-04 Gemini, 150°)
 * 알짜힘이 11.88 N(실제 6.41 N)으로 나왔다. 면을 따라 미는 힘이 없으면(정지·평형) 주어진 각에 가까운 면 방향으로만 맞춘다.
 */
export const fixFrictionDirection = (forces: BodyForce[]): BodyForce[] => {
    const normal = forces.find(f => f.kind === 'normal');
    if (!normal) return forces;
    const tan = [(normal.angleDeg + 270) % 360, (normal.angleDeg + 90) % 360];
    const ux = Math.cos(rad(tan[0])), uy = Math.sin(rad(tan[0]));
    // 마찰 외 힘들이 면 방향(tan[0])으로 미는 성분 — 크기가 없으면 1 로 본다(방향만 필요)
    const push = forces.filter(f => f.kind !== 'friction').reduce((s, f) => {
        const m = f.magnitudeN ?? 1, t = rad(f.angleDeg);
        return s + m * (Math.cos(t) * ux + Math.sin(t) * uy);
    }, 0);
    const diff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    return forces.map(f => {
        if (f.kind !== 'friction') return f;
        const angleDeg = Math.abs(push) > 1e-6 ? (push > 0 ? tan[1] : tan[0]) : (diff(f.angleDeg, tan[0]) <= diff(f.angleDeg, tan[1]) ? tan[0] : tan[1]);
        return { ...f, angleDeg };
    });
};
