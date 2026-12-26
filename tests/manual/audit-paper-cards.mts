/**
 * 저장된 논문 카드의 관련성 점검(PAPER-04) — 유료 호출 0, 읽기만.
 * `npx tsx tests/manual/audit-paper-cards.mts <표본 저장 경로> [일수=60]`
 *
 * 카드마다 직전 질문·검색어·논문 제목을 표본 파일에 쓴다. 판정은 사람이 제목을 읽고 한다 —
 * 용어 겹침으로는 곁가지를 못 가른다(probe-paper-relevance.mts 머리말). 화면 출력은 집계뿐이다.
 */
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('=');
        const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}

const OUT = process.argv[2];
if (!OUT || !/^\/tmp\/|\/reference\/|tests\/manual\/data\//.test(OUT)) throw new Error('표본은 /tmp · reference/ · tests/manual/data/ 에만 쓴다(대화 원문)');
const DAYS = Number(process.argv[3] ?? 60);

type Row = { session_id: string; role: string; content: string; created_at: string };
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const since = new Date(Date.now() - DAYS * 864e5).toISOString();
const rows: Row[] = [];
for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('chat_messages').select('session_id,role,content,created_at')
        .gte('created_at', since).order('created_at', { ascending: true }).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (!data || data.length < 1000) break;
}

const lastQuestion = new Map<string, string>();
const cards: Record<string, unknown>[] = [];
let broken = 0;
for (const r of rows) {
    if (r.role === 'user') { lastQuestion.set(r.session_id, r.content); continue; }
    for (const m of r.content.matchAll(/```json:paper\s*([\s\S]*?)```/g)) {
        try {
            const card = JSON.parse(m[1]);
            cards.push({ at: r.created_at, question: (lastQuestion.get(r.session_id) ?? '').slice(0, 300), prose: r.content.replace(/```json:[\s\S]*?```/g, ''), card });
        } catch { broken++; }
    }
}
fs.writeFileSync(OUT, JSON.stringify(cards, null, 1));
console.log(`최근 ${DAYS}일 논문 카드 ${cards.length}개 (깨진 JSON ${broken}개)`);
