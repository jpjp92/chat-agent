/** Decisions 의도·보조·검색 질문(v3~v5)과 Gemini 호출 — probe-decisions-v3 · probe-decisions-math 공용(PLAN_DECISION_ROUTER_261019 §21). 문구는 측정 때 고정한 값이다. */
import { INTENT_QUESTIONS_V2 } from './decisions-client.mts';

// §20 f 와 같은 검색 문항
export const SEARCH_Q = [
    { type: 'predicate', name: 'current_info', instructions: 'Does a correct answer depend on facts that change over weeks or months, such as news, prices, schedules, rankings, releases, or a person\'s current status?' },
    { type: 'predicate', name: 'asks_sources', instructions: 'Does the user explicitly ask to search the web, look something up online, or cite sources?' },
    { type: 'predicate', name: 'recent_product', instructions: 'Does the message name or ask about a specific product, model, service, or version that may have been released or updated in the last two years?' },
    { type: 'predicate', name: 'timeless', instructions: 'Is the message about stable knowledge or a method that does not change over time, such as a concept, how-to, recipe, code, math, writing, or general advice?' },
];

// v3 — REF_ROUTER_LABELS 의 "정답일 때 / 아닐 때" 를 짧게. 기준은 "사용자가 무엇을 받고 싶은가"
const V3_CHOICES: [string, string][] = [
    ['drug_info', 'Facts about a specific named drug: effects, side effects, dose, interactions, or whether it can be taken.'],
    ['medical_qa', 'A person\'s own health: symptoms, illness, injury, treatment, how a disease works, or health guideline amounts.'],
    ['pharmacy_search', 'Find a pharmacy: location or opening hours.'],
    ['hospital_search', 'Find a hospital or clinic for people: location, hours, ER, or department.'],
    ['vet_search', 'Find an animal hospital: location or hours.'],
    ['law_search', 'Show the text or list of a Korean statute or article.'],
    ['law_qa', 'What Korean law says about rights, duties, permission, penalties, or handling a dispute.'],
    ['paper_search', 'Find research papers or studies.'],
    ['movie_search', 'Theater showtimes or what is playing now.'],
    ['weather', 'Current weather or a short-term forecast for a place.'],
    ['biology', 'See a 3D structure of a molecule, protein, DNA, or cell.'],
    ['chemistry', 'See a molecule or reaction as a structure or model.'],
    ['physics', 'See a physics simulation of motion, force, waves, or circuits.'],
    ['astronomy', 'See a sky map or where stars, constellations, or planets are in the sky.'],
    ['data_viz', 'See a chart or graph of numbers.'],
    ['general', 'Everything else: explanations, advice, recommendations, procedures, code, writing, chat, and animal care.'],
];
export const V3_INTENT = { type: 'choice', name: 'intent', instructions: 'What does the user want to receive from the latest message? Field words such as pharmacy, law, weather, movie, paper, or star alone do not decide it.', choices: V3_CHOICES.map(([value, description]) => ({ value, description })) };
export const V3_AUX = [
    { type: 'predicate', name: 'subject_animal', instructions: 'Is the health or care question about an animal rather than a person?' },
    { type: 'predicate', name: 'wants_visual', instructions: 'Does the user ask to see a picture, 3D structure, simulation, sky map, or chart?' },
];
export const PAPER_Q = (INTENT_QUESTIONS_V2 as any[]).find(q => q.name === 'paper_source');
// v4 — §21 튜닝 오답 대응: 날씨 현상·행정 절차·육아 일상을 general 로 명시, 시각 질문은 설명과 함께여도 포함, 내리는 기준 0.3
const V4_DESC: Record<string, string> = {
    medical_qa: 'A person\'s own symptoms, illness, injury, or treatment, how a disease works, or adult health guideline amounts.',
    law_qa: 'What Korean law says about rights, duties, permission, penalties, or how to report or respond to a dispute or fraud.',
    weather: 'Current conditions or a forecast for the next few days at a place. Not air quality, typhoons, or seasonal outlooks.',
    biology: 'See the structure of a molecule, protein, DNA, or cell, including when asked to explain that structure.',
    general: 'Everything else: explanations, advice, recommendations, code, writing, chat, animal health and care, baby care routines, insurance and administrative procedures, air quality, typhoons, and seasonal outlooks.',
};
export const V4_INTENT = { ...V3_INTENT, choices: V3_CHOICES.map(([value, description]) => ({ value, description: V4_DESC[value] ?? description })) };
export const V4_AUX = [
    V3_AUX[0],
    { type: 'predicate', name: 'wants_visual', instructions: 'Does the user want something drawn, modeled, shown in 3D, simulated, located in the sky, or charted, even together with an explanation?' },
];
// v5(Gemini 가이드 재검토 11-23) — 애매한 yes/no 에 criteria(true/false 정의). 의도 선택지·검색 문항은 v4 그대로
export const V5_AUX = [
    { ...V4_AUX[0], criteria: { true_description: 'The health, behavior, or care question is about a pet, livestock, or other animal.', false_description: 'It is about a person, or the message is not a health or care question.' } },
    { ...V4_AUX[1], criteria: { true_description: 'The user asks to see, draw, model, simulate, chart, or locate something in the sky, alone or together with an explanation.', false_description: 'The user wants only a text answer: an explanation, list, number, or advice.' } },
];
export const RENDERERS = new Set(['biology', 'chemistry', 'physics', 'astronomy', 'data_viz']);

// 수학 선택지(12-27, §22) — v4 의도 선택지 앞에 더한다
export const MATH_CHOICE = { value: 'math', description: 'Learn or solve mathematics: what a concept means, a proof, a problem whose given values are all in the question, a textbook word problem, or the graph of a formula in x. Not everyday sums, unit conversion, or another science.' };

// gemini-decision-1 — questions 는 이름 키 맵, choice 는 criteria 맵, predicate 는 noul
export async function callGemini(input: string, questions: any[], model = 'gemini-decision-1'): Promise<any> {
    const t0 = Date.now();
    const qmap: Record<string, unknown> = {};
    for (const q of questions) qmap[q.name] = q.type === 'choice'
        ? { type: 'choice', instructions: q.instructions, criteria: Object.fromEntries(q.choices.map((c: any) => [c.value, c.description ?? ''])) }
        : { type: 'noul', instructions: q.instructions, ...(q.criteria ? { criteria: q.criteria } : {}) };
    try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/decisions', {
            method: 'POST', headers: { 'x-goog-api-key': process.env.API_KEY_TIER1!, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, input, questions: qmap }), signal: AbortSignal.timeout(15_000),
        });
        const ms = Date.now() - t0; const body: any = await res.json().catch(() => null);
        if (!res.ok) return { answers: {}, ms, status: res.status, error: `HTTP ${res.status}` };
        const answers: Record<string, any> = {};
        for (const [k, a] of Object.entries<any>(body?.answers ?? {})) answers[k] = a.type === 'choice' ? { choice: a.choice, confidence: a.confidence } : { probability: a.noul, confidence: a.confidence };
        return { answers, ms, status: res.status };
    } catch (e: any) { return { answers: {}, ms: Date.now() - t0, status: 0, error: e?.name ?? 'ERR' }; }
}
