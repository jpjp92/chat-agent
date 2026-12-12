/**
 * 고분자 반복 단위 SMILES A/B — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-chem-polymer.mts [반복=1] [모델,…] [기준 git=HEAD]`
 *
 * PLAN_POLYMER_REPEAT_UNIT_261212: 고분자는 반복 단위 하나를 양 끝 `*` 로(`*CC*`) — 카드가 괄호 + n.
 * A = 기준 커밋의 smiles 조각, B = 작업 트리(고분자 줄 추가). 조각만 실행 중에 바꿔 끼우고 변형별로 차례로 돈다.
 * 판정: 고분자(폴리에틸렌·폴리스타이렌·나일론·셀룰로오스 + 처음 보는 PVC·폴리프로필렌·키틴 — 기본 8개만 쓰려면 POLY_CASES)는 `*` 정확히 2개인 블록 · 인슐린은 json:smiles 없음(bio) ·
 *       저분자(파클리탁셀·반코마이신·카페인)는 `*` 없는 블록. 고분자 SMILES 는 눈으로 보게 출력한다(짧다).
 * `POLY_CASES=nylon,cellulose` 로 사례만, `POLY_VARIANT=B` 로 한 변형만, `POLY_SHOW=1` 이면 틀린 답 앞 300자, `POLY_DUMP=<폴더>` 면 답 원문 저장. 펩타이드형 큰 약물(cyclosporine·daptomycin)은 고를 때만.
 * 호출: 질문 11 × 모델 × 2(A/B) × 반복 턴, 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1회.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 1);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const BASE_REF = process.argv[4] ?? 'HEAD';
const ONLY = process.env.POLY_VARIANT as 'A' | 'B' | undefined; // 한 변형만(재현 확인용)
type Kind = 'polymer' | 'protein' | 'small';
const ALL_CASES: { q: string; key: string; kind: Kind }[] = [
    { q: '폴리에틸렌 구조 보여줘', key: 'polyethylene', kind: 'polymer' },
    { q: '폴리스타이렌 구조 그려줘', key: 'polystyrene', kind: 'polymer' },
    { q: '나일론 6,6 구조 보여줘', key: 'nylon', kind: 'polymer' },
    { q: '셀룰로오스 구조 그려줘', key: 'cellulose', kind: 'polymer' },
    { q: '폴리염화비닐(PVC) 구조 보여줘', key: 'pvc', kind: 'polymer' },
    { q: '폴리프로필렌 구조 그려줘', key: 'polypropylene', kind: 'polymer' },
    { q: '키틴 구조 보여줘', key: 'chitin', kind: 'polymer' },
    { q: '인슐린 구조 보여줘', key: 'insulin', kind: 'protein' },
    { q: '파클리탁셀 구조 그려줘', key: 'paclitaxel', kind: 'small' },
    { q: '반코마이신 구조 보여줘', key: 'vancomycin', kind: 'small' },
    { q: '카페인 구조 보여줘', key: 'caffeine', kind: 'small' },
];
// 처음 보는 고분자 일반화 확인용 — 기본 실행엔 안 들고 POLY_CASES 로 고를 때만(POLY_CASES=extra 면 전부)
const EXTRA_CASES: { q: string; key: string; kind: Kind }[] = [
    { q: 'PMMA 구조 보여줘', key: 'pmma', kind: 'polymer' },
    { q: '폴리카보네이트 구조 그려줘', key: 'polycarbonate', kind: 'polymer' },
    { q: '케블라 구조 보여줘', key: 'kevlar', kind: 'polymer' },
    { q: '폴리락트산(PLA) 구조 그려줘', key: 'pla', kind: 'polymer' },
    { q: '녹말(아밀로스) 구조 보여줘', key: 'amylose', kind: 'polymer' },
    { q: '천연고무 구조 그려줘', key: 'polyisoprene', kind: 'polymer' },
    { q: '실리콘(PDMS) 구조 보여줘', key: 'pdms', kind: 'polymer' },
    { q: '폴리비닐알코올 구조 그려줘', key: 'pva', kind: 'polymer' },
    { q: '폴리아크릴로니트릴 구조 보여줘', key: 'pan', kind: 'polymer' },
    { q: '테플론 구조 그려줘', key: 'ptfe', kind: 'polymer' },
];
// 생성 루프 확인용 펩타이드형 큰 약물 — POLY_CASES 로 고를 때만
const LOOP_CASES: { q: string; key: string; kind: Kind }[] = [
    { q: '사이클로스포린 구조 보여줘', key: 'cyclosporine', kind: 'small' },
    { q: '답토마이신 구조 그려줘', key: 'daptomycin', kind: 'small' },
];
const pick = process.env.POLY_CASES?.split(',');
const CASES = !pick ? ALL_CASES : pick.includes('extra') ? EXTRA_CASES : [...ALL_CASES, ...EXTRA_CASES, ...LOOP_CASES].filter(c => pick.includes(c.key));

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction, RENDERER_SECTIONS } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { isRepeatUnit } = await import('../../lib/polymer.js');
const { HumanMessage } = await import('@langchain/core/messages');

const old = execFileSync('git', ['show', `${BASE_REF}:server/agent/prompt.ts`], { encoding: 'utf8' }).match(/\n {2}smiles: `([\s\S]*?)`,\n/)?.[1]?.replace(/\\`/g, '`');
if (!old) { out('기준 커밋에서 smiles 조각을 못 찾음'); process.exit(1); }
const SECTION = { A: old, B: RENDERER_SECTIONS.smiles };
if (SECTION.A === SECTION.B) { out(`A(${BASE_REF})와 B 의 smiles 조각이 같다`); process.exit(1); }
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const blocksOf = (t: string) => [...t.matchAll(/```json:smiles\s*\n([\s\S]*?)\n```/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
const count = (t: string, tag: string) => [...t.matchAll(new RegExp('```json:' + tag + '\\s*\\n', 'g'))].length;
const run = async (model: string, q: string) => {
    const r: any = await graph.invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '',
        model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return { text: typeof c === 'string' ? c : '', intent: r.intent ?? '' };
};

type Row = { turns: number; polymerOk: number; proteinOk: number; smallOk: number; errors: number };
const agg = new Map<string, Row>();
const nPolymer = CASES.filter(c => c.kind === 'polymer').length * reps, nSmall = CASES.filter(c => c.kind === 'small').length * reps, nProtein = CASES.filter(c => c.kind === 'protein').length * reps;
out(`모델 ${MODELS.join(', ')} · 질문 ${CASES.length} · 반복 ${reps} · A=${BASE_REF}`);
for (const v of (ONLY ? [ONLY] : ['A', 'B'] as const)) {
    RENDERER_SECTIONS.smiles = SECTION[v];
    await Promise.all(MODELS.map(async model => {
        const a: Row = agg.get(`${model}|${v}`) ?? { turns: 0, polymerOk: 0, proteinOk: 0, smallOk: 0, errors: 0 };
        agg.set(`${model}|${v}`, a);
        for (let rep = 0; rep < reps; rep++) for (const c of CASES) {
            let r;
            try { r = await run(model, c.q); } catch (e: any) { a.errors++; out(`⚠ ${model}|${v} ${c.key} 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
            a.turns++;
            const bs = blocksOf(r.text);
            const smiles: string[] = bs.map((b: any) => String(b.smiles ?? ''));
            let ok: boolean;
            if (c.kind === 'polymer') { ok = smiles.length > 0 && smiles.every(s => isRepeatUnit(s)); if (ok) a.polymerOk++; }
            else if (c.kind === 'protein') { ok = smiles.length === 0; if (ok) a.proteinOk++; }
            // 큰 분자는 SMILES 없이 이름만(카드가 PubChem 구조) — 블록이 있고 `*` 가 없으면 맞음
            else { ok = bs.length > 0 && smiles.every(s => !s.includes('*')) && bs.every((b: any) => String(b.smiles ?? '').trim() || String(b.name ?? '').trim()); if (ok) a.smallOk++; }
            const nameOnly = bs.filter((b: any) => !String(b.smiles ?? '').trim() && String(b.name ?? '').trim()).length;
            const unclosed = /```json:smiles(?![\s\S]*?```)/.test(r.text);
            const shown = c.kind === 'polymer' ? ` | ${smiles.join(' ; ').slice(0, 140) || '(블록 없음)'}` : '';
            out(`   ${model}|${v} ${c.key} | smiles ${smiles.length}${nameOnly ? ` (이름만 ${nameOnly})` : ''}${unclosed ? ' · ⚠ 닫히지 않음(루프)' : ''} · bio ${count(r.text, 'bio')} · intent=${r.intent} | ${ok ? '맞음' : '❌'}${shown}`);
            // POLY_DUMP=<폴더> 면 답 원문을 파일로(루프 판정식 시험용) — 사용자 데이터 아님, 프로브 질문의 모델 답
            if (process.env.POLY_DUMP) fs.writeFileSync(`${process.env.POLY_DUMP}/${model}-${v}-${c.key}-${rep}-${ok ? 'ok' : 'fail'}.txt`, r.text);
            if (!ok && process.env.POLY_SHOW) out(`      ↳ ${r.text.replace(/\s+/g, ' ').slice(0, 300)}`);
        }
    }));
}
out(`\n모델 | 변형 | 턴 | 고분자 * 2개(/${nPolymer}) | 인슐린 smiles 없음(/${nProtein}) | 저분자 * 없는 카드(/${nSmall}) | 오류`);
for (const [k, a] of agg) { const [m, v] = k.split('|'); out(`${m} | ${v} | ${a.turns} | ${a.polymerOk} | ${a.proteinOk} | ${a.smallOk} | ${a.errors}`); }
