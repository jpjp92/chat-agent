/**
 * 저장된 json:biosim 블록 점검 — `node tests/manual/audit-biosim-blocks.mjs [시작 ISO 시각]`
 *
 * 응답 모델이 실제로 낸 블록을 본다(프롬프트 문구 검사로는 모델 품질을 못 잰다). 본문은 출력하지 않고
 * 블록의 type·title·parameters 만 — 사용자 대화 내용이 터미널에 남지 않게.
 *   - 미구현 type(지어낸 type) 표시
 *   - 한 답에 블록이 여럿이면(조건 비교) 서로 다른 매개변수 이름을 세어, 2개 이상 다르면 경고
 *     (TTX 전후 비교는 ttx 만, 전류 비교는 I 만 달라야 한다 — 관찰 시간 T 는 dur 를 따라 바뀔 수 있어 뺀다)
 *   - 블록 4개 이상(프롬프트 상한 3) 경고
 */
import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(readFileSync('.env.local', 'utf-8').split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const db = createClient(env.SUPABASE_URL, env.SUPABASE_KEY);
const since = process.argv[2] ?? new Date(Date.now() - 24 * 3600e3).toISOString();
// 구현 type 은 params.ts 의 BIOSIM_TYPES 에서 읽는다 — 손으로 적어 두면 type 이 늘 때 진짜 블록을 "미구현" 으로 표시한다
const KNOWN = new Set([...(readFileSync('lib/biosim/params.ts', 'utf-8').match(/BIOSIM_TYPES = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map(m => m[1]));
if (!KNOWN.size) throw new Error('BIOSIM_TYPES 를 params.ts 에서 못 읽음');

const { data, error } = await db.from('chat_messages').select('created_at, content')
    .eq('role', 'assistant').ilike('content', '%json:biosim%').gte('created_at', since).order('created_at');
if (error) { console.error(error.message); process.exit(1); }

let warn = 0;
for (const r of data ?? []) {
    const blocks = [...r.content.matchAll(/```json\s*:\s*biosim\s*\n([\s\S]*?)\n```/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } });
    const kst = new Date(new Date(r.created_at).getTime() + 9 * 3600e3).toISOString().slice(5, 16);
    const notes = [];
    if (blocks.some(b => !b)) notes.push('JSON 파싱 실패');
    if (blocks.some(b => b && !KNOWN.has(b.type))) notes.push('미구현 type');
    if (blocks.length > 3) notes.push(`블록 ${blocks.length}개(상한 3)`);
    if (blocks.length > 1 && blocks.every(Boolean)) {
        const keys = new Set(blocks.flatMap(b => Object.keys(b.parameters ?? {}))); keys.delete('T');
        const differ = [...keys].filter(k => new Set(blocks.map(b => JSON.stringify(b.parameters?.[k]))).size > 1);
        if (differ.length !== 1) notes.push(`다른 매개변수 ${differ.length}개(${differ.join(',') || '없음'})`);
    }
    if (notes.length) warn++;
    console.log(`${notes.length ? '⚠️' : '✅'} ${kst} 블록 ${blocks.length}${notes.length ? ' — ' + notes.join(' · ') : ''}`);
    for (const b of blocks) if (b) console.log(`     ${b.type} "${b.title ?? ''}" ${JSON.stringify(b.parameters ?? {})}`);
}
console.log(`\n답 ${data?.length ?? 0}개 · 경고 ${warn}`);
