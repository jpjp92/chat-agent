/**
 * 병원 종별·진료과를 누가 더 잘 고르나 — `npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-hospital-type.mts [반복=2]`
 * 지금 방식(고른 모델이 병원 도구의 칸을 채움: gemini-3.5-flash-lite · gpt-6-luna) vs gemini-decision-2(보기에서 고름).
 *
 * 도구 칸은 앱의 실제 병원 도구에 넣어 DB 로 나가는 조건(종별·진료과 코드)으로 채점한다 — 코드의 바로잡기까지 포함.
 * 정답은 측정 전에 정했고 결과를 보고 고치지 않는다. 여럿이면 어느 것이나 맞다. '-' 는 비워 두는 것이 맞다는 뜻.
 * Decisions 채택 기준: 두 방식 모두보다 문항 기준 40개 중 3개 이상 더 맞고(반복 모두 맞아야 1개), 확신(0.7↑) 오답 0.
 * HT_ARMS=모델,모델 로 좁히고, HT_HOLDOUT=1 이면 처음 보는 10문항을 더한다(따로 센다).
 * HT_NEAR=1 이면 대신 역·장소 16문항만 — 기준 장소까지 맞아야 정답이다(도구 칸 두 모델 × 16 × 2번 = 64회, 약 $0.06 추정).
 * 호출: 40 × 반복 × 모델 3 = 240회, 약 $0.2 추정. 유료 키(TIER1). HT_DRY=1 이면 호출 없이 채점 경로만 확인한다. 원자료는 OUT.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
for (const k of Object.keys(process.env)) if (/^API_KEY\d*$/.test(k)) delete process.env[k];
process.env.API_KEY = process.env.API_KEY_TIER1; process.env.GEMINI_PAID_FIRST = 'true';
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY_TIER1;
process.env.LANGSMITH_TRACING = 'false'; process.env.LANGCHAIN_TRACING_V2 = 'false';

const { hospitalTool, splitPlace } = await import('../../server/agent/hospital-tool.ts');
const { getLocalFunctionTool } = await import('../../server/agent/local-tool-registry.ts');
const { generateOpenAIChat } = await import('../../server/openai/chat.ts');
const { runLangChainPath } = await import('../../server/agent/nodes/langchain-path.ts');
const { getSystemInstruction } = await import('../../server/agent/prompt.ts');
const { assemblePrompt } = await import('../../server/agent/prompt-assembly.ts');
const { HumanMessage } = await import('@langchain/core/messages');
const { callGemini } = await import('./decisions-intents.mts');

type Pick = { type: string; subject: string; near?: string };
/** [질문, 맞는 종별, 맞는 진료과, 맞는 기준 장소(HT_NEAR 문항만)] */
const CASES: [string, string, string, string?][] = [
    ['강남 내과', '-', '내과'], ['강남 치과', '치과', '-'], ['강남 소아과 의원', '의원', '소아청소년과'], ['광진구 병원', '-', '-'],
    ['서울 종합병원 알려줘', '종합병원', '-'], ['서울에서 큰 병원 알려줘', '종합병원|상급종합|-', '-'], ['대구 대학병원', '상급종합', '-'],
    ['이빨 아픈데 분당에 갈 만한 데 있어?', '치과', '-'], ['한방 말고 정형외과로 송파구에서 찾아줘', '-', '정형외과'],
    ['애가 열나는데 마포구 근처 병원 알려줘', '-', '소아청소년과'], ['해운대 한의원', '한의원', '-'], ['대전 한방병원 찾아줘', '한방병원', '-'],
    ['수원 요양병원', '요양병원', '-'], ['종로구 보건소 어디야', '보건소', '-'], ['눈이 침침한데 노원구 병원 추천해줘', '-', '안과'],
    ['허리 아픈데 강서구 병원 어디로 가?', '-', '정형외과|신경외과|재활의학과|마취통증의학과|신경과'], ['서초 피부과 전문 병원', '-|병원', '피부과'],
    ['강남 성형외과', '-', '성형외과'], ['인천 서구 이비인후과', '-', '이비인후과'], ['목이 부었어 은평구 병원 찾아줘', '-', '이비인후과|내과'],
    ['임산부가 다닐 병원 용인에서 찾아줘', '-', '산부인과'], ['우울증 상담받을 병원 관악구에 있어?', '-', '정신건강의학과'], ['경기도 정신병원', '정신병원', '-|정신건강의학과'],
    ['신경과 말고 신경외과, 대전 서구', '-', '신경외과'], ['교정 잘하는 치과 강남', '치과|치과의원', '-|치과교정과'], ['임플란트 할 곳 천안', '치과|치과의원|-', '-|치과보철과|구강악안면외과|치주과|통합치의학과'],
    ['사랑니 뽑을 데 일산', '치과|치과의원|-', '-|구강악안면외과'], ['서울아산병원 어디야', '-|상급종합', '-'], ['신촌 세브란스병원 위치', '-|상급종합', '-'],
    ['청주 응급실 있는 병원', '-|종합병원', '-|응급의학과'], ['성북구 동네 의원', '의원', '-'], ['분당 통증의학과', '-', '마취통증의학과'], ['제주시 비뇨기과', '-', '비뇨의학과'],
    ['Find an ENT clinic in Gangnam', '-|의원', '이비인후과'], ['I need a dentist in Mapo', '치과|치과의원', '-'], ['송도 건강검진 받을 곳', '-', '-|가정의학과|내과'],
    ['부천 물리치료 잘하는 데', '-', '-|재활의학과|정형외과|마취통증의학과'], ['광주에서 침 맞을 곳', '한의원|한방병원', '-|침구과'], ['당뇨 관리할 병원 전주', '-', '내과'], ['서울 조산원', '조산원', '-'],
];
/** 도구 설명을 고친 뒤 처음 재는 문항(12-29) — 위 40개에 맞춰 고친 것인지 본다 */
const HOLDOUT: typeof CASES = [
    ['강북구 정형외과', '-', '정형외과'], ['어깨가 결려서 한약 지으러 갈 데, 대구 수성구', '한의원|한방병원', '-'], ['부산 종합병원', '종합병원', '-'],
    ['아이 이가 썩었어 안양에서 어디 가?', '치과|치과의원', '-|소아치과'], ['포항 보건소 찾아줘', '보건소', '-'], ['귀에서 소리가 나는데 강릉 병원', '-', '이비인후과'],
    ['서울 대학병원 중에 괜찮은 데', '상급종합', '-'], ['김해 치과병원', '치과병원', '-'], ['지금 갈 수 있는 청주 병원 알려줘', '-', '-'], ['Dermatologist near Haeundae', '-', '피부과'],
];
/** 기준 장소(near_place) — 뒤의 일곱은 장소가 아니라 지역이나 병원 이름이라 비워야 맞다 */
const NEAR: typeof CASES = [
    ['강남역 내과', '-', '내과', '강남역'], ['코엑스 근처 치과', '치과|치과의원', '-', '코엑스'], ['부산 서면역에서 가까운 정형외과', '-', '정형외과', '서면역'], ['판교역 소아과 알려줘', '-', '소아청소년과', '판교역'],
    ['전북대학교 근처 병원', '-', '-', '전북대학교|전북대'], ['홍대입구역 피부과', '-', '피부과', '홍대입구역|홍대입구|홍대'], ['잠실 롯데월드타워 주변 안과', '-', '안과', '롯데월드타워|잠실 롯데월드타워'],
    ['군자역 한의원', '한의원', '-', '군자역'], ['ENT clinic near Seoul Station', '-|의원', '이비인후과', '서울역'],
    ['역삼동 내과', '-', '내과', '-'], ['수원시 팔달구 이비인후과', '-', '이비인후과', '-'], ['해운대 근처 피부과', '-', '피부과', '-|해운대|해운대해수욕장|해운대역'], ['서울대병원 어디야', '-|상급종합', '-', '-'], ['집 근처 내과 노원구', '-', '내과', '-'],
    ['강남 치과', '치과', '-', '-'], ['교정 잘하는 치과 강남', '치과|치과의원', '-|치과교정과', '-'],
];
if (process.env.HT_NEAR === '1') CASES.splice(0, CASES.length, ...NEAR);
const TUNED = CASES.length;
if (process.env.HT_HOLDOUT === '1') CASES.push(...HOLDOUT);
const right = (p: Pick, [, type, subject, near]: typeof CASES[number]) => type.split('|').includes(p.type) && subject.split('|').includes(p.subject) && (near === undefined || near.split('|').includes(p.near ?? '-'));

