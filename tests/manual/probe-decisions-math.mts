/**
 * Decisions 를 라우터 보조로 쓸 수 있나 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-decisions-math.mts [반복=2]`
 * 계획: docs/plans/models/PLAN_DECISION_ROUTER_261019.md §22. 문항은 probe-router-math 와 같은 59개.
 *
 * 문구는 g5(§21-2)에 수학 선택지 하나를 더했다. 결과를 보고 고치지 않는다.
 * 보는 것: 의도 정확도, 확신도 0.7 이상 오답, 그중 수학이 아닌데 "math" 라고 확신한 것(보조로 붙였을 때의 피해), 지연.
 * 두 모델은 공급자가 달라 함께, 모델 안에서는 한 번에 하나씩 부른다(지연을 재려고).
 * 호출: 59 × 반복 × 모델 2 = 236회, 약 $0.03. 유료 키(TIER1). DEC_DRY=1 이면 질문만 찍고 끝낸다(무료).
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const { callDecisions } = await import('./decisions-client.mts');
const { V4_INTENT, PAPER_Q, V4_AUX, V5_AUX, RENDERERS, callGemini } = await import('./decisions-intents.mts');
const { MATH_ROUTE_CASES } = await import('./router-math-cases.mts');

const MATH_CHOICE = { value: 'math', description: 'Learn or solve mathematics: what a concept means, a proof, a problem whose given values are all in the question, a textbook word problem, or the graph of a formula in x. Not everyday sums, unit conversion, or another science.' };
const QUESTIONS = [{ ...V4_INTENT, choices: [MATH_CHOICE, ...V4_INTENT.choices] }, PAPER_Q, ...V5_AUX];
if (process.env.DEC_DRY === '1') { console.log(JSON.stringify(QUESTIONS.map((q: any) => [q.name, q.choices?.length ?? q.type]))); process.exit(0); }

const CUT = 0.7;
const MODELS: [string, (q: string) => Promise<any>][] = [
    ['gemini-decision-2', q => callGemini(q, QUESTIONS, 'gemini-decision-2')],
    // OpenAI 는 predicate 의 criteria 를 400 으로 거부한다 — 그 칸이 없는 v4 보조 질문을 쓴다
    ['gpt-6-luna', q => callDecisions(q, [...QUESTIONS.slice(0, 2), ...V4_AUX])],
];
const PICK = process.env.DEC_MODEL; // 한 모델만
// 파생 규칙은 probe-decisions-v3 의 g5 와 같다
function intentOf(c: any): { intent: string; conf: number } {
    const a = c.answers?.intent;
    if (!a?.choice) return { intent: 'ERR', conf: 0 };
    let intent: string = a.choice, conf: number = a.confidence ?? 0;
    if (intent === 'paper_search') { const s = c.answers?.paper_source?.choice; intent = s === 'arxiv' ? 'arxiv_search' : s === 'pubmed' ? 'paper_search' : 'general'; }
    const animal = c.answers?.subject_animal?.probability ?? 0, visual = c.answers?.wants_visual?.probability ?? 0;
    if (intent === 'medical_qa' && animal >= 0.5) { intent = 'general'; conf = Math.min(conf, animal); }
    if (RENDERERS.has(intent) && visual < 0.3) { intent = 'general'; conf = Math.min(conf, 1 - visual); }
    return { intent, conf };
}

const reps = Number(process.argv[2] ?? 2);
const reports = await Promise.all(MODELS.filter(([m]) => !PICK || m === PICK).map(async ([name, ask]) => {
    const ms: number[] = [], miss: string[] = [], any: string[] = [];
    let n = 0, ok = 0, mathN = 0, mathOk = 0, mathSure = 0, low = 0, wrongHigh = 0, falseMath = 0, errors = 0;
    for (let r = 0; r < reps; r++) for (const [q, want] of MATH_ROUTE_CASES) {
        const c = await ask(q);
        // 처음부터 연달아 실패하면 요청이 잘못된 것 — 남은 호출을 쓰지 않는다
        if (c.error) { errors++; miss.push(`⚠ ${c.error} | ${q}`); if (errors >= 3 && !n) return `■ ${name} — 멈춤\n  ${miss.join('\n  ')}`; continue; }
        ms.push(c.ms);
        const { intent, conf } = intentOf(c);
        if (want === 'any') { any.push(`${intent}(${conf.toFixed(2)}) ${q}`); continue; }
        n++;
        const right = intent === want;
        if (right) ok++; else miss.push(`${conf >= CUT ? '🔴 확신' : '  저확신'} ${intent}(${conf.toFixed(2)}) 기대 ${want} | ${q}`);
        if (conf < CUT) low++; else if (!right) wrongHigh++;
        if (want === 'math') { mathN++; if (right) { mathOk++; if (conf >= CUT) mathSure++; } }
        else if (intent === 'math' && conf >= CUT) falseMath++;
    }
    ms.sort((a, b) => a - b);
    const at = (p: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))];
    return [`■ ${name} — 정확 ${ok}/${n} · 수학 ${mathOk}/${mathN}(확신 ${mathSure}) · 저확신 ${low} · 확신 오답 ${wrongHigh} · 수학 아닌데 확신 math ${falseMath} · 오류 ${errors}`,
        `  지연 p50 ${at(0.5)} · p90 ${at(0.9)} · 최대 ${ms.at(-1)}ms`, ...miss.map(m => '  ' + m), ...any.map(m => '  – ' + m)].join('\n');
}));
console.log(reports.join('\n\n'));
