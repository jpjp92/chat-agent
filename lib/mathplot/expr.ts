/**
 * 수식 파서·평가기 — json:mathplot 의 `expr` 를 그리는 데만 쓴다(PLAN_MATHPLOT_261213 §4).
 * 모델이 준 문자열을 `eval`·`new Function` 없이, 허용한 연산자·함수·변수만으로 읽는다. 모르는 이름은 거부한다.
 * 모델이 흔히 쓰는 표기(`^`·`**`, `2x`·`2(x+1)` 암묵적 곱, `|x|`, `π`, `−`·`×`·`÷`)는 받아들인다 — 형식이 맞지 않아
 * 카드가 비는 것보다, 뜻이 하나로 정해지는 표기는 읽는 쪽이 낫다.
 */

export type Node =
    | { k: 'num'; v: number }
    | { k: 'var'; name: string }
    | { k: 'neg'; a: Node }
    | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }
    | { k: 'call'; fn: string; args: Node[] };

export class MathExprError extends Error {}

/** 상한 — 모델 출력이 길게 새거나 깊게 중첩돼도 계산량이 묶이게 */
export const EXPR_LIMITS = { chars: 200, depth: 32, nodes: 200 } as const;

const FN1: Record<string, (x: number) => number> = {
    abs: Math.abs, sqrt: Math.sqrt, cbrt: Math.cbrt, exp: Math.exp,
    ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2,
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x), cot: (x) => 1 / Math.tan(x),
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
};
const FN2: Record<string, (a: number, b: number) => number> = {
    min: Math.min, max: Math.max, pow: Math.pow,
    // log(b, x) 는 밑 b — 교과서의 log_b x
    logb: (b, x) => Math.log(x) / Math.log(b),
};
/** 정규분포 확률밀도 normpdf(x[, 평균, 표준편차]) — 모델이 긴 지수식을 직접 쓰다 틀리지 않게(§9) */
const normpdf = (x: number, mu = 0, sigma = 1) => (sigma > 0 ? Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI)) : NaN);
const CONST: Record<string, number> = { pi: Math.PI, e: Math.E };

export const isFunctionName = (s: string) => s in FN1 || s in FN2 || s === 'normpdf';

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokenize(src: string): Tok[] {
    const s = src
        .replace(/[−–—]/g, '-').replace(/[×·⋅∙]/g, '*').replace(/÷/g, '/')
        .replace(/π/g, ' pi ').replace(/√/g, ' sqrt ')
        .replace(/²/g, '^2').replace(/³/g, '^3');
    const out: Tok[] = [];
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (/\s/.test(c)) { i++; continue; }
        if (/[0-9.]/.test(c)) {
            const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
            if (!m) throw new MathExprError(`숫자를 읽을 수 없음: ${s.slice(i, i + 8)}`);
            out.push({ t: 'num', v: Number(m[0]) });
            i += m[0].length;
            continue;
        }
        if (/[A-Za-z_]/.test(c)) {
            const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i))!;
            out.push({ t: 'id', v: m[0] });
            i += m[0].length;
            continue;
        }
        if (s.startsWith('**', i)) { out.push({ t: 'op', v: '^' }); i += 2; continue; }
        if ('+-*/^(),|'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
        throw new MathExprError(`쓸 수 없는 문자: ${c}`);
    }
    return out;
}

/**
 * 식을 읽어 AST 로. `vars` 에 없는 이름(함수·상수 제외)은 거부한다.
 * 문법: add := mul (±mul)* · mul := unary ((*|/|암묵) unary)* · unary := ±unary | pow · pow := atom (^ unary)? (오른쪽 결합, -x^2 = -(x^2))
 */
