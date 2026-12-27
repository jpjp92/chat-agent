/**
 * 병원 검색 진료과 실측 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-hospital-subject.mts [반복=2] [기준 커밋=HEAD]`
 *
 * "강남 내과" 이 의원 전체로 나왔다 — GPT 용 도구 명세에 진료과(subject) 칸이 없었다(TC MAP-13, DEV_261227 §14).
 * 실제 그래프로 hospitalTool 인자를 센다 — 진료과가 들어가는지, 말하지 않은 진료과·종별이 붙지 않는지.
 * before 는 요청 본문에서 병원 지시문만 기준 커밋의 것으로 바꾼다(작업 트리는 그대로). 도구 코드는 두 쪽 모두 지금 것이라 인자로만 비교한다.
 * 호출: 사례 8 × 반복 × 2(before·after, 지시문이 기준과 같으면 1), 턴마다 라우터 1 + 생성 1. 심평원 조회는 무료.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const out = console.log.bind(console);
console.log = () => {};
const reps = Number(process.argv[2] ?? 2);
const base = process.argv[3] ?? 'HEAD';
const MODEL = 'gpt-6-luna';

type Args = Record<string, string | undefined>;
const empty = (v?: string) => !v?.trim();
const CASES: { q: string; ok: (a: Args) => boolean }[] = [
    { q: '강남 내과', ok: a => a.subject === '내과' && empty(a.hospital_type) },
    { q: '서초 피부과', ok: a => a.subject === '피부과' && empty(a.hospital_type) },
    { q: '해운대구 이비인후과 알려줘', ok: a => a.subject === '이비인후과' && empty(a.hospital_type) },
    { q: '마포구 소아과 의원 찾아줘', ok: a => /^소아(청소년)?과$/.test(a.subject ?? '') && (empty(a.hospital_type) || a.hospital_type === '의원') },
    // 치과는 진료과 코드가 아니라 종별이다 — 어느 칸이든 들어가기만 하면 된다
    { q: '강남 치과', ok: a => /^치과(의원)?$/.test(a.subject ?? '') || /^치과(의원)?$/.test(a.hospital_type ?? '') },
    { q: '광진구 병원', ok: a => empty(a.subject) && empty(a.hospital_type) },
    { q: '노원구 종합병원', ok: a => empty(a.subject) && a.hospital_type === '종합병원' },
    { q: '서울아산병원 위치', ok: a => empty(a.subject) && /아산/.test(a.hospital_name ?? '') },
];

const pick = (src: string) => src.match(/hospital_search: `(\[INTENT FOCUS: HOSPITAL SEARCH\][^`]*)`/)?.[1].replace(/\\n/g, '\n') ?? '';
const now = pick(fs.readFileSync('server/agent/prompt.ts', 'utf8'));
const old = pick(execFileSync('git', ['show', `${base}:server/agent/prompt.ts`], { encoding: 'utf8', maxBuffer: 1e7 }));
if (!now || !old) { out('병원 지시문을 찾지 못했다'); process.exit(1); }
// 지시문이 기준과 같으면 비교할 것이 없다 — 지금 것만 잰다
const arms = now === old ? ['after'] : ['before', 'after'];
const esc = (s: string) => JSON.stringify(s).slice(1, -1);

let arm = 'after', swapped = 0;
const tokens = { in: 0, out: 0 };
const sent = new Map<string, Record<string, unknown>>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (!url.includes('api.openai.com') || typeof init?.body !== 'string') return realFetch(input, init);
    if (!init.body.includes(esc(now))) { out('🔴 병원 지시문이 없는 요청'); return realFetch(input, init); }
    const body = arm === 'before' ? (swapped++, init.body.replace(esc(now), () => esc(old))) : init.body;
    const res = await realFetch(input, { ...init, body });
    const asked = CASES.find(c => init.body.includes(esc(c.q)))?.q;
    await res.clone().text().then(t => {
        // GPT 경로는 메시지에 tool_calls 를 남기지 않는다 — 응답의 function_call 에서 읽는다
        let output: any[] | undefined;
        try { output = JSON.parse(t).output; } catch { out('⚠ 응답을 JSON 으로 읽지 못했다'); }
        const call = output?.find((o: any) => o.type === 'function_call');
        if (asked && call) sent.set(asked, JSON.parse(call.arguments));
        const n = (k: string) => Math.max(0, ...[...t.matchAll(new RegExp(`"${k}":\\s*(\\d+)`, 'g'))].map(m => Number(m[1])));
        tokens.in += n('input_tokens'); tokens.out += n('output_tokens');
    }).catch(() => {});
    return res;
}) as typeof fetch;

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { HumanMessage } = await import('@langchain/core/messages');
const graph = compileAgentGraph(getSystemInstruction('Korean'), false, () => {}, 'Korean');

const score: Record<string, number> = { before: 0, after: 0 };
let errors = 0;
const clean = (o?: Record<string, unknown>) => o && Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null)) as Args;
for (let rep = 0; rep < reps; rep++) for (arm of arms) {
    const a = arm;
    sent.clear();
    // 한 묶음 안에서만 함께 보낸다 — arm 이 요청 도중에 바뀌지 않게
    await Promise.all(CASES.map(async c => {
        try {
            const r: any = await graph.invoke({
                messages: [new HumanMessage({ content: [{ type: 'text', text: c.q }] })], webContent: '', attachments: [], contextInfo: '', pillData: null, sessionId: '', model: MODEL,
                timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
            } as any);
            const args = clean(sent.get(c.q));
            const ok = !!args && c.ok(args);
            if (ok) score[a]++;
            const text = r.messages.map((m: any) => typeof m.content === 'string' ? m.content : '').join('\n');
            const title = text.match(/"query":\s*"([^"]*)"/)?.[1];
            const names = [...text.matchAll(/"name":\s*"([^"]*)"/g)].slice(0, 3).map(m => m[1]).join(', ');
            out(`${ok ? '   ·' : '🔴'} ${a} | ${c.q} | intent=${r.intent} | ${JSON.stringify(args)} | 제목 ${title} | ${names}`);
        } catch (e: any) { errors++; out(`⚠ ${a} | ${c.q} | ${String(e?.message ?? e).slice(0, 100)}`); }
    }));
}
const n = CASES.length * reps;
out(`\n${arms.map(a => `${a} ${score[a]}/${n}`).join(' · ')} · 오류 ${errors} · 바꿔 보낸 요청 ${swapped} · luna 토큰 입력 ${tokens.in} 출력 ${tokens.out}`);
process.exit(0);
