/**
 * 하디-바인베르크 — 한 유전자 두 대립유전자(A·a)의 유전자형 빈도와 관찰 수의 평형 검정.
 * 카드 숫자는 모두 여기서 나온다(LLM 이 p² 등을 틀리게 적어도 카드는 맞게).
 */
export interface Observed { AA: number; Aa: number; aa: number }
export interface HWParams { p: number; observed?: Observed }
interface HWFreqs { p: number; q: number; AA: number; Aa: number; aa: number }
interface HWTest { n: number; p: number; expected: Observed; chi2: number; pValue: number }

export const hwFreqs = (p: number): HWFreqs => {
    const q = 1 - p;
    return { p, q, AA: p * p, Aa: 2 * p * q, aa: q * q };
};

/** 열성 표현형 빈도(q²)에서 A 빈도 — 보인자 질문("1만 명 중 1명")의 출발점 */
export const pFromRecessive = (q2: number) => 1 - Math.sqrt(q2);

// 상보 오차함수 — Numerical Recipes erfcc(상대오차 < 1.2e-7). 자유도 1 χ² 의 p 값 = erfc(√(χ²/2))
export const erfc = (x: number) => {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
        + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
};

/** 관찰 수 → p̂·기대 수·χ²(자유도 1: 유전자형 3 − 1 − 추정한 p 1) */
export const hwTest = (o: Observed): HWTest => {
    const n = o.AA + o.Aa + o.aa;
    const p = (2 * o.AA + o.Aa) / (2 * n);
    const f = hwFreqs(p);
    const expected = { AA: f.AA * n, Aa: f.Aa * n, aa: f.aa * n };
    // 기대 0 인 칸(p 가 0 이나 1)은 관찰도 0 이라 기여 0
    const term = (obs: number, exp: number) => (exp > 0 ? (obs - exp) ** 2 / exp : 0);
    const chi2 = term(o.AA, expected.AA) + term(o.Aa, expected.Aa) + term(o.aa, expected.aa);
    return { n, p, expected, chi2, pValue: erfc(Math.sqrt(chi2 / 2)) };
};

/** 100칸 격자 — 최대 나머지로 반올림해 합이 정확히 cells(비율 막대와 격자가 어긋나지 않게) */
export const genotypeGrid = (f: Pick<HWFreqs, 'AA' | 'Aa' | 'aa'>, cells = 100): Observed => {
    const keys = ['AA', 'Aa', 'aa'] as const;
    const raw = keys.map(k => f[k] * cells);
    const out = raw.map(Math.floor);
    let left = cells - out.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) { if (left <= 0) break; out[i]++; left--; }
    return { AA: out[0], Aa: out[1], aa: out[2] };
};
