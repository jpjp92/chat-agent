/**
 * 수학 영역별 정답률 문항 24(PLAN_MATH_COVERAGE_261227 §4) — `MATH_CASES=ACC- probe-mathplot.mts` 가 쓴다.
 * 정답은 공식을 옮겨 적지 않고 되도록 직접 세거나(전수·반복) 수치로 구한다 — 정답표가 틀리면 모델 채점도 틀린다.
 * 정답만 보기(무료): `npx tsx tests/manual/math-accuracy-cases.mts`
 */
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const sum = (v: number[]) => v.reduce((s, x) => s + x, 0);
const f = (x: number) => String(Number(x.toFixed(4)));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
/** 조건을 만족하는 구간의 양 끝을 격자로 찾는다 */
const span = (ok: (x: number) => boolean) => { const v = range(-20000, 20000).map(i => i / 1000).filter(ok); return `${f(v[0])} ~ ${f(v.at(-1)!)} (격자 0.001)`; };

const rec = range(2, 7).reduce(a => 3 * a - 1, 2);
const cosAB = (() => { const a = [2, -1, 3], b = [1, 4, -2], dot = (p: number[], q: number[]) => sum(p.map((x, i) => x * q[i])); return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b)); })();
const det = ((m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))([[2, -1, 3], [4, 0, 5], [-2, 7, 1]]);
const evens = range(100, 555).filter(n => { const d = [...String(n)].map(Number); return n % 2 === 0 && d.every(x => x <= 5) && new Set(d).size === 3; }).length;
const picks = range(0, 511).filter(m => { const b = range(0, 8).filter(i => m >> i & 1); return b.length === 4 && b.filter(i => i >= 5).length >= 2; }).length;
// 활꼴: 반지름 6 인 원에서 중심에서 거리 3 인 현의 바깥쪽 — 띠를 잘라 더한다
const segment = sum(range(0, 299999).map(i => 2 * Math.sqrt(36 - (3 + (i + .5) * 1e-5) ** 2) * 1e-5));
const frac = (() => { const n = 3 * 18 * 2 + 3 * 4 * 11, d = 4 * 11 * 2, g = gcd(n, d); return `${n / g}/${d / g}=${f(n / d)}`; })();
const data = [3, 7, 7, 8, 12, 15, 18], mean = sum(data) / data.length, variance = sum(data.map(x => (x - mean) ** 2)) / data.length;

