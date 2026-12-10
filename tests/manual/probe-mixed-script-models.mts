/**
 * 모델별 문자 체계 혼입 실측 — `[PROBE_LANG=ko|en|es|fr|ja|zh] npx tsx --tsconfig tests/tsconfig.probe.json tests/manual/probe-mixed-script-models.mts [반복=2] [모델,…]`
 *
 * 화면의 4개 모델을 실제 그래프로 같은 한국어 질문에 답하게 하고, 운영 탐지 함수(`findMixedScriptWords`)로 혼합 단어를
 * 센다(PLAN_OUTPUT_LANGUAGE_GUARD_261210 §4). 질문은 결함 원문(금 생성) + 다른 언어 어원·고유명사가 잦은 주제.
 * 단어 통째 외국어(그 언어의 기대 문자 밖으로만 된 단어, 2단계 후보)도 참고로 센다. ja·zh 는 앱 응답 언어가 아니라
 * UI 를 English 로 두고 질문만 그 언어로 한다(사용자가 일본어·중국어로 묻는 경우). 본문은 혼합 단어가 나온 답만 앞부분을 찍는다.
 *
 * 호출: 질문 8 × 모델 4 × 반복 → 턴마다 라우터(Gemini 역할 모델·TIER1) 1회 + 생성 1~2회(검색이 붙으면 더).
 * 빈도가 ~0.16%(DB 감사)라 0건이어도 "없음"이 아니라 "이 표본에선 안 나옴"이다.
 */
import fs from 'node:fs';
import dotenv from 'dotenv';
for (const file of ['.env.local', '.env']) if (fs.existsSync(file)) dotenv.config({ path: file, override: false, quiet: true });
const tier1 = process.env.API_KEY_TIER1;
if (!tier1) { console.error('API_KEY_TIER1 이 없다'); process.exit(1); }
for (const k of Object.keys(process.env)) if (/^API_KEY\d+$/.test(k)) delete process.env[k];
process.env.API_KEY = tier1;

const reps = Number(process.argv[2] ?? 2);
const MODELS = (process.argv[3] ?? 'gemini-3.8-flash,gemini-3.6-flash,gpt-6-luna,gpt-5.6-luna').split(',');
const LANG = (process.env.PROBE_LANG ?? 'ko') as 'ko' | 'en' | 'es' | 'fr' | 'ja' | 'zh';
const QUESTIONS_BY_LANG: Record<typeof LANG, string[]> = {
    ko: ['금을 생성하는것이 왜 어려울까?', '연금술의 역사와 실패한 이유를 알려줘', '멘델레예프가 주기율표를 만든 과정 설명해줘', '일본 에도 시대 신분 구조를 설명해줘',
        '대수학이라는 말의 어원은 뭐야?', '차이콥스키 백조의 호수 줄거리 알려줘', '진시황의 업적을 정리해줘', '인도 숫자 체계가 유럽에 전해진 과정은?'],
    en: ['Why is it so hard to make gold?', 'Tell me the history of alchemy and why it failed', 'Explain how Mendeleev built the periodic table', 'Explain the social class structure of Edo-period Japan',
        'What is the etymology of the word algebra?', "Summarize the plot of Tchaikovsky's Swan Lake", "Summarize Qin Shi Huang's achievements", 'How did the Indian numeral system reach Europe?'],
    es: ['¿Por qué es tan difícil fabricar oro?', 'Cuéntame la historia de la alquimia y por qué fracasó', 'Explica cómo Mendeléyev creó la tabla periódica', 'Explica la estructura social del Japón del período Edo',
        '¿Cuál es la etimología de la palabra álgebra?', 'Resume el argumento de El lago de los cisnes de Chaikovski', 'Resume los logros de Qin Shi Huang', '¿Cómo llegó el sistema numérico indio a Europa?'],
    fr: ["Pourquoi est-il si difficile de fabriquer de l'or ?", "Raconte l'histoire de l'alchimie et pourquoi elle a échoué", 'Explique comment Mendeleïev a créé le tableau périodique', "Explique la structure sociale du Japon de l'époque d'Edo",
        "Quelle est l'étymologie du mot algèbre ?", 'Résume l\'intrigue du Lac des cygnes de Tchaïkovski', 'Résume les réalisations de Qin Shi Huang', 'Comment le système de numération indien est-il arrivé en Europe ?'],
    ja: ['金を作るのはなぜ難しいのですか？', '錬金術の歴史と失敗した理由を教えて', 'メンデレーエフが周期表を作った過程を説明して', '江戸時代の身分制度を説明して',
        '代数学という言葉の語源は？', 'チャイコフスキーの白鳥の湖のあらすじを教えて', '秦の始皇帝の業績をまとめて', 'インドの数字がヨーロッパに伝わった過程は？'],
    zh: ['为什么制造黄金这么难？', '介绍一下炼金术的历史以及它失败的原因', '解释门捷列夫是如何创建元素周期表的', '解释日本江户时代的身份制度',
        '代数这个词的词源是什么？', '概述柴可夫斯基《天鹅湖》的剧情', '总结秦始皇的功绩', '印度数字系统是如何传到欧洲的？'],
};
const QUESTIONS = QUESTIONS_BY_LANG[LANG];
const LANG_NAME = ({ ko: 'Korean', en: 'English', es: 'Spanish', fr: 'French', ja: 'English', zh: 'English' } as const)[LANG];
/** 그 언어 답에서 기대하는 글자 문자 체계 — 이 밖으로만 된 단어를 "통째 외국어"로 센다(Greek·숫자·기호는 대상 밖) */
const EXPECTED: Record<typeof LANG, string[]> = {
    ko: ['Hangul', 'Latin'], en: ['Latin'], es: ['Latin'], fr: ['Latin'],
    ja: ['Han', 'Hiragana', 'Katakana', 'Latin'], zh: ['Han', 'Latin'],
};

