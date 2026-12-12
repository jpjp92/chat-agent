// 고분자 반복 단위 — SMILES 양 끝 연결점을 `*` 로 쓴 것(`*CC*`). 카드는 `*` 자리에 괄호를 긋고 n 을 붙인다(PLAN_POLYMER_REPEAT_UNIT_261212).
// 고분자 판정을 별도 필드 대신 SMILES 로 하는 이유: 모델이 플래그를 빠뜨려도 동작한다.

type P = { x: number; y: number };

/** `*` 가 정확히 2개면 반복 단위. 1개·3개 이상은 일반 분자로(괄호 없이) */
export const isRepeatUnit = (smiles: string): boolean => (smiles.match(/\*/g) ?? []).length === 2;

/**
 * 이웃 원자 n → 연결점 s 결합 위의 괄호. 결합을 가로지르는 수직선 + 안쪽(n 쪽)으로 꺾인 짧은 갈고리.
 * 결합의 55% 지점 — 결합이 괄호 밖으로 조금 나와 교과서 모양이 된다.
 * `low` 는 화면 아래쪽(y 큰) 끝 — n 글자를 그 옆에 둔다.
 */
export function bracketAt(n: P, s: P, half = 14, hook = 5): { path: string; low: P; out: P } | null {
    const dx = s.x - n.x, dy = s.y - n.y;
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) return null;
    const d = { x: dx / len, y: dy / len };
    const u = { x: -d.y, y: d.x };
    const p = { x: n.x + dx * 0.55, y: n.y + dy * 0.55 };
    const a = { x: p.x + u.x * half, y: p.y + u.y * half };
    const b = { x: p.x - u.x * half, y: p.y - u.y * half };
    const f = (v: number) => Math.round(v * 10) / 10;
    const path = `M${f(a.x - d.x * hook)},${f(a.y - d.y * hook)} L${f(a.x)},${f(a.y)} L${f(b.x)},${f(b.y)} L${f(b.x - d.x * hook)},${f(b.y - d.y * hook)}`;
    return { path, low: a.y >= b.y ? a : b, out: d };
}

type BracketMode = 'bond' | 'wrap';

/**
 * 괄호 방식 고르기 — 두 연결 결합이 바깥 가로(수평에서 60° 이내, 왼쪽 `*` 는 왼쪽·오른쪽 `*` 는 오른쪽)를 향하면
 * 결합 위 괄호(교과서 표기, 이어지는 원자가 보임), 아니면 그림 전체를 감싼다 — smiles-drawer 는 `*` 를 곁가지처럼 놓아
 * 원자가 많이 붙은 탄소(테플론·나일론 카보닐)에선 아래로 꺾여 괄호가 아래를 향했다.
 */
export function chooseBracketMode(stars: { pos: P; out: P }[]): BracketMode {
    if (stars.length !== 2) return 'wrap';
    const [l, r] = [...stars].sort((a, b) => a.pos.x - b.pos.x);
    return l.out.x <= -0.5 && r.out.x >= 0.5 ? 'bond' : 'wrap';
}

/** 그림 전체를 감싸는 큰 괄호 두 개. box 는 원자 좌표 범위 — 원소 글자 몫으로 가로 여백을 더 둔다 */
export function wrapBrackets(box: { minX: number; minY: number; maxX: number; maxY: number }, padX = 14, padY = 10, hook = 6): { left: string; right: string; low: P } {
    const f = (v: number) => Math.round(v * 10) / 10;
    const x0 = box.minX - padX, x1 = box.maxX + padX, y0 = box.minY - padY, y1 = box.maxY + padY;
    return {
        left: `M${f(x0 + hook)},${f(y0)} L${f(x0)},${f(y0)} L${f(x0)},${f(y1)} L${f(x0 + hook)},${f(y1)}`,
        right: `M${f(x1 - hook)},${f(y0)} L${f(x1)},${f(y0)} L${f(x1)},${f(y1)} L${f(x1 - hook)},${f(y1)}`,
        low: { x: x1, y: y1 },
    };
}