export function parseExpr(src: string, vars: readonly string[]): Node {
    if (typeof src !== 'string' || !src.trim()) throw new MathExprError('빈 식');
    if (src.length > EXPR_LIMITS.chars) throw new MathExprError(`식이 너무 김(${src.length}자)`);
    const toks = tokenize(src);
    const allowed = new Set(vars);
    let p = 0, nodes = 0, absDepth = 0;
    const peek = () => toks[p];
    const isOp = (v: string) => toks[p]?.t === 'op' && toks[p].v === v;
    const node = <T extends Node>(n: T): T => {
        if (++nodes > EXPR_LIMITS.nodes) throw new MathExprError('식이 너무 복잡함');
        return n;
    };
    const guard = (d: number) => { if (d > EXPR_LIMITS.depth) throw new MathExprError('괄호·중첩이 너무 깊음'); };

    // 다음 토큰이 곱해질 인자로 시작하는가(암묵적 곱). `|` 는 절댓값을 여는 중이 아닐 때만 — 닫는 `|` 와 헷갈린다
    const startsFactor = () => {
        const t = peek();
        if (!t) return false;
        if (t.t === 'num' || t.t === 'id') return true;
        if (t.t === 'op' && t.v === '(') return true;
        if (t.t === 'op' && t.v === '|') return absDepth === 0;
        return false;
    };

    function add(d: number): Node {
        guard(d);
        let a = mul(d + 1);
        while (isOp('+') || isOp('-')) {
            const op = (toks[p++] as { v: '+' | '-' }).v;
            a = node({ k: 'bin', op, a, b: mul(d + 1) });
        }
        return a;
    }
    function mul(d: number): Node {
        guard(d);
        let a = unary(d + 1);
        for (;;) {
            if (isOp('*') || isOp('/')) {
                const op = (toks[p++] as { v: '*' | '/' }).v;
                a = node({ k: 'bin', op, a, b: unary(d + 1) });
            } else if (startsFactor()) {
                a = node({ k: 'bin', op: '*', a, b: pow(d + 1) });
            } else return a;
        }
    }
    function unary(d: number): Node {
        guard(d);
        if (isOp('-')) { p++; return node({ k: 'neg', a: unary(d + 1) }); }
        if (isOp('+')) { p++; return unary(d + 1); }
        return pow(d + 1);
    }
    function pow(d: number): Node {
        guard(d);
        const base = atom(d + 1);
        if (isOp('^')) { p++; return node({ k: 'bin', op: '^', a: base, b: unary(d + 1) }); }
        return base;
    }
    function atom(d: number): Node {
        guard(d);
        const t = peek();
        if (!t) throw new MathExprError('식이 중간에 끝남');
        if (t.t === 'num') { p++; return node({ k: 'num', v: t.v }); }
        if (t.t === 'op' && t.v === '(') {
            p++;
            const e = add(d + 1);
            if (!isOp(')')) throw new MathExprError('닫는 괄호 없음');
            p++;
            return e;
        }
        if (t.t === 'op' && t.v === '|') {
            p++; absDepth++;
            const e = add(d + 1);
            absDepth--;
            if (!isOp('|')) throw new MathExprError('절댓값 기호가 닫히지 않음');
            p++;
            return node({ k: 'call', fn: 'abs', args: [e] });
        }
        if (t.t === 'id') {
            p++;
            const name = t.v;
            const lower = name.toLowerCase();
            if (isFunctionName(lower)) {
                if (isOp('(')) {
                    p++;
                    const args = [add(d + 1)];
                    while (isOp(',')) { p++; args.push(add(d + 1)); }
                    if (!isOp(')')) throw new MathExprError(`${name}( 가 닫히지 않음`);
                    p++;
                    // log(밑, 진수) → logb
                    const fn = lower === 'log' && args.length === 2 ? 'logb' : lower;
                    const fits = fn === 'normpdf' ? args.length === 1 || args.length === 3 : args.length === (fn in FN2 ? 2 : 1);
                    if (!fits) throw new MathExprError(`${name} 인자 수가 맞지 않음`);
                    return node({ k: 'call', fn, args });
                }
                // `sin x`, `sin^2 x` 같은 괄호 없는 표기 — 바로 뒤 인자 하나만 받는다(`sin 2x` 는 뜻이 갈려 받지 않음)
                if (lower in FN1) {
                    if (isOp('^')) {
                        p++;
                        const e = unary(d + 1);
                        return node({ k: 'bin', op: '^', a: node({ k: 'call', fn: lower, args: [pow(d + 1)] }), b: e });
                    }
                    return node({ k: 'call', fn: lower, args: [pow(d + 1)] });
                }
                throw new MathExprError(`${name} 다음에 괄호가 필요함`);
            }
            if (lower in CONST && !allowed.has(name)) return node({ k: 'num', v: CONST[lower] });
            if (allowed.has(name)) return node({ k: 'var', name });
            throw new MathExprError(`모르는 이름: ${name}`);
        }
        throw new MathExprError(`예상하지 못한 기호: ${t.v}`);
    }

    const tree = add(0);
    if (p < toks.length) throw new MathExprError(`남은 기호: ${(toks[p] as { v: unknown }).v}`);
    return tree;
}

export function evaluate(n: Node, scope: Record<string, number>): number {
    switch (n.k) {
        case 'num': return n.v;
        case 'var': return scope[n.name] ?? NaN;
        case 'neg': return -evaluate(n.a, scope);
        case 'bin': {
            const a = evaluate(n.a, scope), b = evaluate(n.b, scope);
            switch (n.op) {
                case '+': return a + b;
                case '-': return a - b;
                case '*': return a * b;
                case '/': return a / b;
                // 음수의 홀수 분모 거듭제곱(x^(1/3))은 실수 세제곱근으로 — Math.pow 는 NaN 을 준다
                case '^': {
                    if (a >= 0 || Number.isInteger(b)) return Math.pow(a, b);
                    const num = oddRootNumerator(b);
                    return num === null ? NaN : (num % 2 ? -1 : 1) * Math.pow(-a, b);
                }
                default: return NaN;
            }
        }
        case 'call': {
            const v = n.args.map((x) => evaluate(x, scope));
            if (n.fn === 'normpdf') return normpdf(v[0], v[1], v[2]);
            return n.fn in FN2 ? FN2[n.fn](v[0], v[1]) : FN1[n.fn](v[0]);
        }
    }
}

/**
 * 1/3, 2/3, 3/5 처럼 분모가 홀수인 유리 지수면 그 분자(음수 밑의 실수 거듭제곱 부호를 정한다), 아니면 null.
 * 교과서의 x^(1/3)·x^(2/3) 은 음수 x 에서도 정의되는데 Math.pow 는 NaN 을 준다.
 */
function oddRootNumerator(b: number): number | null {
    for (let den = 3; den <= 15; den += 2) {
        const num = b * den;
        if (Math.abs(num - Math.round(num)) < 1e-9) return Math.abs(Math.round(num));
    }
    return null;
}

/** 식에 쓰인 변수 이름(함수·상수 제외) */
export function usedVars(n: Node, out = new Set<string>()): Set<string> {
    if (n.k === 'var') out.add(n.name);
    else if (n.k === 'neg') usedVars(n.a, out);
    else if (n.k === 'bin') { usedVars(n.a, out); usedVars(n.b, out); }
    else if (n.k === 'call') n.args.forEach((a) => usedVars(a, out));
    return out;
}
