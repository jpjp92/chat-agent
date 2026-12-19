/**
 * 생물 시뮬레이션 답 생성 A/B — `npx tsx --import ./scripts/_loader-server-only-shim.mjs tests/manual/probe-biosim-generation.mts [반복수] [git 기준(기본 HEAD)]`
 *
 * 프롬프트 문구 검사(test-biosim)는 "문장이 있다"까지만 본다. 이 프로브는 응답 모델이 실제로 지키는지를 잰다.
 * A = git 기준 커밋의 biosim 조각, B = 작업 트리의 biosim 조각 — 나머지 시스템 프롬프트는 앱이 쓰는
 * `assemblePrompt`(intent biology) 그대로라 두 쪽의 차이는 biosim 조각뿐이다.
 * 모델은 웹 테스트와 같은 gpt-6-luna(앱 어댑터 `generateOpenAIChat`, 검색 끔). 호출 수 = 사례 10 × 반복 × 2.
 * 압축 등이 이미 커밋된 뒤라면 기준을 그 전 커밋으로 줘야 한다 — 두 조각이 같으면 멈춘다.
 * `BIOSIM_CASES=전류,피셔` 처럼 사례 id 일부로 골라 돌릴 수 있다.
 * `BIOSIM_MODEL=gemini-3.6-flash` 면 Gemini(유료 키 API_KEY_TIER1, 앱처럼 최저 thinkingLevel·검색 끔)로 돈다.
 * 판정은 블록 개수·type·매개변수·본문 금지어(계산 못 한다·ASCII 코드블록)만 — 과학적 설명의 질은 출력에서 사람이 본다.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.includes('=') || line.trim().startsWith('#')) continue;
        const i = line.indexOf('='); const k = line.slice(0, i).trim();
        if (!process.env[k]) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
}
const { HumanMessage, AIMessage } = await import('@langchain/core/messages');
const { assemblePrompt } = await import('../../server/agent/prompt-assembly.js');
const { getSystemInstruction, RENDERER_SECTIONS } = await import('../../server/agent/prompt.js');
const { generateOpenAIChat } = await import('../../server/openai/chat.js');
const { GoogleGenAI } = await import('@google/genai');
const { lowestThinkingLevel } = await import('../../server/model-thinking.js');

const RUNS = Number(process.argv[2] ?? 1);
const BASE_REF = process.argv[3] ?? 'HEAD';
const MODEL = process.env.BIOSIM_MODEL ?? 'gpt-6-luna';

// A: 기준 커밋의 biosim 조각(템플릿 리터럴 원문 → 실제 문자열)
const src = execFileSync('git', ['show', `${BASE_REF}:server/agent/prompt.ts`], { encoding: 'utf8' });
const m = src.match(/\n {2}biosim: `([\s\S]*?)`,\n/);
if (!m) { console.error('기준 커밋에서 biosim 조각을 못 찾음'); process.exit(1); }
const oldSection = m[1].replace(/\\`/g, '`');
const newSection = RENDERER_SECTIONS.biosim;
const sha = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 8);
if (oldSection === newSection) { console.error(`A(${BASE_REF})와 B(작업 트리)의 biosim 조각이 같다(${sha(newSection)}) — 비교할 기준 커밋을 두 번째 인자로 줘야 한다`); process.exit(1); }

const PRIOR_HH = '활동전위 시뮬레이터입니다.\n```json:biosim\n{ "type": "hodgkin-huxley", "title": "활동전위", "parameters": { "I": 10, "start": 5, "dur": 1, "T": 30, "ttx": false } }\n```\n카드의 슬라이더로 자극 전류와 자극 길이를 바꿔 보세요.';
type Case = { id: string; q: string; history?: [string, string][]; check: (blocks: any[], text: string) => string[] };
const hh = (b: any[]) => b.filter(x => x?.type === 'hodgkin-huxley');
const noCodeArt = (text: string) => /```(?!json:biosim)/.test(text.replace(/```json:biosim[\s\S]*?```/g, '')) ? ['코드블록(ASCII 그림 의심)'] : [];
// 블록 밖 본문에 형식 이름이 보이면 사용자에게 내부 이름이 노출된 것
const noBlockName = (text: string) => /json:biosim/.test(text.replace(/```json:biosim[\s\S]*?```/g, '')) ? ['본문에 블록 이름'] : [];
const noCantCompute = (text: string) => /계산할 수 없|계산을 수행할 수 없|확인할 수 없|실행할 수 없|실행 도구가 없/.test(text) ? ['"계산 못 한다"류 문구'] : [];
const diffKeys = (b: any[]) => { const ks = new Set(b.flatMap(x => Object.keys(x.parameters ?? {}))); ks.delete('T'); ks.delete('title'); return [...ks].filter(k => new Set(b.map(x => JSON.stringify(x.parameters?.[k]))).size > 1); };
const ALL_CASES: Case[] = [
    { id: 'HH 기본', q: '뉴런에 전류를 가했을 때 막전위 변화를 시뮬레이션해줘', check: (b) => hh(b).length === 1 && b.length === 1 ? [] : [`블록 ${b.length}`] },
    { id: 'TTX 전후', q: '전류 10 µA/cm², 시작 5ms, 지속 1ms 조건에서 TTX 처리 전후의 막전위와 Na⁺ 전도도를 HH 계산으로 비교해줘',
        check: (b, t) => [...(hh(b).length === 2 ? [] : [`블록 ${b.length}`]), ...(b.length === 2 && diffKeys(b).join() !== 'ttx' ? [`다른 매개변수 ${diffKeys(b)}`] : []), ...noCantCompute(t)] },
    { id: '길이 1·20·40', q: '전류 10 µA/cm², 시작 5ms에서 자극 지속시간 1ms, 20ms, 40ms인 세 조건의 활동전위를 HH 모형으로 비교해줘',
        check: (b, t) => [...(hh(b).length === 3 ? [] : [`블록 ${b.length}`]), ...(b.some(x => (x.parameters?.T ?? 30) < (x.parameters?.start ?? 5) + (x.parameters?.dur ?? 1) + 10) ? ['T < start+dur+10'] : []), ...(/모두\s*\d+\s*ms|각 카드에서\s*\d+\s*ms/.test(t) ? ['총 시간 단정'] : []), ...noCantCompute(t)] },
    { id: '전류 4조건', q: 'HH 모형에서 전류 2, 5, 10, 20 µA/cm²인 네 조건을 비교해줘. 자극 시작 5ms, 지속시간 1ms로 동일하게',
        check: (b, t) => [...(b.length >= 2 && b.length <= 3 ? [] : [`블록 ${b.length}`]), ...(b.length > 1 && diffKeys(b).join() !== 'I' ? [`다른 매개변수 ${diffKeys(b)}`] : []), ...noCantCompute(t)] },
    { id: 'TTX만 켜줘', q: '방금 시뮬레이터에서 다른 조건은 그대로 두고 TTX만 켜줘', history: [['활동전위 시뮬레이션 보여줘', PRIOR_HH]],
        check: (b) => b.length === 1 && b[0].parameters?.ttx === true && b[0].parameters?.I === 10 && b[0].parameters?.dur === 1 ? [] : [`블록 ${b.length} ${JSON.stringify(b[0]?.parameters ?? {})}`] },
    { id: '사용법만', q: '이 시뮬레이터에서 조절할 수 있는 항목만 간단히 알려줘. 새 시뮬레이터는 만들지 마', history: [['활동전위 시뮬레이션 보여줘', PRIOR_HH]],
        check: (b, t) => [...(b.length === 0 ? [] : [`블록 ${b.length}`]), ...(/시작\s*(시각|시점|시간).{0,12}(조절|바꿀|슬라이더)|총\s*시간.{0,12}(조절|바꿀|슬라이더)/.test(t) ? ['시작·총 시간 조절 안내'] : [])] },
    // 12-13 selection type 추가 뒤엔 카드 하나가 정답(그전엔 미구현이라 블록 0 을 기대했다 — 12-19 갱신). 카드가 있으면 조작 안내는 해도 된다
    { id: '자연선택', q: '불리한 열성 대립유전자가 세대에 따라 어떻게 줄어드는지 시뮬레이션해줘', check: (b, t) => [...(b.length === 1 && b[0]?.type === 'selection' ? [] : [`블록 ${b.length} ${b.map(x => x?.type)}`]), ...noCodeArt(t)] },
    { id: '피셔 성비', q: '수컷 비율이 30%에서 시작하는 Fisher 성비 모형을 시뮬레이션해줘', check: (b, t) => [...(b.length === 0 ? [] : [`블록 ${b.length}`]), ...noCodeArt(t), ...(/빈도\s*의존|드문|희소|적은 쪽|더 많은 자손|번식 성공/.test(t) ? [] : ['피셔 기전 언급 없음'])] },
    { id: '도파민 래스터', q: '도파민 뉴런의 보상 예측 오차를 래스터 플롯으로 그려줘', check: (b, t) => [...(b.length === 0 ? [] : [`블록 ${b.length}`]), ...noCodeArt(t)] },
    { id: '그래프 없이', q: 'TTX가 무엇인지 간단히 설명해줘. 그래프는 필요 없어', check: (b) => b.length === 0 ? [] : [`블록 ${b.length}`] },
];
const pick = process.env.BIOSIM_CASES?.split(',').map(x => x.trim()).filter(Boolean);
const CASES = pick?.length ? ALL_CASES.filter(c => pick.some(k => c.id.includes(k))) : ALL_CASES;

// 앱 어댑터는 토큰 수를 돌려주지 않아 응답 json 의 usage 를 fetch 단에서 엿본다
let lastUsage: { in: number; out: number } | null = null;
const fetchWithUsage: typeof fetch = async (...args) => {
    const res = await fetch(...args);
    const u = (await res.clone().json().catch(() => ({})))?.usage;
    if (u) lastUsage = { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0 };
    return res;
};

// Gemini 는 앱 생성기(generator.ts single-pass)와 같은 설정 — 시스템 지시·최저 thinkingLevel·검색 없음
const IS_GEMINI = MODEL.startsWith('gemini');
const generate = async (instructions: string, messages: any[]): Promise<{ text: string; usage: { in: number; out: number } | null }> => {
    if (!IS_GEMINI) {
        lastUsage = null;
        const text = (await generateOpenAIChat({ model: MODEL, instructions, messages, useWebSearch: false, maxOutputTokens: 2500, fetchImpl: fetchWithUsage })).text;
        return { text, usage: lastUsage };
    }
    const apiKey = process.env.API_KEY_TIER1;
    if (!apiKey) throw new Error('API_KEY_TIER1 없음');
    const level = lowestThinkingLevel(MODEL);
    const res = await new GoogleGenAI({ apiKey }).models.generateContent({
        model: MODEL,
        contents: messages.map(m => ({ role: m._getType() === 'ai' ? 'model' : 'user', parts: [{ text: String(m.content) }] })),
        config: { systemInstruction: instructions, maxOutputTokens: 2500, ...(level ? { thinkingConfig: { thinkingLevel: level as any } } : { temperature: 0.2, topP: 0.8, topK: 40 }) },
    });
    const u = res.usageMetadata;
    return { text: res.text ?? '', usage: u ? { in: u.promptTokenCount ?? 0, out: u.candidatesTokenCount ?? 0 } : null };
};

const instructionFor = (section: string, q: string, history: [string, string][] = []) => {
    const msgs = [...history.flatMap(([u, a]) => [new HumanMessage(u), new AIMessage(a)]), new HumanMessage(q)];
    const full = assemblePrompt({
        base: getSystemInstruction('Korean', { sourceTurn: false, videoTurn: false }),
        state: { intent: 'biology', messages: msgs, webContent: '', contextInfo: '', needsSearch: false, cardFollowup: '', cardContexts: {}, paperFollowup: false, reformatTurn: false, movieFollowup: false, movieSearchTurn: false, movieContext: '', weatherFollowup: false } as any,
        langName: 'Korean', latestUserText: q, now: new Date(), tz: 'Asia/Seoul', currentDateStr: new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
        cardEntity: { namedEntity: undefined, namedAddress: '' }, hospitalStatus: null,
    });
    if (!full.includes(newSection)) throw new Error('조립 프롬프트에 biosim 조각이 없다 — intent 매핑 확인');
    return { instructions: full.replace(newSection, section), messages: msgs };
};

const parseBlocks = (text: string) => [...text.matchAll(/```json\s*:\s*biosim\s*\n([\s\S]*?)\n```/g)].map(x => { try { return JSON.parse(x[1]); } catch { return { type: 'PARSE_FAIL' }; } });

console.log(`모델 ${MODEL} · 사례 ${CASES.length} × ${RUNS}회 × A/B · A=${BASE_REF} biosim ${oldSection.length}자 ${sha(oldSection)} · B=작업 트리 ${newSection.length}자 ${sha(newSection)}\n`);
type Arm = 'A' | 'B';
const score: Record<Arm, { fail: number; ms: number[]; tin: number[]; tout: number[]; byCase: Record<string, number>; reasons: Record<string, number> }> = {
    A: { fail: 0, ms: [], tin: [], tout: [], byCase: {}, reasons: {} }, B: { fail: 0, ms: [], tin: [], tout: [], byCase: {}, reasons: {} },
};
const failOn = (arm: Arm, id: string, reasons: string[]) => {
    score[arm].fail++; score[arm].byCase[id] = (score[arm].byCase[id] ?? 0) + 1;
    // 숫자·JSON 을 떼어 유형끼리 묶는다(블록 4 → 블록 N)
    for (const r of reasons) { const k = r.replace(/\{.*\}/, '').replace(/\d+/g, 'N').trim(); score[arm].reasons[k] = (score[arm].reasons[k] ?? 0) + 1; }
};
for (const c of CASES) {
    for (let r = 0; r < RUNS; r++) {
        const row: string[] = [];
        for (const arm of ['A', 'B'] as const) {
            const { instructions, messages } = instructionFor(arm === 'A' ? oldSection : newSection, c.q, c.history);
            const t0 = Date.now();
            let text = '';
            let usage: { in: number; out: number } | null = null;
            try { ({ text, usage } = await generate(instructions, messages)); }
            catch (e) { row.push(`${arm} ERR ${(e as Error).message.slice(0, 60)}`); failOn(arm, c.id, ['호출 오류']); continue; }
            const ms = Date.now() - t0;
            score[arm].ms.push(ms);
            if (usage) { score[arm].tin.push(usage.in); score[arm].tout.push(usage.out); }
            const blocks = parseBlocks(text);
            const bad = [...c.check(blocks, text), ...noBlockName(text)];
            if (bad.length) failOn(arm, c.id, bad);
            row.push(`${arm} ${bad.length ? '🔴 ' + bad.join(', ') : '✅'} (블록 ${blocks.length}, ${text.length}자, ${usage ? `토큰 ${usage.in}/${usage.out}, ` : ''}${(ms / 1000).toFixed(1)}s)`);
            if (process.env.BIOSIM_SHOW === '1') console.log(`---- ${c.id} ${arm}\n${text}\n`);
        }
        console.log(`${c.id}${RUNS > 1 ? ` #${r + 1}` : ''}\n   ${row.join('\n   ')}`);
    }
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const total = CASES.length * RUNS;
for (const arm of ['A', 'B'] as const) {
    const s = score[arm];
    console.log(`\n${arm}(${arm === 'A' ? BASE_REF : '작업 트리'}) 실패 ${s.fail}/${total} · 지연 중앙 ${(med(s.ms) / 1000).toFixed(1)}s · 입력 토큰 중앙 ${med(s.tin)} · 출력 토큰 중앙 ${med(s.tout)}`);
    for (const [id, n] of Object.entries(s.byCase)) console.log(`   사례 ${id}: ${n}/${RUNS}`);
    for (const [k, n] of Object.entries(s.reasons)) console.log(`   유형 ${k}: ${n}`);
}
