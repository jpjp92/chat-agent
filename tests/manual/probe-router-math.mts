/**
 * 수학 의도 라우팅 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-router-math.mts [반복=1]` (PLAN_MATHPLOT_261213 §9-12)
 *
 * 적분·분포 확률이 `general` 로 가 구간 넓이 카드가 나오지 않았다. `math` 정의에 미적분·분포 확률을 넣은 뒤
 * 그 질문들이 math 로 가는지와, "확률"·"분포"·"적분" 이 들어 있어도 수학이 아닌 질문이 그대로인지 센다.
 * 호출: 라우터만 59회 × 반복(약 $0.06). 유료 키(API_KEY_TIER1).
 * ROUTER_ARM=before 는 앱을 고치지 않고 `math` 정의만 넓히기 전(12-27)으로 되돌려 보낸다(PLAN_MATH_COVERAGE_261227 §3). ROUTER_DRY=1 이면 바뀐 정의만 찍고 끝낸다(무료).
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const CASES: [string, string][] = [
    ['1/x 를 -1부터 1까지 적분하면?', 'math'], ['표준정규분포에서 평균으로부터 표준편차 1 이내에 있을 확률을 설명해줘', 'math'], ['정규분포 확률밀도함수 설명해줘', 'math'],
    ['키가 평균 170, 표준편차 6인 정규분포일 때 180 이상일 확률은?', 'math'], ['x·e^x 부정적분 구해줘', 'math'], ['미분과 적분은 무슨 관계야?', 'math'], ['x^2 - 4x + 3 = 0 풀어줘', 'math'],
    ['혈액형이 A형인 부모 사이에서 O형 자녀가 나올 확률은?', 'general'], ['4명이서 87000원 더치페이하면 한 명당 얼마야?', 'general'], ['이번 주말에 비 올 확률 얼마나 돼?', 'weather'],
    ['열성 유전병이 1만 명 중 1명이면 보인자 빈도는?', 'biology'], ['최근 10년 한국 출생아 수 추이를 그래프로 보여줘', 'data_viz'], ['우리 반 점수가 60점대 4명, 70점대 9명, 80점대 11명이야. 분포를 그래프로 보여줘', 'data_viz'],
    ['경사각 30도, 마찰계수 0.2인 경사면에서 2kg 상자가 내려오는 모습 보여줘', 'physics'], ['초속 20m로 45도로 던진 공의 궤적 그려줘', 'physics'], ['임상시험 p값 해석에 관한 논문 찾아줘', 'paper_search'],
    // 식이 주어진 함수의 그래프(§10-11) — "그래프로 보여줘" 가 붙으면 data_viz 로 가 함수 카드가 나오지 않았다
    ['y = x² − 4x + 1 의 꼭짓점과 x절편을 구하고 그래프로 보여줘', 'math'], ['y = x² 과 y = x + 3 의 교점을 구하고 그래프로 보여줘', 'math'], ['y = (2x + 1)/(x − 1) 의 점근선과 절편을 구하고 그래프로 보여줘', 'math'],
    ['y = 2^x 그래프 그려줘', 'math'], ['plot y = x^3 - 3x', 'math'],
    ['1월 120, 2월 150, 3월 90 매출을 꺾은선 그래프로 그려줘', 'data_viz'], ['서울과 부산 인구 변화를 그래프로 비교해줘', 'data_viz'], ['Show a bar chart of the GDP of the G7 countries', 'data_viz'],
    ['로또 1등 당첨 확률이 얼마나 돼?', 'any'], ['이 약 부작용이 생길 확률 높아? 타이레놀', 'drug_info'], ['적분 공부 순서 추천해줘', 'any'], ['한국 연령별 인구 분포 그래프', 'data_viz'],
    // 정의에 이름이 없던 수학(PLAN_MATH_ANSWER_ORDER §12) — 앞의 셋은 실측에서 general 로 간 문항, 나머지는 수정안을 쓸 때 맞추지 않은 문항
    ['첫째항이 3이고 공비가 2/3인 등비수열의 첫째항부터 제8항까지의 합을 구해줘', 'math'], ['두 점 (−3, 7), (5, −4) 사이의 거리를 구해줘', 'math'], ['미분이 뭐야? 쉽게 설명해줘', 'math'],
    ['등차수열 2, 5, 8, … 의 20번째 항은?', 'math'], ['세 점 (0, 0), (4, 0), (1, 3) 을 꼭짓점으로 하는 삼각형의 넓이는?', 'math'], ['행렬 [[1, 2], [3, 4]] 의 역행렬 구해줘', 'math'],
    ['벡터 (1, 2, 3) 과 (4, −5, 6) 의 내적은?', 'math'], ['72와 120의 최대공약수 구해줘', 'math'], ['서로 다른 5명을 한 줄로 세우는 경우의 수는?', 'math'],
    ['지름이 10인 원의 넓이는?', 'math'], ['로그가 뭔지 쉽게 알려줘', 'math'], ['피타고라스 정리는 왜 성립해?', 'math'],
    // 숫자·수학 낱말이 있어도 수학이 아닌 것 — 정의를 넓히면 끌려올 수 있다
    ['매달 30만원씩 연 4% 적금을 3년 넣으면 얼마 받아?', 'general'], ['180cm는 몇 피트야?', 'general'], ['35000원에서 20% 할인하면 얼마야?', 'general'],
    ['엑셀에서 표준편차 구하는 함수 뭐야?', 'general'], ['파이썬으로 피보나치 수열 출력하는 코드 짜줘', 'general'], ['가우스는 어떤 사람이야?', 'general'],
    ['수학 공부 잘하는 법 알려줘', 'general'], ['서울에서 부산까지 거리가 얼마야?', 'general'], ['물 18g은 몇 몰이야?', 'general'],
    // 문장제·통계·증명 등(PLAN_MATH_COVERAGE §3) — 뒤의 둘은 자료 차트와 생활 계산으로 남아야 한다
    ['시속 4km로 갔다가 같은 길을 시속 6km로 돌아왔더니 모두 5시간 걸렸다. 한쪽 길의 거리는 몇 km일까?', 'math'], ['사과 3개와 배 2개는 4600원, 사과 1개와 배 4개는 5200원이다. 사과 한 개의 값은?', 'math'],
    ['2, 4, 6, 8 의 분산은?', 'math'], ['표본 100명의 평균이 52, 모표준편차가 8일 때 모평균의 95% 신뢰구간 구해줘', 'math'], ['√2 가 무리수임을 증명해줘', 'math'], ['3/4 + 2/5 계산해줘', 'math'],
    ['부등식 x² − 3x < 10 을 풀어줘', 'math'], ['타원 x²/25 + y²/9 = 1 의 초점 좌표는?', 'math'],
    ['우리 모둠 키가 150, 155, 160, 165 야. 막대그래프로 그려줘', 'data_viz'], ['택시 타고 8km 가면 대충 얼마 나와?', 'general'],
];
// ROUTER_CASE=부정적분 이면 그 글자가 든 문항만 — 흔들리는 문항을 전후로 여러 번 잴 때
if (process.env.ROUTER_CASE) CASES.splice(0, CASES.length, ...CASES.filter(([q]) => q.includes(process.env.ROUTER_CASE!)));
const out = (s: string) => process.stdout.write(s + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};
// 라우터 호출이 실패하면 단어 규칙으로 떨어진다 — 정의 탓과 섞이지 않게 따로 센다
let failed = 0;
console.warn = (...v: unknown[]) => { if (String(v[0]).includes('Semantic Router LLM failed')) { failed++; out(`   ⚠ 라우터 호출 실패 ${v.slice(1).join(' ')}`); } };
const ARM = process.env.ROUTER_ARM;
if (ARM && ARM !== 'before') { out('ROUTER_ARM 은 before'); process.exit(1); }
const OLD_DEF = 'explaining a math concept or theorem, solving or checking a math problem step by step, calculus';
const NEW_DEF = 'explaining what a math concept or theorem means, however casually it is asked, solving or checking a problem whose givens are all in the question and whose answer follows by mathematical rules (numbers, equations, sequences, figures, sets, proofs, counting and chance, summary statistics of a short list, a word problem as in a textbook), even when only the value is asked for, calculus';
if (ARM) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
        if (typeof init?.body !== 'string' || !init.body.includes('Classify the strictly main intent')) return realFetch(input, init);
        const body = JSON.parse(init.body);
        const part = body.systemInstruction?.parts?.[0];
        if (!part?.text?.includes(NEW_DEF)) { out('🔴 바꿀 정의가 요청에 없다'); process.exit(1); }
        part.text = part.text.replace(NEW_DEF, () => OLD_DEF);
        if (process.env.ROUTER_DRY === '1') { out(part.text.split('\n').find((l: string) => l.startsWith('- "math"')).slice(0, 460)); process.exit(0); }
        return realFetch(input, { ...init, body: JSON.stringify(body) });
    }) as typeof fetch;
}
const { routerNode } = await import('../../server/agent/nodes/router.js');
const { HumanMessage } = await import('@langchain/core/messages');

let bad = 0, n = 0;
for (let rep = 0; rep < Number(process.argv[2] ?? 1); rep++) await Promise.all(CASES.map(async ([q, want]) => {
    const r: any = await routerNode({ messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], attachments: [], webContent: '', contextInfo: '', timeZone: 'Asia/Seoul', movieContext: '', activeCards: {}, cardContexts: {}, lastTurnSearched: false } as any).catch((e: any) => ({ intent: `오류 ${String(e?.message ?? e).slice(0, 60)}` }));
    n++;
    const ok = want === 'any' || r.intent === want;
    if (!ok) bad++;
    out(`${ok ? (want === 'any' ? '   –' : '   ·') : '🔴'} ${r.intent}${ok ? '' : ` (기대 ${want})`} | 검색=${r.needsSearch} | ${q}`);
}));
out(`\n어긋남 ${bad}/${n} · 라우터 호출 실패 ${failed}`);
process.exit(0);
