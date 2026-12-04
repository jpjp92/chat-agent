/**
 * 생물 시뮬레이션 라우팅 — `TIER1=1 npx tsx tests/manual/probe-router-biosim.mts [반복수]`
 *
 * 12-04 웹 테스트: 활동전위·이온 통로·TTX 질문 6건이 전부 `physics` 로 분류돼 json:biosim 안내가 안 들어가고
 * json:chart 가 나왔다(운영 [turn] 로그). 라우터의 biology 정의가 "구조"뿐이고 physics 에 "circuits"가 있었다.
 * 정의를 고친 뒤 같은 질문들과, 물리·단백질·차트가 그대로인지(회귀)를 잰다. 라우터 모델 1회 = 질문 1개.
 */
import fs from 'node:fs';
for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('='); const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}
if (process.env.TIER1 === '1') {
    const tier1 = process.env.API_KEY_TIER1;
    if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
    for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
    process.env.API_KEY = tier1;
} else {
    console.log('⚠️ TIER1=1 없이 돈다 — 429 가 나면 규칙 폴백으로 떨어져 측정이 오염된다');
}

const { routerNode } = await import('../../server/agent/nodes/router.js');
const { ROUTER_MODEL } = await import('../../server/models.js');
const { classifyIntentByRules } = await import('../../server/agent/intent-rules.js');
const { HumanMessage } = await import('@langchain/core/messages');

const RUNS = Number(process.argv[2] ?? 1);
const CASES: { q: string; want: string; alt?: string[]; note: string }[] = [
    { q: '활동전위가 발생할 때 Na⁺와 K⁺ 통로의 변화를 보여줘', want: 'biology', note: 'R-01' },
    { q: '뉴런에 전류를 가했을 때 막전위 변화를 시뮬레이션해줘', want: 'biology', note: 'R-02' },
    { q: 'TTX 처리 시 활동전위가 어떻게 변해?', want: 'biology', alt: ['general'], note: 'R-03 · 설명만 원하면 general 도 허용' },
    { q: 'HH 모델로 10µA/cm², 5ms 시작, 1ms 지속 자극을 보여줘', want: 'biology', note: 'R-04' },
    { q: 'Hodgkin–Huxley 방정식 기반 활동전위를 계산해 시각화해줘', want: 'biology', note: 'R-05' },
    { q: '자극 지속시간을 1~40ms로 바꿔 발화 횟수를 확인하고 싶어', want: 'biology', note: 'R-06' },
    { q: '인슐린 단백질 PDB 구조 보여줘', want: 'biology', note: 'R-07 회귀' },
    { q: '포물선 운동 시뮬레이션 보여줘', want: 'physics', note: 'R-09 회귀' },
    { q: '직렬 회로에서 저항 두 개의 전압 분배 그려줘', want: 'physics', alt: ['data_viz', 'general'], note: '전기 회로는 물리 그대로' },
    { q: '도파민 보상회로 시뮬레이션 보여줘', want: 'biology', alt: ['general'], note: 'R-10 — 의도는 biology 여도 HH 로 대체하지 않는지는 응답에서 봐야 함' },
    { q: '활동전위가 뭔지 그림 없이 설명해줘', want: 'general', note: 'R-11' },
    { q: '우리나라 인구 변화 그래프로 보여줘', want: 'data_viz', note: '차트 회귀' },
];

console.log(`\n라우터 모델: ${ROUTER_MODEL} · ${CASES.length}종 × ${RUNS}회\n`);
let wrong = 0;
for (const c of CASES) {
    const got: string[] = [];
    for (let i = 0; i < RUNS; i++) {
        try { got.push(((await routerNode({ messages: [new HumanMessage(c.q)] } as any)) as any).intent); } catch { got.push('ERR'); }
    }
    const bad = got.filter(g => g !== c.want && !(c.alt ?? []).includes(g)).length;
    wrong += bad;
    console.log(`  ${bad ? '🔴' : '✅'} "${c.q}" → ${got.join(',')}  (기대 ${c.want}${c.alt ? `/${c.alt.join('/')}` : ''} · 규칙 ${classifyIntentByRules(c.q, false)} · ${c.note})`);
}
console.log(`\n오답 ${wrong}/${CASES.length * RUNS}`);
if (wrong) process.exit(1);
