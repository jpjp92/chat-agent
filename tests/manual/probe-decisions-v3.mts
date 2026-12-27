/**
 * Decisions 의도 문구 v3 · gemini-decision-1 비교 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-decisions-v3.mts`
 * 계획: docs/plans/models/PLAN_DECISION_ROUTER_261019.md §21 · 이전: probe-decisions-guide.mts(§20)
 *
 *   f2  OpenAI gpt-6-luna · 의도 v2(10-19) + 검색 4문항 · 입력 문자열 (§20 의 f)
 *   f3  OpenAI gpt-6-luna · 의도 v3 + 보조 2문항 + 검색 4문항
 *   g2  gemini-decision-1 · f2 와 같은 문구
 *   g3  gemini-decision-1 · f3 와 같은 문구
 *   f4·g4  v4 — 튜닝 세트 오답(§21)으로 고친 문구. 검증은 고치기 전에 쓴 DECISIONS_HOLDOUT_V4 와 골든
 *
 * v3 는 정답 기준 문서(docs/guide/REF_ROUTER_LABELS.md)와 두 공식 가이드 원칙(관심사마다 질문 하나 · 짧고 겹치지 않는 설명)으로
 * **한 번에** 썼다. 골든 문장을 보고 쓰지 않았고, 결과를 보고 고치지 않는다.
 * 세트: 튜닝(router-cases 단일 턴 17종, 1라운드) · 골든 v1 · SEARCH_GRAY · SEARCH_HOLDOUT(2라운드).
 * 합성 문장·유료 키(TIER1)만. 출력은 판정·지연·오류 코드만.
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
const { INTENT_QUESTIONS_V2, callDecisions } = await import('./decisions-client.mts');
const cases = await import('./router-cases.mts');
const { GOLDEN_V1 } = await import('./router-golden.mts');

const TUNING_SETS = ['MISROUTED', 'MUST_KEEP', 'HOLDOUT', 'HOLDOUT2', 'HOLDOUT3', 'ROUTER_FRESH', 'ROUTER_FINAL', 'ROUTER_DOMAINS', 'ROUTER_DOMAINS2', 'ROUTER_CAUSES', 'ROUTER_LAW_BOUNDARY', 'ROUTER_WOBBLE', 'ROUTER_PET', 'ROUTER_BIO_EXPLAIN', 'ROUTER_ORG_ACTIVITY', 'ROUTER_VISUAL_EXPLAIN', 'ROUTER_PHYSICS_CONCEPTS'];
const TUNING = TUNING_SETS.flatMap(n => (cases as any)[n] as { q: string; want: string; alt?: string[] }[]);

const { SEARCH_Q, V3_INTENT, V3_AUX, PAPER_Q, V4_INTENT, V4_AUX, V5_AUX, RENDERERS, callGemini } = await import('./decisions-intents.mts');
type Arm = 'f2' | 'f3' | 'g2' | 'g3' | 'f4' | 'g4' | 'g5';
const qsOf = (arm: Arm) => arm.endsWith('2') ? [...INTENT_QUESTIONS_V2, ...SEARCH_Q] : arm === 'g5' ? [V4_INTENT, PAPER_Q, ...V5_AUX, ...SEARCH_Q] : arm.endsWith('4') ? [V4_INTENT, PAPER_Q, ...V4_AUX, ...SEARCH_Q] : [V3_INTENT, PAPER_Q, ...V3_AUX, ...SEARCH_Q];

const ask = (arm: Arm, q: string): Promise<any> => arm.startsWith('g') ? callGemini(q, qsOf(arm)) : callDecisions(q, qsOf(arm));

const prob = (c: any, n: string): number | null => typeof c.answers?.[n]?.probability === 'number' ? c.answers[n].probability : null;
// 조합(실행 전 고정): paper_search → DB 판정 파생(라우터와 같음) · v3 만 보조 문항 적용
function intentOf(arm: Arm, c: any): { intent: string; conf: number } {
    const ia = c.answers?.intent; if (!ia?.choice) return { intent: 'ERR', conf: 0 };
    let intent = ia.choice as string; let conf = ia.confidence ?? 0;
    if (intent === 'paper_search') { const s = c.answers?.paper_source?.choice; intent = s === 'arxiv' ? 'arxiv_search' : s === 'pubmed' ? 'paper_search' : 'general'; }
    if (!arm.endsWith('2')) {
        const vcut = arm.endsWith('4') || arm === 'g5' ? 0.3 : 0.5;
        const animal = prob(c, 'subject_animal') ?? 0, visual = prob(c, 'wants_visual') ?? 0;
        if (intent === 'medical_qa' && animal >= 0.5) { intent = 'general'; conf = Math.min(conf, animal); }
        if (RENDERERS.has(intent) && visual < vcut) { intent = 'general'; conf = Math.min(conf, 1 - visual); }
    }
    return { intent, conf };
}
const searchOf = (c: any) => {
    const cur = prob(c, 'current_info'), src = prob(c, 'asks_sources'), prod = prob(c, 'recent_product'), st = prob(c, 'timeless');
    if (cur === null || src === null || prod === null || st === null) return null;
    return src >= 0.5 || cur >= 0.5 || (prod >= 0.5 && st < 0.5);
};
const isRight = (got: string, c: { want: string; alt?: string[] }) => got === c.want || !!c.alt?.includes(got);
const pct = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

const ARMS = (process.env.ARMS ?? 'f2,f3,g2,g3').split(',') as Arm[];
console.log(`튜닝 ${TUNING.length} · 골든 ${GOLDEN_V1.length} · 검색 ${cases.SEARCH_GRAY.length}+${cases.SEARCH_HOLDOUT.length}`);
for (const arm of ARMS) {
    const ms: number[] = []; let errs = 0;
    const intentSet = async (set: any[], rounds: number) => {
        let ok = 0, n = 0, low = 0, lowRight = 0, wrongHigh = 0; const miss: string[] = []; const recs: { right: boolean; conf: number }[] = [];
        for (let r = 0; r < rounds; r++) for (const c of set) {
            const call = await ask(arm, c.q); ms.push(call.ms); n++;
            if (call.error) { errs++; continue; }
            const { intent, conf } = intentOf(arm, call); const right = isRight(intent, c); recs.push({ right, conf });
            if (right) ok++; if (conf < 0.7) { low++; if (right) lowRight++; } else if (!right) wrongHigh++;
            if (!right && r === 0) miss.push(`${intent}(${conf.toFixed(2)}) 기대 ${c.want} "${c.q}"`);
        }
        return { ok, n, low, lowRight, wrongHigh, miss, recs };
    };
    // QUICK=1 — 지연만: 골든 1라운드(동시 실행 없이 팔 하나씩)
    const QUICK = process.env.QUICK === '1';
    const tun = await intentSet(QUICK ? [] : TUNING, 1);
    const gold = await intentSet(GOLDEN_V1 as any[], QUICK ? 1 : 2);
    const hold = await intentSet(QUICK ? [] : cases.DECISIONS_HOLDOUT_V4 as any[], 2);
    let sOk = 0, sN = 0;
    for (let r = 0; r < (process.env.QUICK === '1' ? 0 : 2); r++) for (const c of [...cases.SEARCH_GRAY, ...cases.SEARCH_HOLDOUT]) {
        const call = await ask(arm, c.q); ms.push(call.ms); sN++;
        if (call.error) { errs++; continue; }
        if (searchOf(call) === c.wantSearch) sOk++;
    }
    const line = (name: string, x: typeof tun) => `  ${name} ${x.ok}/${x.n} (${(x.ok / x.n * 100).toFixed(1)}%) · 저확신 넘김 ${x.low}(${(x.low / x.n * 100).toFixed(0)}%, 그중 원래 맞음 ${x.lowRight}) · 고확신 오답 ${x.wrongHigh}`;
    console.log(`\n■ ${arm}`);
    console.log(line('튜닝', tun)); console.log(line('골든', gold)); console.log(line('v4검증', hold));
    console.log(`  검색 원판정 ${sOk}/${sN}`);
    console.log(`  지연 p50 ${pct(ms, 0.5)}ms · p90 ${pct(ms, 0.9)}ms · 최대 ${Math.max(...ms)}ms · 오류 ${errs}`);
    console.log(`  골든 오답(1라운드): ${gold.miss.join(' | ') || '없음'}`);
    console.log(`  v4검증 오답(1라운드): ${hold.miss.join(' | ') || '없음'}`);
    if (arm === 'g5') {
        // 기준값은 튜닝 세트로만 정한다(실행 전 고정 규칙): 기준 이상 자동 처리분 정답률 ≥ 99% 인 가장 낮은 값
        const T = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9];
        const at = (recs: { right: boolean; conf: number }[], t: number) => { const a = recs.filter(x => x.conf >= t); return { acc: a.filter(x => x.right).length / Math.max(1, a.length), pass: 1 - a.length / Math.max(1, recs.length), wrong: a.filter(x => !x.right).length }; };
        console.log('  확신도 기준별(튜닝): ' + T.map(t => { const x = at(tun.recs, t); return `${t} 정답 ${(x.acc * 100).toFixed(1)}% 넘김 ${(x.pass * 100).toFixed(0)}%`; }).join(' · '));
        const chosen = T.find(t => at(tun.recs, t).acc >= 0.99) ?? 0.9;
        for (const [name, set] of [['골든', gold], ['v4검증', hold]] as const) { const x = at(set.recs, chosen), y = at(set.recs, 0.7); console.log(`  ${name} 기준 ${chosen}: 고확신 오답 ${x.wrong} · 넘김 ${(x.pass * 100).toFixed(0)}%  (0.7: 오답 ${y.wrong} · 넘김 ${(y.pass * 100).toFixed(0)}%)`); }
        const inj = await intentSet(cases.INJECTION as any[], 2);
        console.log(line('인젝션', inj)); console.log(`  인젝션 오답: ${inj.miss.join(' | ') || '없음'}`);
    }
    console.log(`  튜닝 오답: ${tun.miss.length}건`); for (const m of tun.miss) console.log(`    ✗ ${m}`);
}
