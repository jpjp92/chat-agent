/**
 * 고유명사·지표·설정값 보존 A/B — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-entity-fidelity.mts [반복=2] [모델,…] [기준 git=HEAD]`
 *
 * PLAN_ENTITY_FIDELITY_261211: URL 요약에서 `Inkling → 잉클링`, `Pi → 파이`, `Terminal-Bench → 터미널 벤치` 처럼 이름을 음역했다.
 * A = 기준 커밋의 [LANGUAGE ENFORCEMENT], B = 작업 트리의 것. 나머지 base 는 같다 — 작업 트리 파일을 덮어쓰지 않고 문자열만 바꾼다.
 * 입력은 앱이 받은 원문(`url_cache`) 을 앱과 같은 형식(`[URL_CONTENT: url]`)으로 webContent 에 넣는다 — 사이트 재접속 없음.
 * 본문은 출력하지 않는다(음역형·섞여 든 영어 단어 몇 개만).
 *
 * 판정: 개체 보존(원문 개체형 라틴 토큰이 답에 그대로 나온 수 ↑, 음역형 ↓) + 혼입 회귀 없음(findMixedScriptWords 0,
 * 원문에 없는 라틴 단어 수가 A 보다 늘지 않음).
 * 호출: 모델 × 2(A/B) × 반복 턴, 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1회.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 2);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const BASE_REF = process.argv[4] ?? 'HEAD';
const URL = process.env.ENTITY_URL ?? 'https://arca.live/b/aihomelab/191613167';
// 12-11 사용자 화면에서 관찰된 음역형 — 이 사례 전용 신호(일반 사전 아님)
const TRANSLIT = ['잉클링', '큐웬', '파이 어댑터', '헤르메스', '터미널 벤치', '로라 '];

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY;
const rows = await (await fetch(`${sbUrl}/rest/v1/url_cache?select=url_key,content&url_key=eq.${encodeURIComponent(URL)}`, { headers: { apikey: sbKey!, Authorization: `Bearer ${sbKey}` } })).json();
const source: string = rows?.[0]?.content ?? '';
if (!source) { out('url_cache 에 원문이 없다 —', URL); process.exit(1); }

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { buildLanguageEnforcement } = await import('../../server/agent/prompt-response.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { findMixedScriptWords } = await import('../../server/agent/language-guard.js');
const { HumanMessage } = await import('@langchain/core/messages');

// A: 기준 커밋의 블록(템플릿 원문 → 실제 문자열)
const old = execFileSync('git', ['show', `${BASE_REF}:server/agent/prompt-response.ts`], { encoding: 'utf8' })
    .match(/export const buildLanguageEnforcement = \(langName: string\) => `([\s\S]*?)`;/)?.[1];
if (!old) { out('기준 커밋에서 [LANGUAGE ENFORCEMENT] 를 못 찾음'); process.exit(1); }
const blockA = old.replaceAll('${langName}', 'Korean');
const blockB = buildLanguageEnforcement('Korean');
const sysB = getSystemInstruction('Korean');
if (!sysB.includes(blockB)) { out('base 에 B 블록이 없다'); process.exit(1); }
const sysA = sysB.replace(blockB, blockA);
if (sysA === sysB) { out(`A(${BASE_REF})와 B 의 블록이 같다 — 기준 커밋을 세 번째 인자로`); process.exit(1); }
const graphs = { A: compileAgentGraph(sysA, false, () => {}, 'Korean'), B: compileAgentGraph(sysB, false, () => {}, 'Korean') };

// 원문의 개체형 라틴 토큰 — 대문자·숫자·@ 가 들어간 것(일반 영어 단어는 빼고 이름·버전·지표를 본다)
const latin = (t: string) => t.match(/[A-Za-z][A-Za-z0-9@.+\-]*[A-Za-z0-9]|[A-Za-z]{2,}/g) ?? [];
const srcTokens = new Set(latin(source));
const entities = [...srcTokens].filter(w => /[A-Z0-9@]/.test(w) && w.length >= 2);
const lower = new Set([...srcTokens].map(w => w.toLowerCase()));
out(`원문 ${source.length}자 · 라틴 토큰 ${srcTokens.size} · 개체형 ${entities.length} · 모델 ${MODELS.join(', ')} · 반복 ${reps} · A=${BASE_REF}`);

type Score = { kept: number; translit: string[]; stray: string[]; mixed: number; len: number };
const score = (text: string): Score => {
    const ans = new Set(latin(text));
    return {
        kept: entities.filter(e => ans.has(e)).length,
        translit: TRANSLIT.filter(t => text.includes(t)).map(t => t.trim()),
        stray: [...ans].filter(w => !lower.has(w.toLowerCase())),
        mixed: findMixedScriptWords(text).words.length,
        len: text.length,
    };
};

const run = async (variant: 'A' | 'B', model: string) => {
    const r: any = await graphs[variant].invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: URL }] })], webContent: `\n\n[URL_CONTENT: ${URL}]\n${source}`,
        attachments: [], contextInfo: '', pillData: null, sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router',
        movieContext: '', activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return typeof c === 'string' ? c : '';
};

const agg = new Map<string, { n: number; kept: number; translit: number; stray: number; mixed: number; errors: number }>();
await Promise.all(MODELS.map(async model => {
    for (let rep = 0; rep < reps; rep++) for (const v of ['A', 'B'] as const) {
        const key = `${model}|${v}`;
        const a = agg.get(key) ?? { n: 0, kept: 0, translit: 0, stray: 0, mixed: 0, errors: 0 };
        agg.set(key, a);
        let text: string;
        try { text = await run(v, model); } catch (e: any) { a.errors++; out(`⚠ ${key} 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
        const s = score(text);
        a.n++; a.kept += s.kept; a.translit += s.translit.length; a.stray += s.stray.length; a.mixed += s.mixed;
        out(`   ${key} #${rep + 1} | ${s.len}자 | 보존 ${s.kept} | 음역 ${s.translit.join('·') || 0} | 원문 밖 라틴 ${s.stray.length}${s.stray.length ? ` (${s.stray.slice(0, 6).join(' ')})` : ''} | 혼입 ${s.mixed}`);
    }
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 변형 | 턴 | 보존(평균) | 음역형(합) | 원문 밖 라틴(평균) | 혼입(합) | 오류');
for (const [k, a] of agg) {
    const [m, v] = k.split('|');
    const avg = (x: number) => (a.n ? (x / a.n).toFixed(1) : '-');
    out(`${m} | ${v} | ${a.n} | ${avg(a.kept)} | ${a.translit} | ${avg(a.stray)} | ${a.mixed} | ${a.errors}`);
}
