/**
 * 저장된 답의 문자 체계 혼입 감사 — `npx tsx tests/manual/audit-mixed-script.mts [일수=30]`
 *
 * 호출 0(DB 읽기만). 운영 탐지 함수(`findMixedScriptWords`)로 assistant 답을 훑어 건수·문자 체계·날짜(KST)·
 * trace 유무와 **문제 단어만** 출력한다 — 본문은 찍지 않는다. trace 가 있으면 LangSmith 에서 모델을 본다.
 * 1단계 그림자 기록(`[turn].mixedScript`) 이전 답의 빈도를 재는 용도다(PLAN_OUTPUT_LANGUAGE_GUARD_261210 §2).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { findMixedScriptWords } from '../../server/agent/language-guard';

const env = Object.fromEntries(readFileSync('.env.local', 'utf-8').split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const db = createClient(env.SUPABASE_URL, env.SUPABASE_KEY);
const days = Number(process.argv[2] ?? 30);
const since = new Date(Date.now() - days * 86400e3).toISOString();

const rows: { created_at: string; content: string; trace_id: string | null }[] = [];
for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('chat_messages').select('created_at, content, trace_id')
        .eq('role', 'assistant').gte('created_at', since).order('created_at').range(from, from + 999);
    if (error) { console.error(error.message); process.exit(1); }
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
}

const kst = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
let hits = 0;
const byScript = new Map<string, number>();
for (const r of rows) {
    const m = findMixedScriptWords(r.content);
    if (!m.n) continue;
    hits++;
    for (const s of m.scripts) byScript.set(s, (byScript.get(s) ?? 0) + 1);
    console.log(`${kst(r.created_at)} | ${m.scripts.join('+')} | ${m.words.slice(0, 3).map(w => w.slice(0, 24)).join(', ')} | ${r.trace_id ? `trace ${r.trace_id}` : 'trace 없음'}`);
}
console.log(`\n최근 ${days}일 assistant 답 ${rows.length}건 · 혼합 단어가 있는 답 ${hits}건 (${rows.length ? (hits / rows.length * 100).toFixed(2) : 0}%)`);
for (const [s, c] of byScript) console.log(`  ${s}: ${c}`);
