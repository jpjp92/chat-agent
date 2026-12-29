/**
 * 수식 후처리 하니스 — `npx tsx tests/test-math-normalize.mts`
 *
 * 실제 렌더 체인(remark-parse → remark-math → remark-rehype → rehype-katex)을 그대로 돌려
 * **보정 전/후**를 비교한다. 판정 기준은 화면이 보는 것과 같다:
 *   · `katex-error` 노드 수 (빨간 원문)
 *   · 수식 노드 밖에 남아야 할 문장이 실제로 밖에 있는가 (삼켜졌는가)
 *
 * 실측(2026-10-09, GPT-5.6 이미지 분석): 줄 첫머리 `$$식$$ 문장` 이 디스플레이 블록으로
 * 열려 답변 끝까지 삼켜졌다 → 후반부 전체가 빨간 원문.
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import { splitInlineDisplayMath, promoteTexInlineMath, uprightChemFormulas, escapeTableMathPipes } from '../utils/mathNormalize.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};

type Render = { errors: number; mathNodes: number; proseText: string };
const render = (md: string): Render => {
    const proc = unified().use(remarkParse).use(remarkMath).use(remarkRehype).use(rehypeKatex);
    const tree: any = proc.runSync(proc.parse(md));
    let errors = 0, mathNodes = 0, proseText = '';
    const walk = (n: any, inMath: boolean) => {
        const cls: string[] = n.properties?.className ?? [];
        if (cls.includes('katex-error')) errors++;
        const isMath = cls.includes('katex') || cls.includes('katex-display') || cls.includes('katex-error');
        if (isMath && !inMath) mathNodes++;
        if (n.type === 'text' && !inMath && !isMath) proseText += n.value;
        for (const c of n.children ?? []) walk(c, inMath || isMath);
    };
    walk(tree, false);
    return { errors, mathNodes, proseText };
};

// ── ① 실측 재현: 보정 전에는 깨지고, 보정 후에는 고쳐져야 한다 ─────────────────
// 스크린샷(GPT-5.6) 후반부를 그대로 옮겼다. 줄바꿈 위치도 실제 응답과 같은 꼴.
const REAL = [
    '### 8. 출력층과 소프트맥스',
    '',
    '마지막 은닉 상태를 어휘 크기의 로짓으로 바꾼 뒤 확률로 변환합니다.',
    '',
    '$$p_i=\\frac{\\exp(z_i)}',
    '{\\sum_{j=1}^{V}\\exp(z_j)}$$ 추론 과정에서는 확률이 가장 높은 토큰을 선택하거나 별도의 디코딩 전략을 사용합니다.',
    '',
    '### 9. 학습 목표',
    '',
    '모델은 지금까지 나온 토큰을 이용해 다음 토큰을 예측하도록 학습합니다.',
    '',
    '$$P(x_t\\mid x_1,\\ldots,x_{t-1})=\\mathrm{softmax}(z_t)$$ 학습 손실은 크로스엔트로피입니다.',
    '',
    '$$\\mathcal{L}=-\\frac{1}{n}\\sum_{t=1}^{n}\\log P(x_t\\mid x_1,\\ldots,x_{t-1})$$',
    '',
    '> **한 줄 요약**',
    '> 디코더 전용 트랜스포머 LLM은 다음 토큰의 확률을 예측하도록 학습합니다.',
].join('\n');

console.log('── ① 실측 재현 ──');
const before = render(REAL);
const after = render(splitInlineDisplayMath(REAL));
console.log(`   보정 전: katex-error ${before.errors} · 수식 ${before.mathNodes}`);
console.log(`   보정 후: katex-error ${after.errors} · 수식 ${after.mathNodes}`);
check('보정 전에는 결함이 재현된다 (하니스가 실패할 수 있음을 증명)',
    before.errors > 0 || !before.proseText.includes('학습 목표'),
    JSON.stringify({ errors: before.errors }));
check('보정 후 katex-error 0', after.errors === 0, `errors=${after.errors}`);
for (const must of ['추론 과정에서는', '학습 목표', '학습 손실은', '한 줄 요약']) {
    check(`보정 후 "${must}" 가 수식 밖 본문에 있다`, after.proseText.includes(must));
}
check('보정 후 수식 3개가 각각 렌더된다', after.mathNodes === 3, `mathNodes=${after.mathNodes}`);

// ── ①-b 실측 2: 펜스 블록 + 목록 항목 (GPT-5.6, 2026-10-09) ─────────────────
// 첫 버전 정규식이 **닫는 펜스 `$$`** 를 여는 줄로 오인해 `- ` 를 식으로 묶었다 →
// 빈 불릿 + `n$$: 토큰 개수…` 빨간 원문 + 이후 `$$` 짝이 한 칸씩 밀려 한글이 수식 상자로.
const REAL2 = [
    '입력 토큰을 벡터로 바꾼 행렬을 다음과 같이 둡니다.',
    '$$', 'X \\in \\mathbb{R}^{n\\times d_{\\text{model}}}', '$$',
    '- $$n$$: 토큰 개수',
    '- $$d_{\\text{model}}$$: 임베딩 차원',
    '',
    '예를 들어 토큰이 4개이고 임베딩 차원이 512라면,',
    '$$', 'X \\in \\mathbb{R}^{4 \\times 512}', '$$',
    '입니다.', '', '---', '', '## 2. 쿼리, 키, 밸류 계산', '',
    '각 행에 소프트맥스를 적용합니다.',
    '$$', 'A=\\mathrm{softmax}(S)', '$$',
    '행 $$i$$에 대한 원소별 표현은 다음과 같습니다.',
    '$$', 'S\\in\\mathbb{R}^{n\\times n}', '$$',
    '그러면 점수 행렬의 크기는 다음과 같습니다.',
].join('\n');
console.log('\n── ①-b 실측 2 (펜스 + 목록) ──');
const after2 = render(splitInlineDisplayMath(REAL2));
check('펜스 + 목록: katex-error 0', after2.errors === 0, `errors=${after2.errors}`);
for (const must of ['토큰 개수', '임베딩 차원', '쿼리, 키, 밸류', '원소별 표현은', '그러면 점수 행렬의']) {
    check(`펜스 + 목록: "${must}" 가 수식 밖 본문에 있다`, after2.proseText.includes(must));
}
check('펜스 + 목록: 이미 정상인 입력은 바이트 동일', splitInlineDisplayMath(REAL2) === REAL2);

// ── ② 바뀌면 안 되는 입력 — 바이트 동일 ─────────────────────────────────────
console.log('\n── ② 불변 ──');
const UNCHANGED: Array<[string, string]> = [
    ['문장 중간 인라인', '질량은 $$m$$ 이고 힘은 $$F=ma$$ 입니다.'],
    ['통화', '가격은 $5 이고 할인 후 $3 입니다.'],
    ['정상 블록', '앞 문장.\n\n$$\nE=mc^2\n$$\n\n뒤 문장.'],
    ['줄 단독 한 줄 수식', '앞 문장.\n\n$$E=mc^2$$\n\n뒤 문장.'],
    ['수식 없음', '그냥 문장입니다.\n\n### 제목\n\n- 항목'],
    ['코드 블록 안 달러', '```bash\necho $HOME\n```'],
];
for (const [name, md] of UNCHANGED) {
    check(`불변  ${name}`, splitInlineDisplayMath(md) === md, JSON.stringify(splitInlineDisplayMath(md)));
}

// ── ③ 고쳐야 하는 변형들 — 렌더 결과로 판정 ────────────────────────────────
console.log('\n── ③ 변형 ──');
const VARIANTS: Array<[string, string, string]> = [
    ['한 줄 식 + 문장', '$$a^2+b^2=c^2$$ 피타고라스 정리입니다.\n\n### 다음', '피타고라스'],
    ['들여쓰기', '  $$x=1$$ 그래서 x 는 1 입니다.\n\n끝 문단', '그래서'],
    ['문서 첫 줄', '$$y=2x$$ 기울기는 2 입니다.', '기울기'],
    ['같은 줄 뒤에 인라인 수식', '$$a=1$$ 그리고 $$b=2$$ 입니다.\n\n### 끝', '그리고'],
    ['여러 줄 식 + 문장', '$$\nf(x)=\n x^2\n$$ 이 함수는 포물선입니다.\n\n끝', '포물선'],
    ['줄바꿈 낀 식 + 문장', '$$p=\\frac{a}\n{b}$$ 추론 과정입니다.\n\n끝', '추론 과정'],
];
for (const [name, md, prose] of VARIANTS) {
    const r = render(splitInlineDisplayMath(md));
    check(`변형  ${name}: katex-error 0 · "${prose}" 본문`, r.errors === 0 && r.proseText.includes(prose),
        JSON.stringify({ errors: r.errors, out: splitInlineDisplayMath(md) }));
}


// ── ④ 모델이 `$$` 를 붙여 쓰는 모양 — 어느 모양이든 빨간 원문 0 · 뒤 문장은 본문에 ─────────────
// 실측(2026-12-29, gpt-6-luna 정적분): 여는 `$$` 에 식이 붙은 채 네 줄로 이어져 첫 줄이 사라지고 나머지가 빨간 원문이 됐다.
console.log('\n── ④ 붙여 쓴 모양 ──');
const INTEGRAL = ['$$\\int_0^2 (x^2-1)\\,dx', '=\\left[\\frac{x^3}{3}-x\\right]_0^2', '=\\frac{8}{3}-2', '=\\boxed{\\frac{2}{3}}'];
{
    const md = `원시함수는 $$\\frac{x^3}{3}-x$$이므로,\n\n${INTEGRAL.join('\n')}$$`;
    const out = splitInlineDisplayMath(md), r = render(out);
    check('실측: 보정 전엔 빨간 원문', render(md).errors > 0);
    check('🔴 실측: 빨간 원문 0 · 수식 2 · 적분 줄이 남음', r.errors === 0 && r.mathNodes === 2 && out.includes('\\int_0^2'), out);
    check('`=` 로 이은 풀이는 등호를 맞춘다', out.includes('\\begin{aligned}') && (out.match(/&=/g) ?? []).length === 3, out);
    check('두 번 돌려도 같다', splitInlineDisplayMath(out) === out, splitInlineDisplayMath(out));
}
const SHAPES: Array<[string, string, number]> = [
    ['여는 쪽만 붙음', `${INTEGRAL.join('\n')}\n$$\n끝 문장`, 1],
    ['닫는 쪽만 붙음', '$$\na=b\n=c$$\n끝 문장', 1],
    ['닫는 줄에 문장', '$$\na=b\n$$ 이고 $$c=1$$ 이다.\n\n끝 문장', 2],
    ['붙은 식 두 개가 이어짐', '$$a\n=b$$\n$$c\n=d$$\n끝 문장', 2],
    ['문장 뒤에서 시작', '따라서 $$a\n= b\n- c$$ 이다.\n\n끝 문장', 1],
    ['문장 뒤 + 단독 $$', '따라서 $$\na=b\n$$\n끝 문장', 1],
    ['목록 항목', '1. $$a\n=b$$\n2. $$c\n-d$$\n\n끝 문장', 2],
    ['목록 안 들여쓰기', '- 항목\n  $$a\n  =b$$\n- 다음\n\n끝 문장', 1],
    ['인용', '> $$a\n> =b$$\n\n끝 문장', 1],
    ['괄호가 두 줄에 걸침', '$$x=\\left(a\n=b\\right)$$\n끝 문장', 1],
    ['이미 정렬된 식', '$$\\begin{aligned}a&=b\\\\\n&=c\\end{aligned}$$\n끝 문장', 1],
    ['한글이 든 \\text', '$$v=\\frac{\\text{거리}}{\\text{시간}}\n=3$$\n끝 문장', 1],
];
for (const [name, md, n] of SHAPES) {
    const out = splitInlineDisplayMath(md), r = render(out);
    check(`모양  ${name}`, r.errors === 0 && r.mathNodes === n && r.proseText.includes('끝 문장') && !r.proseText.includes('$$'), JSON.stringify({ ...r, out }));
}
check('이어지는 한 줄 식은 문단을 나눈다', splitInlineDisplayMath('$$a=b$$\n$$c$$\n검산: 맞다') === '$$a=b$$\n\n$$c$$\n\n검산: 맞다');
for (const [name, md] of [
    ['짝 없는 $$ 는 문장을 삼키지 않는다', '$$로 나누는 이유는\n분산 때문이고 $$x$$ 는 값이다'],
    ['스트리밍 중(아직 안 닫힘)', INTEGRAL.slice(0, 2).join('\n')],
    ['코드 펜스 안', '```\n$$a\n=b$$\n```'],
] as const) check(`불변  ${name}`, splitInlineDisplayMath(md) === md, JSON.stringify(splitInlineDisplayMath(md)));

// ── 단일 `$…$` LaTeX 구제 — 앱 설정(singleDollarTextMath:false) 그대로 렌더 ─────────────
// 실측(2026-11-22, 카페인 구조 답변): `$-\text{CH}_3$` 가 원문으로 노출됐다.
const renderApp = (md: string): Render => {
    const proc = unified().use(remarkParse).use(remarkMath, { singleDollarTextMath: false }).use(remarkRehype).use(rehypeKatex);
    const tree: any = proc.runSync(proc.parse(md));
    let errors = 0, mathNodes = 0, proseText = '';
    const walk = (n: any, inMath: boolean) => {
        const cls: string[] = n.properties?.className ?? [];
        if (cls.includes('katex-error')) errors++;
        const isMath = cls.includes('katex') || cls.includes('katex-display') || cls.includes('katex-error');
        if (isMath && !inMath) mathNodes++;
        if (n.type === 'text' && !inMath && !isMath) proseText += n.value;
        for (const c of n.children ?? []) walk(c, inMath || isMath);
    };
    walk(tree, false);
    return { errors, mathNodes, proseText };
};
const appPipe = (md: string) => splitInlineDisplayMath(promoteTexInlineMath(md));
{
    const md = '3개의 메틸기($-\\text{CH}_3$)와 2개의 카보닐 산소($=\\text{O}$)가 결합된 구조입니다.';
    const before = renderApp(md), after = renderApp(appPipe(md));
    check('🔴 실측 카페인: 보정 전엔 원문 노출(수식 0)', before.mathNodes === 0 && before.proseText.includes('\\text'));
    check('🔴 실측 카페인: 보정 후 수식 2 · 원문 없음 · 문장 유지', after.mathNodes === 2 && after.errors === 0 && !after.proseText.includes('\\text') && after.proseText.includes('결합된 구조'),
        JSON.stringify({ ...after, out: appPipe(md) }));
}
{
    const md = '입력 토큰 $0.3, 출력 토큰 $0.7 입니다. 월 $5 요금제도 있습니다.';
    check('통화는 그대로(수식 0)', appPipe(md) === md && renderApp(appPipe(md)).mathNodes === 0);
}
{
    const md = '가격 $3 \\frac 표기와 $4 차이';
    check('공백으로 시작하는 짝은 올리지 않음', appPipe(md) === md, appPipe(md));
}
{
    const md = '코드 `echo $\\alpha$` 는 그대로';
    check('인라인 코드 안은 그대로', appPipe(md) === md);
}
{
    const md = '```\nprint("$\\alpha$")\n```';
    check('코드 펜스 안은 그대로', appPipe(md) === md);
}
{
    const md = '이미 $$\\alpha$$ 인 것과 $\\beta$';
    const r = renderApp(appPipe(md));
    check('기존 $$…$$ 는 유지 + 단일도 구제', r.mathNodes === 2 && r.errors === 0, appPipe(md));
}
{
    const md = '$\\Delta G = \\Delta H - T\\Delta S$ 로 계산합니다.';
    const r = renderApp(appPipe(md));
    check('줄 첫머리 단일 수식 + 문장 — 디스플레이로 삼키지 않음', r.mathNodes === 1 && r.errors === 0 && r.proseText.includes('계산합니다'), appPipe(md));
}

// ── 화학식 정체 — 실측(2026-11-22): `$$C_8H_{10}N_4O_2$$`·`$$-CH_3$$` 가 기울임 변수체로 보였다 ──
{
    const chem = (md: string) => splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(md)));
    const cases: [string, string, string][] = [
        ['분자식', '화학식은 $$C_8H_{10}N_4O_2$$이며', '$$\\mathrm{C_8H_{10}N_4O_2}$$'],
        ['부호 붙은 작용기', '메틸기($$-CH_3$$)가', '$$-\\mathrm{CH_3}$$'],
        ['물(줄 첫머리 — 블록으로 분리돼도 정체)', '$$H_2O$$ 분자', '\\mathrm{H_2O}'],
        ['단일 $ + \\text 경로와 겹쳐도 무해', '산소($=\\text{O}$)', '$$=\\text{O}$$'],
    ];
    for (const [name, md, want] of cases) {
        const out = chem(md);
        check(`화학식 ${name}`, out.includes(want) && renderApp(out).errors === 0, out);
    }
    const keep: [string, string][] = [
        ['첨자 변수 하나', '부피 $$V_1$$ 과'],
        ['원소 아닌 기호', '$$A_2B_3$$ 행렬'],
        ['수식', '$$x_1 + x_2$$ 합'],
        ['첨자 없는 대문자열', '$$CO$$ 표기'],
        ['디스플레이 블록', '$$\nC_6H_{12}O_6\n$$'],
    ];
    for (const [name, md] of keep) check(`화학식 아님 — ${name} 그대로`, chem(md) === appPipe(md), chem(md));
}

// ── 줄 첫머리 `$$식$$ 문장` 이 같은 줄에서 닫히면 쪼개지 않는다(PLAN_MATHPLOT_261213 §8 — GPT-6 luna 삼각함수·풀이 답)
//    remark-math 는 이미 인라인으로 읽는다. 쪼개면 짧은 식이 따로 떨어진 블록이 되고 문장이 다음 줄로 밀린다.
for (const md of ['$$\\sin x$$ 와 $$\\cos x$$는 값이 −1과 1 사이에서 오르내립니다.', '$$x^2-4x+3=(x-1)(x-3)=0$$ 이므로 $$x=1$$ 또는 $$x=3$$ 입니다.']) {
    check(`한 줄에서 닫힘 — 그대로: ${md.slice(0, 20)}`, splitInlineDisplayMath(md) === md, splitInlineDisplayMath(md));
    const r = render(splitInlineDisplayMath(md));
    check(`한 줄에서 닫힘 — 오류 없이 문장이 수식 밖에 남음: ${md.slice(0, 20)}`, r.errors === 0 && /사이에서|이므로/.test(r.proseText), JSON.stringify(r));
}

// ── 표 안 수식의 `|` (PLAN_MATHPLOT_261213 §1) — 앱과 같은 체인(gfm + math, 단일 $ 끔)으로 칸을 센다
{
    const fullPipe = (t: string) => escapeTableMathPipes(splitInlineDisplayMath(uprightChemFormulas(promoteTexInlineMath(t))));
    const cellText = (n: any): string => n.type === 'text' ? n.value
        : n.tagName === 'annotation' ? `[TeX:${(n.children || []).map(cellText).join('')}]`
        : n.properties?.className?.includes?.('katex-html') ? ''
        : n.properties?.className?.includes?.('katex-error') ? '[ERR]'
        : (n.children || []).map(cellText).join('');
    const rows = (md: string, fix: boolean) => {
        const proc = unified().use(remarkParse).use(remarkGfm).use(remarkMath, { singleDollarTextMath: false }).use(remarkRehype).use(rehypeKatex);
        const tree: any = proc.runSync(proc.parse(fix ? fullPipe(md) : md));
        const out: string[][] = [];
        const walk = (n: any) => {
            if (n.tagName === 'tr') out.push(n.children.filter((c: any) => c.tagName === 'td').map((c: any) => cellText(c).trim()));
            (n.children || []).forEach(walk);
        };
        walk(tree);
        return out.filter(r => r.length);
    };
    const T = (body: string) => `| 식 | 뜻 |\n|---|---|\n${body}`;
    // [이름, 입력, 고친 뒤 첫 칸 TeX 시작, 둘째 칸 글자]
    const cases: [string, string, string, string][] = [
        ['절대값', T('| $$y=|x|$$ | 기본 V자 |'), 'y=\\vert x\\vert', '기본 V자'],
        ['평행이동', T('| $$y=|x-2|+1$$ | 오른쪽 2 |'), 'y=\\vert x-2\\vert +1', '오른쪽 2'],
        ['조건부 확률', T('| $$P(A|B)$$ | 조건부 |'), 'P(A\\vert B)', '조건부'],
        ['\\left| \\right|', T('| $$\\left|x\\right|$$ | 크기 |'), '\\left\\vert x\\right\\vert', '크기'],
        ['행렬식·노름 섞임', T('| $$|A|$$ 와 $$\\|v\\|$$ | 둘 |'), '\\vert A\\vert', '둘'],
    ];
    for (const [name, md, tex, second] of cases) {
        const before = rows(md, false), after = rows(md, true);
        check(`표 수식 ${name} — 고치기 전엔 칸이 깨짐(재현)`, before[0]?.[1] !== second, JSON.stringify(before));
        check(`표 수식 ${name} — 2칸·수식 한 덩어리·오류 없음`,
            after.length === 1 && after[0].length === 2 && after[0][0].includes(`[TeX:${tex}`) && after[0][1] === second && !after[0][0].includes('[ERR]'),
            JSON.stringify(after));
    }
    // 건드리지 않아야 하는 것
    const same = (name: string, md: string) => check(`그대로 — ${name}`, escapeTableMathPipes(md) === md, escapeTableMathPipes(md));
    same('표 밖 수식', '$$y=|x|$$ 는 V자');
    same('표 안 노름 \\|', T('| $$\\|v\\|$$ | 노름 |'));
    same('코드 펜스 안 표', '```\n| $$y=|x|$$ | a |\n|---|---|\n```');
    same('인라인 코드', T('| `$$y=|x|$$` | 코드 |'));
    same('닫히지 않은 $$(스트리밍)', T('| $$y=|x'));
    same('구분 줄 없는 파이프 문장', 'a | b 이고 $$y=|x|$$');
    check('여러 행·표 뒤 문단은 표 끝에서 멈춤',
        escapeTableMathPipes(T('| $$|a|$$ | 1 |\n| $$|b|$$ | 2 |') + '\n\n$$|c|$$') === T('| $$\\vert a\\vert $$ | 1 |\n| $$\\vert b\\vert $$ | 2 |') + '\n\n$$|c|$$');
}

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