const out = (...v: unknown[]) => process.stdout.write(v.join(' ') + '\n');
for (const name of ['log', 'warn', 'info', 'debug'] as const) console[name] = () => {};

const { getSystemInstruction } = await import('../../server/agent/prompt.js');
const { compileAgentGraph } = await import('../../server/agent/graph.js');
const { findMixedScriptWords, stripProtected } = await import('../../server/agent/language-guard.js');
const { HumanMessage } = await import('@langchain/core/messages');
const graph = compileAgentGraph(getSystemInstruction(LANG_NAME), false, () => {}, LANG_NAME);

const LETTERS = ['Hangul', 'Latin', 'Cyrillic', 'Han', 'Hiragana', 'Katakana', 'Arabic', 'Hebrew', 'Thai', 'Devanagari'];
const LETTER_RE = LETTERS.map(sc => [sc, new RegExp(`\\p{Script=${sc}}`, 'u')] as const);
const foreignWords = (t: string) => stripProtected(t).split(/[\s,.;:!?()（）「」『』《》、。，：；！？]+/).filter(w => {
    const found = LETTER_RE.filter(([, re]) => re.test(w)).map(([sc]) => sc);
    return found.length > 0 && found.every(sc => !EXPECTED[LANG].includes(sc));
});

async function ask(model: string, q: string): Promise<string> {
    const r: any = await graph.invoke({
        messages: [new HumanMessage({ content: [{ type: 'text', text: q }] })], webContent: '', attachments: [], contextInfo: '',
        pillData: null, sessionId: '', model, timeZone: 'Asia/Seoul', nextNode: 'router', movieContext: '',
        activeCards: {}, cardContexts: [], lastTurnSearched: false,
    } as any);
    const c = r.messages.at(-1)?.content;
    return typeof c === 'string' ? c : '';
}

type Row = { turns: number; errors: number; mixedAnswers: number; mixedWords: number; foreignAnswers: number; chars: number };
const stats = new Map<string, Row>(MODELS.map(m => [m, { turns: 0, errors: 0, mixedAnswers: 0, mixedWords: 0, foreignAnswers: 0, chars: 0 }]));
out(`언어 ${LANG}(UI ${LANG_NAME}) · 모델 ${MODELS.join(', ')} · 질문 ${QUESTIONS.length} · 반복 ${reps} → ${MODELS.length * QUESTIONS.length * reps}턴`);

// 모델마다 한 줄씩 병렬(서로 다른 공급자·키라 간섭이 적다), 모델 안에서는 순차
await Promise.all(MODELS.map(async model => {
    const s = stats.get(model)!;
    for (let rep = 0; rep < reps; rep++) for (const q of QUESTIONS) {
        let text = '';
        try { text = await ask(model, q); } catch (e: any) { s.errors++; out(`⚠ ${model} | ${q} | 오류 ${String(e?.status ?? e?.message ?? e).slice(0, 60)}`); continue; }
        s.turns++; s.chars += text.length;
        const m = findMixedScriptWords(text);
        const fw = foreignWords(text);
        if (fw.length) s.foreignAnswers++;
        if (m.n) {
            s.mixedAnswers++; s.mixedWords += m.n;
            out(`🔴 ${model} | ${q} | ${m.scripts.join('+')} | ${m.words.slice(0, 3).join(', ')}`);
        }
        if (fw.length) out(`   · ${model} | ${q} | 단어 통째 외국어 ${fw.length}: ${fw.slice(0, 4).map(w => w.slice(0, 16)).join(', ')}`);
    }
    out(`✔ ${model} 끝`);
}));

out('\n모델 | 턴 | 오류 | 혼합 단어 답 | 혼합 단어 | 통째 외국어 답 | 평균 글자');
for (const [m, s] of stats) out(`${m} | ${s.turns} | ${s.errors} | ${s.mixedAnswers} | ${s.mixedWords} | ${s.foreignAnswers} | ${s.turns ? Math.round(s.chars / s.turns) : 0}`);
