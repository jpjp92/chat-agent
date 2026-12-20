/**
 * 자유물체도 수직항력 A/B — `npx tsx --import ./scripts/_loader-server-only-shim.mjs tests/manual/probe-freebody-normal.mts [반복수=1] [git 기준(기본 HEAD)]`
 *
 * 12-20 gpt-6-luna 가 "2kg 상자를 30° 위로 20N" 에서 N 2.54(실제 9.62)를 써 알짜힘이 바닥 속으로 나왔다.
 * 수정: 프롬프트가 수직항력 크기를 비우게 하고 `solveNormal`(lib/physics/model.ts)이 다른 힘과 균형으로 푼다.
 * A = git 기준 커밋의 diagram 조각, B = 작업 트리 조각. 판정은 두 쪽 다 **지금 코드**(normalizePhysics → solveNormal)로 —
 * A 는 모델이 N 을 직접 써서 그대로 남고, B 는 비워 보내 코드가 푼다. 나머지 시스템 프롬프트는 앱의 assemblePrompt(intent physics).
 * 모델 gpt-6-luna(앱 어댑터, 검색 끔). 호출 수 = 사례 3 × 반복 × 2 (기본 6회, 약 $0.02).
 * 엘리베이터(면에 수직으로 가속)는 모델이 N 을 직접 줘야 맞는 사례 — 새 규칙이 이걸 망치지 않는지 본다.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('='); const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}
// 실측은 회원 키로(메모리 probe-use-paid-gemini-tier) — OpenAI 는 TIER1 키가 있으면 그것으로
if (process.env.OPENAI_API_KEY_TIER1) process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY_TIER1;
const { HumanMessage } = await import('@langchain/core/messages');
const { assemblePrompt } = await import('../../server/agent/prompt-assembly.js');
const { getSystemInstruction, RENDERER_SECTIONS } = await import('../../server/agent/prompt.js');
const { generateOpenAIChat } = await import('../../server/openai/chat.js');
const { normalizePhysics } = await import('../../lib/physics/params.js');
const { freeBody } = await import('../../lib/physics/model.js');

const RUNS = Number(process.argv[2] ?? 1);
const BASE_REF = process.argv[3] ?? 'HEAD';
const MODEL = 'gpt-6-luna';

const src = execFileSync('git', ['show', `${BASE_REF}:server/agent/prompt.ts`], { encoding: 'utf8' });
const m = src.match(/\n {2}diagram: `([\s\S]*?)`,\n/);
if (!m) { console.error('기준 커밋에서 diagram 조각을 못 찾음'); process.exit(1); }
const oldSection = m[1].replace(/\\`/g, '`').replace(/\\\\/g, '\\');
const newSection = RENDERER_SECTIONS.diagram;
if (oldSection === newSection) { console.error(`A(${BASE_REF})와 B(작업 트리)의 diagram 조각이 같다 — 기준 커밋을 두 번째 인자로`); process.exit(1); }

type Case = { id: string; q: string; n: number; netDeg?: number };
const CASES: Case[] = [
    { id: '30° 위로 당김', q: '마찰 없는 바닥 위 2kg 상자를 수평에서 30° 위로 20N으로 당길 때 자유물체도', n: 9.62, netDeg: 0 },
    { id: '수평 당김+마찰', q: '바닥 위 2kg 상자를 오른쪽으로 10N으로 당기고 마찰력이 4N일 때 자유물체도 그려줘', n: 19.62, netDeg: 0 },
    { id: '엘리베이터', q: '위로 2 m/s²로 가속하는 엘리베이터 바닥에 놓인 2kg 상자의 자유물체도 그려줘', n: 23.62 },
];

const instructionFor = (section: string, q: string) => {
    const msgs = [new HumanMessage(q)];
    const full = assemblePrompt({
        base: getSystemInstruction('Korean', { sourceTurn: false, videoTurn: false }),
        state: { intent: 'physics', messages: msgs, webContent: '', contextInfo: '', needsSearch: false, cardFollowup: '', cardContexts: {}, paperFollowup: false, reformatTurn: false, movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false } as any,
        langName: 'Korean', latestUserText: q, now: new Date(), tz: 'Asia/Seoul', currentDateStr: new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
        cardEntity: { namedEntity: undefined, namedAddress: '' }, hospitalStatus: null,
    });
    if (!full.includes(newSection)) throw new Error('조립 프롬프트에 diagram 조각이 없다 — intent 매핑 확인');
    return { instructions: full.replace(newSection, section), messages: msgs };
};

const judge = (c: Case, text: string): { bad: string[]; note: string } => {
    const blocks = [...text.matchAll(/```json\s*:\s*diagram\s*\n([\s\S]*?)\n```/g)].map(x => { try { return JSON.parse(x[1]); } catch { return null; } });
    const fb = blocks.map(b => normalizePhysics(b)).find(d => d?.type === 'free_body');
    if (!fb || fb.type !== 'free_body') return { bad: [`free_body 없음(블록 ${blocks.length})`], note: '' };
    const n = fb.parameters.forces.find(f => f.kind === 'normal');
    const rawN = blocks.flatMap(b => b?.parameters?.forces ?? []).find((f: any) => f?.kind === 'normal')?.magnitudeN;
    const bad: string[] = [];
    if (!n || n.magnitudeN === undefined || Math.abs(n.magnitudeN - c.n) > 0.1) bad.push(`N ${n?.magnitudeN?.toFixed(2) ?? '없음'}(정답 ${c.n})`);
    const net = freeBody(fb.parameters.forces);
    if (c.netDeg !== undefined && net.netDeg !== null && Math.abs(net.netDeg - c.netDeg) > 1) bad.push(`ΣF 방향 ${net.netDeg.toFixed(1)}°`);
    // 본문이 스스로 계산한 다른 N 을 말하면 카드와 어긋난다
    const said = [...text.replace(/```[\s\S]*?```/g, '').matchAll(/수직항력[^0-9\n]{0,15}(\d+(?:\.\d+)?)\s*N/g)].map(x => Number(x[1]));
    if (said.some(v => Math.abs(v - c.n) > 0.1)) bad.push(`본문 N ${said.join('·')}`);
    return { bad, note: `모델 N ${rawN ?? '비움'} → 카드 ${n?.magnitudeN?.toFixed(2)}${fb.parameters.normal ? `(${fb.parameters.normal})` : ''}` };
};

console.log(`모델 ${MODEL} · 사례 ${CASES.length} × ${RUNS}회 × A/B · A=${BASE_REF} diagram ${oldSection.length}자 · B=작업 트리 ${newSection.length}자\n`);
const fails = { A: 0, B: 0 };
let calls = 0, errors = 0;
for (const c of CASES) for (let r = 0; r < RUNS; r++) {
    const row: string[] = [];
    for (const arm of ['A', 'B'] as const) {
        const { instructions, messages } = instructionFor(arm === 'A' ? oldSection : newSection, c.q);
        calls++;
        let text = '';
        try { text = (await generateOpenAIChat({ model: MODEL, instructions, messages, useWebSearch: false, maxOutputTokens: 2500 })).text; }
        catch (e) { errors++; row.push(`${arm} 호출 오류 ${(e as Error).message.slice(0, 60)}`); continue; }
        const { bad, note } = judge(c, text);
        if (bad.length) fails[arm]++;
        row.push(`${arm} ${bad.length ? '🔴 ' + bad.join(', ') : '✅'} · ${note}`);
        if (process.env.FB_SHOW === '1') console.log(`---- ${c.id} ${arm}\n${text}\n`);
    }
    console.log(`${c.id}${RUNS > 1 ? ` #${r + 1}` : ''}\n   ${row.join('\n   ')}`);
}
const total = CASES.length * RUNS;
console.log(`\nA(${BASE_REF}) 실패 ${fails.A}/${total} · B(작업 트리) 실패 ${fails.B}/${total} · 호출 ${calls}(오류 ${errors})`);
