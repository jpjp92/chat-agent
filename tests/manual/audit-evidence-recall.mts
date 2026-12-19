/**
 * 멀티턴 근거 복원 0단계 — 운영 대화 측정(PLAN_EVIDENCE_RECALL_261217 §3). 유료 호출 0, 읽기만.
 * `npx tsx tests/manual/audit-evidence-recall.mts [일수=60] [표본 저장 경로]`
 *
 * ① 검색 답(출처 있는 assistant) 바로 다음 후속 턴 중 출처 없이 답한 비율
 * ② 수작업 판정용 표본 — 저장소 밖 경로에만 쓴다(대화 원문. reference/ 나 스크래치)
 * ③ 검색 턴 뒤 대화가 10개 창(history.ts limit)을 넘겨 이어지는 비율 — 근거가 창 밖으로 밀리는 대화
 * ④ 후속 턴에 서버가 받는 직전 10개 메시지 글자 수 분포
 *
 * .env.local 의 Supabase(서비스 키) — 지금 실제로 쓰는 dev 프로젝트. 출력은 집계뿐, 원문은 표본 파일에만.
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

const DAYS = Number(process.argv[2] ?? 60);
const SAMPLE_OUT = process.argv[3];
if (SAMPLE_OUT && !/^\/tmp\/|\/reference\//.test(SAMPLE_OUT)) throw new Error('표본은 저장소 밖(/tmp/…) 이나 reference/ 에만 쓴다');
const WINDOW = 10;

type Row = { session_id: string; role: 'user' | 'assistant'; content: string; grounding_sources: unknown; created_at: string };
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const since = new Date(Date.now() - DAYS * 864e5).toISOString();
const rows: Row[] = [];
for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('chat_messages').select('session_id,role,content,grounding_sources,created_at')
        .gte('created_at', since).order('created_at', { ascending: true }).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (!data || data.length < 1000) break;
}

const sources = (r: Row) => Array.isArray(r.grounding_sources) ? r.grounding_sources as { title?: string; uri?: string }[] : [];
const hasCard = (r: Row) => /```json:/.test(r.content);
const bySession = new Map<string, Row[]>();
for (const r of rows) (bySession.get(r.session_id) ?? bySession.set(r.session_id, []).get(r.session_id)!).push(r);

let searched = 0, followups = 0, noSearch = 0, noSearchCard = 0, outOfWindow = 0;
const histChars: number[] = [];
const samples: unknown[] = [];
for (const msgs of bySession.values()) {
    for (let i = 0; i < msgs.length; i++) {
        const a = msgs[i];
        if (a.role !== 'assistant' || sources(a).length === 0) continue;
        searched++;
        if (msgs.length - 1 - i > WINDOW) outOfWindow++;
        const u = msgs[i + 1], b = msgs[i + 2];
        if (u?.role !== 'user' || b?.role !== 'assistant') continue;
        followups++;
        histChars.push(msgs.slice(Math.max(0, i + 2 - WINDOW), i + 2).reduce((n, m) => n + m.content.length, 0));
        if (sources(b).length > 0) continue;
        noSearch++;
        if (hasCard(b)) noSearchCard++;
        samples.push({
            prevAnswer: a.content.slice(0, 900), prevSources: sources(a).slice(0, 6).map(s => s.title ?? s.uri),
            followup: u.content.slice(0, 300), answer: b.content.slice(0, 900), answerHasCard: hasCard(b), at: b.created_at.slice(0, 10),
        });
    }
}
const pct = (n: number, d: number) => d ? `${(100 * n / d).toFixed(1)}%` : '-';
const q = (xs: number[], p: number) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
console.log(`기간 ${DAYS}일 · 메시지 ${rows.length} · 세션 ${bySession.size}`);
console.log(`① 검색 답 ${searched} · 바로 다음 후속 턴 ${followups} · 그중 출처 없이 답함 ${noSearch} (${pct(noSearch, followups)}) — 카드 답 ${noSearchCard}`);
console.log(`③ 검색 답 뒤 대화가 ${WINDOW}개 창을 넘겨 이어짐 ${outOfWindow}/${searched} (${pct(outOfWindow, searched)})`);
console.log(`④ 후속 턴 직전 ${WINDOW}개 메시지 글자 수 — 중앙 ${q(histChars, 0.5)} · p90 ${q(histChars, 0.9)} · 최대 ${q(histChars, 1)}`);
if (SAMPLE_OUT) {
    fs.writeFileSync(SAMPLE_OUT, JSON.stringify(samples, null, 1));
    console.log(`② 표본 ${samples.length}건 → ${SAMPLE_OUT} (저장소 밖)`);
}