const TYPE: Record<string, string> = { '01': '상급종합', '11': '종합병원', '21': '병원', '28': '요양병원', '29': '정신병원', '31': '의원', '41': '치과병원', '51': '치과의원', '51,41': '치과', '11,01': '종합병원', '61': '조산원', '71': '보건소', '72': '보건지소', '92': '한방병원', '93': '한의원' };
const SUBJECT: Record<string, string> = { '01': '내과', '02': '신경과', '03': '정신건강의학과', '04': '외과', '05': '정형외과', '06': '신경외과', '07': '심장혈관흉부외과', '08': '성형외과', '09': '마취통증의학과', '10': '산부인과', '11': '소아청소년과', '12': '안과', '13': '이비인후과', '14': '피부과', '15': '비뇨의학과', '16': '영상의학과', '21': '재활의학과', '23': '가정의학과', '24': '응급의학과', '50': '구강악안면외과', '51': '치과보철과', '52': '치과교정과', '53': '소아치과', '54': '치주과', '55': '치과보존과', '61': '통합치의학과', '80': '한방내과', '85': '침구과', '86': '한방재활의학과' };

/** 도구 칸 → 앱이 DB 에 보내는 조건. 네트워크는 여기서만 바꿔 끼운다(모델 호출이 모두 끝난 뒤). */
async function toPick(args: Record<string, unknown>): Promise<Pick> {
    const real = globalThis.fetch;
    let sent: URLSearchParams | undefined;
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.includes('hira_hospitals')) sent = new URL(url).searchParams;   // 마지막 = 간판 조건이 없는 쪽
        return new Response(JSON.stringify([{ ykiho: 'x', name: 'x', address: 'x', cl_name: 'x', doctors: 1, as_of: '2026-09-30' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    try { await hospitalTool.invoke(Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== '')) as never); } catch (e) { return { type: `오류 ${(e as Error).message.slice(0, 40)}`, subject: '?' }; } finally { globalThis.fetch = real; }
    if (!sent) return { type: '조회 안 함', subject: '?' };
    const cl = sent.get('cl_code')?.replace(/^in\.\(|\)$/g, '') ?? '', sub = sent.get('subjects')?.replace(/^cs\.\{|\}$/g, '') ?? '';
    const stem = (sent.getAll('name').find(v => v.startsWith('ilike')) && !args.hospital_name) ? '이름으로 거름' : '-';
    // "대학병원" 은 상급종합 + 이름에 대학이 있는 종합병원 — 정답표의 상급종합과 같은 뜻으로 센다
    if (sent.getAll('or').some(v => v.includes('cl_code.eq.01'))) return { type: '상급종합', subject: sub ? SUBJECT[sub] ?? sub : stem };
    return { type: cl ? TYPE[cl] ?? cl : '-', subject: sub ? SUBJECT[sub] ?? sub : stem };
}

const QUESTIONS = [
    { type: 'choice', name: 'type', instructions: 'Which kind of medical institution does the user explicitly ask for? Judge the institution kind only, never the medical department.', choices: [
        { value: '-', description: 'No kind is named: just "병원", a symptom, a medical department, or the name of one specific hospital.' },
        { value: '상급종합', description: 'University or tertiary hospital: 대학병원, 상급종합병원.' }, { value: '종합병원', description: 'General hospital: 종합병원.' },
        { value: '의원', description: 'Small local clinic: the user says 의원.' }, { value: '치과', description: 'Dentistry: a dentist, teeth, or any dental treatment.' },
        { value: '한의원', description: 'Korean medicine clinic: 한의원, acupuncture, herbal medicine.' }, { value: '한방병원', description: 'Korean medicine hospital: 한방병원.' },
        { value: '요양병원', description: 'Long-term care hospital: 요양병원.' }, { value: '정신병원', description: 'Psychiatric hospital: 정신병원.' },
        { value: '보건소', description: 'Public health center: 보건소.' }, { value: '조산원', description: 'Midwifery center: 조산원.' },
    ] },
    { type: 'choice', name: 'subject', instructions: 'Which medical department does the user need, either named or clearly implied by the symptom or patient? A department the user rejects ("X 말고") does not count.', choices: [
        { value: '-', description: 'No department is named or implied, or it is dentistry or Korean medicine.' },
        ...Object.entries({ 내과: 'Internal medicine, chronic disease such as diabetes.', 신경과: 'Neurology.', 정신건강의학과: 'Psychiatry, depression, counseling.', 외과: 'General surgery.', 정형외과: 'Orthopedics: bones, joints, back.', 신경외과: 'Neurosurgery.', 심장혈관흉부외과: 'Thoracic and cardiac surgery.', 성형외과: 'Plastic surgery.', 마취통증의학과: 'Pain clinic: 통증의학과.', 산부인과: 'Obstetrics and gynecology, pregnancy.', 소아청소년과: 'Pediatrics: a sick child.', 안과: 'Eyes.', 이비인후과: 'Ear, nose, throat.', 피부과: 'Skin.', 비뇨의학과: 'Urology: 비뇨기과.', 영상의학과: 'Radiology.', 재활의학과: 'Rehabilitation, physical therapy.', 가정의학과: 'Family medicine, checkups.', 응급의학과: 'Emergency room.' })
            .map(([value, description]) => ({ value, description })),
    ] },
];

if (process.env.HT_DRY === '1') {
    const seen = await Promise.resolve([
        { sido_name: '서울특별시', sigungu_name: '강남구', subject: '치과' }, { sido_name: '서울특별시', hospital_type: '피부과' }, { sido_name: '서울특별시', subject: '소아과', hospital_type: '의원' },
        { sido_name: '서울특별시', hospital_type: '병원', subject: null }, { sido_name: '서울특별시', hospital_name: '서울아산병원' }, { sido_name: '서울특별시', subject: '척추과' }, { sido_name: '서울특별시', near_place: '강남역', subject: '내과' },
    ]);
    for (const a of seen) console.log(JSON.stringify(a), '→', JSON.stringify(await toPick(a)));
    const known = new Set(['-', ...Object.values(TYPE), ...Object.values(SUBJECT)]);
    console.log('문항', CASES.length, '· 표에 없는 정답', CASES.flatMap(([, t, s]) => [...t.split('|'), ...s.split('|')]).filter(v => !known.has(v)));
    process.exit(0);
}

const reps = Number(process.argv[2] ?? 2), OUT = process.env.OUT ?? 'hospital-type.json';
const now = new Date(), base = getSystemInstruction('Korean');
const dateStr = now.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const turn = (q: string) => {
    const state = { messages: [new HumanMessage(q)], intent: 'hospital_search', pillData: null, webContent: '', contextInfo: '', movieContext: '', activeCards: {}, cardContexts: {} };
    return { state, finalInstruction: assemblePrompt({ base, state, langName: 'Korean', latestUserText: q, now, tz: 'Asia/Seoul', currentDateStr: dateStr, cardEntity: null, hospitalStatus: null } as never) };
};
type Answer = { args?: Record<string, unknown>; pick?: Pick; conf?: number };
const ARMS: Record<string, (q: string) => Promise<Answer>> = {
    'gemini-3.5-flash-lite': async (q) => {
        const { messages } = await runLangChainPath({ ...turn(q), resolvedModel: 'gemini-3.5-flash-lite', apiKey: process.env.API_KEY_TIER1!, systemInstructionBase: base, useLangChain: true, sdkSuccess: false, isYoutubeRequest: false, hasVideoData: false, langName: 'Korean' } as never) as { messages: { tool_calls?: { args: Record<string, unknown> }[] }[] };
        return { args: messages[0]?.tool_calls?.[0]?.args };
    },
    'gpt-6-luna': async (q) => {
        const { state, finalInstruction } = turn(q);
        let args: Record<string, unknown> | undefined;
        const tool = { ...getLocalFunctionTool('hospital_search')!, execute: async (a: Record<string, unknown>) => { args = a; return '```json:hospital\n{"query":"x","count":1,"hospitals":[{"name":"x"}]}\n```'; } };
        await generateOpenAIChat({ model: 'gpt-6-luna', messages: state.messages, instructions: finalInstruction, useWebSearch: false, maxOutputTokens: 4096, functionTool: tool } as never);
        return { args };
    },
    'gemini-decision-2': async (q) => {
        const c = await callGemini(q, QUESTIONS, 'gemini-decision-2');
        if (c.error) throw new Error(c.error);
        return { pick: { type: c.answers.type?.choice ?? '?', subject: c.answers.subject?.choice ?? '?' }, conf: Math.min(c.answers.type?.confidence ?? 0, c.answers.subject?.confidence ?? 0) };
    },
};

const log = console.log; console.log = () => {};   // 앱 경로의 진행 로그를 가린다
const raw = Object.fromEntries(await Promise.all(Object.entries(ARMS).filter(([name]) => !process.env.HT_ARMS || process.env.HT_ARMS.split(',').includes(name)).map(async ([name, ask]) => {
    const rows: (Answer & { i: number; ms: number; error?: string })[] = [];
    for (let r = 0; r < reps; r++) for (const [i, c] of CASES.entries()) {
        const t = Date.now();
        try { const a = await ask(c[0]); rows.push({ i, ms: Date.now() - t, ...a, ...(a.args || a.pick ? {} : { error: '도구를 부르지 않음' }) }); }
        catch (e) { rows.push({ i, ms: Date.now() - t, error: String((e as Error).message).slice(0, 120) }); }
        // 처음부터 연달아 실패하면 요청이 잘못된 것 — 남은 호출을 쓰지 않는다
        if (rows.length === 3 && rows.every(x => x.error)) return [name, rows];
    }
    return [name, rows];
}))) as Record<string, (Answer & { i: number; ms: number; error?: string })[]>;
for (const rows of Object.values(raw)) for (const row of rows) if (row.args) row.pick = { ...await toPick(row.args), near: row.args.hospital_name ? undefined : splitPlace(row.args.near_place as string, row.args.dong_name as string).near };
console.log = log;
fs.writeFileSync(OUT, JSON.stringify(raw, null, 1));

for (const [name, rows] of Object.entries(raw)) {
    const good = (x: typeof rows[number]) => !!x.pick && right(x.pick, CASES[x.i]);
    const solidIn = (from: number, to: number) => CASES.filter((_, i) => i >= from && i < to && rows.filter(x => x.i === i).length === reps && rows.filter(x => x.i === i).every(good)).length;
    const ms = rows.filter(x => !x.error).map(x => x.ms).sort((a, b) => a - b), at = (p: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))];
    log(`\n■ ${name} — 문항 ${solidIn(0, TUNED)}/${TUNED}(반복 모두 정답)${CASES.length > TUNED ? ` · 처음 보는 문항 ${solidIn(TUNED, CASES.length)}/${CASES.length - TUNED}` : ''} · 호출 ${rows.filter(good).length}/${rows.length} · 오류 ${rows.filter(x => x.error).length}`
        + (name.includes('decision') ? ` · 확신 오답 ${rows.filter(x => !good(x) && (x.conf ?? 0) >= 0.7).length}` : '') + ` · 지연 p50 ${at(0.5)} · p90 ${at(0.9)}ms`);
    for (const x of rows.filter(x => !good(x))) log(`  ${x.error ?? `${x.pick?.type}/${x.pick?.subject}${x.pick?.near ? `@${x.pick.near}` : ''}`}${x.conf !== undefined ? ` (${x.conf.toFixed(2)})` : ''} 기대 ${CASES[x.i][1]}/${CASES[x.i][2]}${CASES[x.i][3] ? `@${CASES[x.i][3]}` : ''} | ${CASES[x.i][0]}`);
}
process.exit(0);
