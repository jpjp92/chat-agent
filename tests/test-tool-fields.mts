/**
 * 도구 입력 칸 대조 하니스 — `npx tsx tests/test-tool-fields.mts`
 *
 * 같은 도구의 명세가 두 벌이다: Gemini 는 zod 스키마, GPT 는 `local-tool-registry.ts` 의 `parameters`.
 * 한쪽에만 칸을 더하면 오류 없이 그 칸만 사라진다(12-27: GPT 병원 검색에서 진료과가 빠짐).
 * 새 도구 파일이 여기 없거나 GPT 명세에 없어도 실패한다.
 * 약·법령 도구가 `server-only` 를 끌어와 react-server 조건으로 자기 자신을 다시 띄운다. 네트워크 호출 없음.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

if (!process.env.__TOOL_FIELDS_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname], {
        stdio: 'inherit', env: { ...process.env, SUPABASE_URL: 'http://localhost:1', SUPABASE_KEY: 'test-key', __TOOL_FIELDS_CHILD: '1' },
    });
    process.exit(r.status ?? 1);
}

const { getLocalFunctionTool } = await import('../server/agent/local-tool-registry');
const { arxivTool } = await import('../server/agent/arxiv-tool');
const { searchDrugInfoTool } = await import('../server/agent/drug-info-tool');
const { hospitalTool } = await import('../server/agent/hospital-tool');
const { lawTool } = await import('../server/agent/law-tool');
const { movieTool } = await import('../server/agent/movie-tool');
const { paperTool } = await import('../server/agent/paper-tool');
const { pharmacyTool } = await import('../server/agent/pharmacy-tool');
const { vetTool } = await import('../server/agent/vet-tool');
const { weatherTool } = await import('../server/agent/weather-tool');

let pass = 0, fail = 0;
const check = (label: string, ok: boolean, detail?: unknown) => {
    if (ok) { pass++; console.log(`  ✅ ${label}`); }
    else { fail++; console.log(`  ❌ ${label}`, detail ?? ''); }
};

type Field = { safeParse: (v: unknown) => { success: boolean } };
type Spec = { type?: string; enum?: string[]; anyOf?: Spec[] };

/** internal = 모델이 채우지 않고 서버가 넣는 칸 — GPT 명세에 있으면 안 된다 */
const TOOLS: Record<string, { tool: { schema: unknown }; intents: string[]; internal?: string[] }> = {
    'arxiv-tool.ts': { tool: arxivTool, intents: ['arxiv_search'], internal: ['recent_months'] },
    'drug-info-tool.ts': { tool: searchDrugInfoTool, intents: ['drug_info'], internal: ['reference_search'] },
    'hospital-tool.ts': { tool: hospitalTool, intents: ['hospital_search'] },
    'law-tool.ts': { tool: lawTool, intents: ['law_search', 'law_qa'], internal: ['interpret_with_gemini', 'default_mode'] },
    'movie-tool.ts': { tool: movieTool, intents: ['movie_search'] },
    'paper-tool.ts': { tool: paperTool, intents: ['paper_search'], internal: ['recent_months', 'question'] },
    'pharmacy-tool.ts': { tool: pharmacyTool, intents: ['pharmacy_search'] },
    'vet-tool.ts': { tool: vetTool, intents: ['vet_search'] },
    'weather-tool.ts': { tool: weatherTool, intents: ['weather'] },
};

const files = fs.readdirSync(new URL('../server/agent/', import.meta.url)).filter((f) => f.endsWith('-tool.ts'));
check('도구 파일이 모두 대조 표에 있다', files.sort().join() === Object.keys(TOOLS).sort().join(), files);
const registry = fs.readFileSync(new URL('../server/agent/local-tool-registry.ts', import.meta.url), 'utf8');
const registered = [...registry.matchAll(/^ {8}intent: '(\w+)'/gm)].map((m) => m[1]).sort();
check('GPT 명세의 의도가 모두 대조 표에 있다', registered.join() === Object.values(TOOLS).flatMap((t) => t.intents).sort().join(), registered);

for (const [file, { tool, intents, internal = [] }] of Object.entries(TOOLS)) {
    const shape = (tool.schema as { shape: Record<string, Field> }).shape;
    check(`${file}: 내부 칸 예외가 실제 칸이다`, internal.every((k) => k in shape), internal);
    const zodKeys = Object.keys(shape).filter((k) => !internal.includes(k)).sort();
    for (const intent of intents) {
        const spec = (getLocalFunctionTool(intent)?.parameters.properties ?? {}) as Record<string, Spec>;
        const gptKeys = Object.keys(spec).sort();
        check(`${intent}: 두 명세의 칸이 같다`, zodKeys.length > 0 && zodKeys.join() === gptKeys.join(), {
            GPT에_없음: zodKeys.filter((k) => !gptKeys.includes(k)), zod에_없음: gptKeys.filter((k) => !zodKeys.includes(k)),
        });
        // null 은 도구에 넘기기 전에 빠진다 — zod 가 꼭 받아야 하는 칸이 null 이면 조회가 통째로 실패한다
        const dropped = gptKeys.filter((k) => spec[k].anyOf?.some((s) => s.type === 'null') && shape[k] && !shape[k].safeParse(undefined).success);
        check(`${intent}: zod 필수 칸은 GPT 에서도 비울 수 없다`, dropped.length === 0, dropped);
        const refused = gptKeys.flatMap((k) => [spec[k], ...(spec[k].anyOf ?? [])].flatMap((s) => s.enum ?? []).filter((v) => shape[k] && !shape[k].safeParse(v).success).map((v) => `${k}=${v}`));
        check(`${intent}: GPT 가 고를 수 있는 값은 zod 도 받는다`, refused.length === 0, refused);
    }
}

console.log(`\n통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