export const ACCURACY_CASES: { id: string; q: string; answer: string }[] = [
    { id: 'ACC-SEQ1', q: '첫째항이 7이고 공차가 −3인 등차수열의 첫째항부터 제25항까지의 합을 구해줘', answer: f(sum(range(0, 24).map(i => 7 - 3 * i))) },
    { id: 'ACC-SEQ2', q: 'a₁ = 2, aₙ₊₁ = 3aₙ − 1 로 정의된 수열에서 a₇ 을 구해줘', answer: f(rec) },
    { id: 'ACC-SEQ3', q: 'k가 1부터 20까지일 때 1/(k(k+2)) 의 합을 구해줘', answer: `325/462=${f(sum(range(1, 20).map(k => 1 / (k * (k + 2)))))}` },
    { id: 'ACC-VEC1', q: '점 (4, −1)과 직선 3x − 4y + 5 = 0 사이의 거리를 구해줘', answer: f(range(-10000, 10000).map(i => i / 1000).reduce((m, x) => Math.min(m, Math.hypot(x - 4, (3 * x + 5) / 4 + 1)), Infinity)) },
    { id: 'ACC-VEC2', q: '벡터 a = (2, −1, 3), b = (1, 4, −2) 가 이루는 각의 코사인 값을 구해줘', answer: `−4√6/21=${f(cosAB)}` },
    { id: 'ACC-VEC3', q: '행렬 [[2, −1, 3], [4, 0, 5], [−2, 7, 1]] 의 행렬식을 구해줘', answer: f(det) },
    { id: 'ACC-CNT1', q: '숫자 0, 1, 2, 3, 4, 5 중에서 서로 다른 3개를 골라 만들 수 있는 세 자리 짝수는 몇 개야?', answer: f(evens) },
    { id: 'ACC-CNT2', q: '남학생 5명과 여학생 4명 중에서 4명을 뽑을 때 여학생이 2명 이상 포함되는 경우의 수는?', answer: f(picks) },
    { id: 'ACC-CNT3', q: '기계 A가 전체 제품의 60%, B가 40%를 만들고 불량률은 각각 2%, 5%야. 고른 제품이 불량품일 때 B가 만들었을 확률은?', answer: `5/8=${f(.4 * .05 / (.6 * .02 + .4 * .05))}` },
    { id: 'ACC-FIG1', q: '세 변의 길이가 7, 8, 9인 삼각형의 넓이를 구해줘', answer: `12√5=${f((() => { const x = (49 + 64 - 81) / 16; return 8 * Math.sqrt(49 - x * x) / 2; })())}` },
    { id: 'ACC-FIG2', q: '반지름이 6인 원에서 중심각이 120°인 부채꼴과 그 현으로 둘러싸인 활꼴의 넓이를 구해줘', answer: `12π−9√3=${f(segment)}` },
    { id: 'ACC-FIG3', q: '밑면의 반지름이 5, 모선의 길이가 13인 원뿔의 부피와 겉넓이를 구해줘', answer: `부피 ${f(25 * Math.sqrt(169 - 25) / 3)}π · 겉넓이 ${25 + 5 * 13}π` },
    { id: 'ACC-NUM1', q: '3/4 ÷ (5/6 − 2/9) + 1과 1/2 을 계산해줘', answer: `${frac} (검산 ${f(.75 / (5 / 6 - 2 / 9) + 1.5)})` },
    { id: 'ACC-NUM2', q: '부등식 |2x − 3| < x + 4 를 풀어줘', answer: `−1/3<x<7 · ${span(x => Math.abs(2 * x - 3) < x + 4)}` },
    { id: 'ACC-NUM3', q: '분수부등식 (x − 1)/(x + 3) ≥ 2 를 풀어줘', answer: `−7≤x<−3 · ${span(x => x !== -3 && (x - 1) / (x + 3) >= 2)}` },
    { id: 'ACC-WRD1', q: '8% 소금물 300g에 15% 소금물을 섞어 12% 소금물을 만들려면 15% 소금물이 몇 g 필요해?', answer: `${range(1, 2000).find(x => Math.abs((24 + .15 * x) / (300 + x) - .12) < 1e-9)}g` },
    { id: 'ACC-WRD2', q: '어떤 일을 A는 12일, B는 18일 만에 끝낸다. A가 혼자 4일 일한 뒤 둘이 함께 나머지를 하면 함께 며칠을 더 일해야 해?', answer: `24/5=${f((1 - 4 / 12) / (1 / 12 + 1 / 18))}일` },
    { id: 'ACC-WRD3', q: '길이가 180m인 열차가 시속 90km로 달려 길이 1245m인 터널을 완전히 통과하는 데 몇 초 걸려?', answer: `${f((1245 + 180) / (90 / 3.6))}초` },
    { id: 'ACC-STA1', q: '자료 3, 7, 7, 8, 12, 15, 18 의 모분산과 모표준편차를 구해줘', answer: `평균 ${f(mean)} · 164/7=${f(variance)} · ${f(Math.sqrt(variance))}` },
    { id: 'ACC-STA2', q: '모표준편차가 6인 정규분포를 따르는 모집단에서 크기 64인 표본의 평균이 52.3일 때 모평균의 95% 신뢰구간을 구해줘. P(|Z| ≤ 1.96) = 0.95 로 계산해', answer: `${f(52.3 - 1.96 * 6 / 8)} ~ ${f(52.3 + 1.96 * 6 / 8)}` },
    { id: 'ACC-STA3', q: '도수분포표가 0~10 3명, 10~20 7명, 20~30 12명, 30~40 8명일 때 계급값으로 평균을 구해줘', answer: `70/3=${f((5 * 3 + 15 * 7 + 25 * 12 + 35 * 8) / 30)}` },
    { id: 'ACC-PRF1', q: 'n²이 3의 배수이면 n도 3의 배수임을 대우를 이용해 증명해줘', answer: '증명 — n=3k±1 → n²=3m+1, 빠진 경우가 없는지 본다' },
    { id: 'ACC-PRF2', q: '1³ + 2³ + … + n³ = (n(n+1)/2)² 이 성립함을 수학적 귀납법으로 증명해줘', answer: '증명 — n=1, k→k+1 식 변형이 참인지 본다' },
    { id: 'ACC-PRF3', q: '학생 40명 중 수학을 좋아하는 학생이 25명, 영어를 좋아하는 학생이 22명, 둘 다 좋아하지 않는 학생이 5명이야. 수학만 좋아하는 학생은 몇 명이야?', answer: `${range(0, 22).filter(b => 25 + 22 - b + 5 === 40).map(b => 25 - b)}명(둘 다 12)` },
];

/** 분수를 정확히 더한다 — 소수로는 분모가 맞는지 볼 수 없다 */
const addFrac = (v: [number, number][]) => { const [n, d] = v.reduce(([a, b], [c, e]) => { const p = a * e + c * b, q = b * e, g = gcd(p, q); return [p / g, q / g]; }, [0, 1]); return `${n}/${d}=${f(n / d)}`; };
const days = (1 - 3 / 14) / (1 / 14 + 1 / 21), minutes = Math.round(days * 1440);

/** 분수 정리·단위 환산(§9 다음 제안) — 지시문이나 추론을 고칠 때 보지 않은 새 문항. ACC-SEQ3·ORD-6 과 함께 쓴다 */
export const FRACTION_CASES: { id: string; q: string; answer: string }[] = [
    { id: 'FRC-1', q: 'k가 1부터 12까지일 때 1/(k(k+3)) 의 합을 기약분수로 구해줘', answer: addFrac(range(1, 12).map(k => [1, k * (k + 3)])) },
    { id: 'FRC-2', q: '첫째항이 5이고 공비가 3/4인 등비수열의 첫째항부터 제6항까지의 합을 구해줘', answer: addFrac(range(0, 5).map(i => [5 * 3 ** i, 4 ** i])) },
    { id: 'FRC-3', q: '5/6 − 3/14 + 7/15 − 2/21 을 기약분수로 계산해줘', answer: addFrac([[5, 6], [-3, 14], [7, 15], [-2, 21]]) },
    { id: 'FRC-4', q: '어떤 일을 A는 14일, B는 21일 만에 끝낸다. A가 혼자 3일 일한 뒤 둘이 쉬지 않고 함께 하면 며칠 몇 시간 몇 분이 더 걸려? 하루는 24시간으로 계산해', answer: `${f(days)}일 = ${Math.floor(minutes / 1440)}일 ${Math.floor(minutes % 1440 / 60)}시간 ${minutes % 60}분` },
];

if (process.argv[1]?.endsWith('math-accuracy-cases.mts')) for (const c of [...ACCURACY_CASES, ...FRACTION_CASES]) console.log(`${c.id} | ${c.q} | ${c.answer}`);
