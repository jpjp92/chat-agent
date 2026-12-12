'use client';

import { useEffect, useState } from 'react';
import ChatMessage from '../../../components/ChatMessage';
import { CRYSTAL_SAMPLES, CRYSTAL_STORED_BLOCKS } from '../../../lib/crystal/samples';
import { Role, type Language, type Message } from '../../../types';

// 표본 — 대표 입력(lib/crystal/samples)은 JSON 으로 직렬화, 저장 블록은 모델이 낸 원문 그대로. 사용자 대화 아님
type Sample = { note: string; kind: 'crystal' | 'smiles' | 'bio'; block: string };
// 분자 — 크기별(원자 수 작은 것 → 큰 것). 그림이 카드 폭에 맞춰 늘어나 작은 분자가 지나치게 커지는지 본다
const MOLECULES: [string, string, string][] = [
    ['acetone', '아세톤', 'CC(=O)C'],
    ['aspirin', '아스피린', 'CC(=O)OC1=CC=CC=C1C(=O)O'],
    ['caffeine', '카페인', 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C'],
    ['glucose', '포도당', 'C(C1C(C(C(C(O1)O)O)O)O)O'],
    ['cholesterol', '콜레스테롤', 'CC(C)CCCC(C)C1CCC2C1(CCC3C2CC=C4C3(CCC(C4)O)C)C'],
    ['atp', 'ATP', 'C1=NC(=C2C(=N1)N(C=N2)C3C(C(C(O3)COP(=O)(O)OP(=O)(O)OP(=O)(O)O)O)O)N'],
    ['paclitaxel', '파클리탁셀', 'CC1=C2C(C(=O)C3(C(CC4C(C3C(C(C2(C)C)(CC1OC(=O)C(C(C5=CC=CC=C5)NC(=O)C6=CC=CC=C6)O)O)OC(=O)C7=CC=CC=C7)(CO4)OC(=O)C)O)C)OC(=O)C'],
];
const SAMPLES: Record<string, Sample> = {
    ...Object.fromEntries(Object.entries(CRYSTAL_SAMPLES).map(([k, v]) => [k, { note: `결정 ${v.title} — 대표 입력`, kind: 'crystal', block: JSON.stringify(v, null, 2) }])),
    ...Object.fromEntries(Object.entries(CRYSTAL_STORED_BLOCKS).map(([k, v]) => [`stored-${k}`, { note: `결정 ${k} — 저장 블록 원문`, kind: 'crystal', block: v }])),
    ...Object.fromEntries(MOLECULES.map(([k, name, smiles]) => [`mol-${k}`, { note: `분자 ${name}`, kind: 'smiles', block: JSON.stringify({ smiles, text: name }, null, 2) }])),
    // 고분자 반복 단위(`*` 2개) — 괄호 + n 모양 확인(PLAN_POLYMER_REPEAT_UNIT_261212). name 이 표(lib/polymer-units)에 있으면 표 SMILES 로 그린다
    ...Object.fromEntries(([
        ['pe', '폴리에틸렌', 'Polyethylene', '*CC*'], ['ps', '폴리스타이렌', 'Polystyrene', '*CC(*)c1ccccc1'], ['nylon66', '나일론-6,6', 'Nylon 6,6', '*NCCCCCCNC(=O)CCCCC(=O)*'],
        ['pet', 'PET', 'Polyethylene terephthalate', '*OCCOC(=O)c1ccc(cc1)C(=O)*'], ['cellulose', '셀룰로오스', 'Cellulose', '*OC1C(O)C(O)C(O*)C(CO)O1'], ['ptfe', '테플론', 'PTFE', '*C(F)(F)C(F)(F)*'],
        ['kevlar', '케블라', 'Kevlar', '*Nc1ccc(cc1)C(=O)*'], ['pla', '폴리락트산', 'Polylactic acid', '*CC(=O)O*'], ['amylose', '아밀로스', 'Amylose', '*OC1C(O)C(O)C(O*)C(CO)O1'],
        ['pmma', 'PMMA', 'Poly(methyl methacrylate)', '*CC(C)(C(=O)OC)C*'], ['rubber', '천연고무', 'Natural rubber', '*CC(C)=CC*'],
        // 표 밖(모델 SMILES + AI 생성 배지)
        ['unknown', '폴리비닐부티랄', 'Polyvinyl butyral', '*CC1CC(*)OC(CCC)O1'],
    ] as const).map(([k, text, name, smiles]) => [`poly-${k}`, { note: `고분자 ${text}`, kind: 'smiles', block: JSON.stringify({ smiles, text, name }, null, 2) }])),
    // 생물 3D 는 RCSB 에서 받아 그린다(네트워크 필요) — 첫 시점 확인용: DNA(긴 나선)·헤모글로빈(구형)·콜라겐(아주 긴 막대)
    ...Object.fromEntries(([['dna', '1BNA', 'B-DNA Dodecamer'], ['hemoglobin', '4HHB', 'Hemoglobin'], ['collagen', '1BKV', 'Collagen'], ['insulin', '4INS', 'Insulin']] as const)
        .map(([k, pdbId, name]) => [`bio-${k}`, { note: `생물 3D ${name}`, kind: 'bio', block: JSON.stringify({ type: 'pdb', title: name, data: { pdbId, name } }, null, 2) }])),
};

// 본문 길이 — 말풍선은 내용 폭으로 줄어든다. none(카드만)·short·long(최대 폭) 에서 카드 폭이 같아야 한다(hasFixedCard)
type Body = 'none' | 'short' | 'long';
const BODIES: Body[] = ['none', 'short', 'long'];
const LONG = [
    '카드는 이상적인 입방정 모형입니다. 원자 좌표와 결합, 배위수는 구조 유형과 격자 상수로 계산했습니다.',
    '실제 물질은 온도와 조성에 따라 팔면체가 기울거나 격자가 늘어날 수 있습니다. 그래서 카드의 격자 상수는 대표 실측값이고, 결합 길이도 그 값에서 나온 이상적인 거리입니다.',
    '2×2×2 로 바꾸면 이웃한 단위격자가 어떻게 이어지는지 볼 수 있습니다. 회전은 드래그로, 처음 각도는 시점 초기화로 돌아옵니다.',
].join('\n\n');
const compose = ({ kind, block }: Sample, body: Body) => {
    const card = '```json:' + kind + '\n' + block + '\n```';
    if (body === 'none') return card;
    if (body === 'short') return `결정구조입니다.\n\n${card}\n\n카드는 이상적인 입방정 모형입니다.`;
    return `결정구조입니다.\n\n${card}\n\n${LONG}`;
};

type State = { sample: string; body: Body; theme: 'light' | 'dark'; lang: Language };
const DEFAULT: State = { sample: 'srtio3', body: 'none', theme: 'light', lang: 'ko' };
// 스크립트(tests/manual/shoot-card-preview.py)는 URL 만 바꿔 찍는다 — 클릭 순서에 기대지 않게
const fromUrl = (): State => {
    const q = new URLSearchParams(window.location.search);
    const pick = <T extends string>(v: string | null, ok: readonly T[], d: T) => (ok as readonly string[]).includes(v ?? '') ? v as T : d;
    return {
        sample: q.get('sample') && SAMPLES[q.get('sample')!] ? q.get('sample')! : DEFAULT.sample,
        body: pick(q.get('body'), BODIES, DEFAULT.body),
        theme: pick(q.get('theme'), ['light', 'dark'] as const, DEFAULT.theme),
        lang: pick(q.get('lang'), ['ko', 'en', 'es', 'fr'] as const, DEFAULT.lang),
    };
};

export default function CardPreview() {
    const [s, setS] = useState<State | null>(null);
    useEffect(() => { setS(fromUrl()); }, []);

    useEffect(() => {
        if (!s) return;
        const q = new URLSearchParams({ sample: s.sample, body: s.body, theme: s.theme, lang: s.lang });
        window.history.replaceState(null, '', `?${q}`);
        const html = document.documentElement;
        const before = html.classList.contains('dark');
        html.classList.toggle('dark', s.theme === 'dark');
        return () => { html.classList.toggle('dark', before); };
    }, [s]);

    if (!s) return null;
    const set = (p: Partial<State>) => setS(prev => prev && { ...prev, ...p });
    const message: Message = { id: `preview-${s.sample}-${s.body}`, role: Role.MODEL, content: compose(SAMPLES[s.sample], s.body), timestamp: 0 };
    const chip = (on: boolean) => `px-2.5 py-1 rounded-lg border ${on ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-slate-300 dark:border-white/20'}`;

    return (
        // 앱 배경과 같게(App.tsx) — 반투명 카드는 배경이 비쳐 보여 회색 바탕에선 실제와 달라 보였다
        <div className="min-h-screen text-slate-900 dark:text-[#e3e3e3]" style={{ background: s.theme === 'dark'
            ? 'radial-gradient(ellipse at top left, #1a2b5c 0%, transparent 60%), radial-gradient(ellipse at bottom right, #0f1e3d 0%, transparent 55%), linear-gradient(160deg, #080d1a 0%, #0f1830 100%)'
            : 'linear-gradient(135deg, #f0f2ff 0%, #eef2ff 40%, #e6fff7 100%)' }}>
            <div data-preview-controls className="px-4 pt-3 pb-2 flex flex-wrap items-center gap-2 text-[11px] border-b border-slate-200 dark:border-white/10">
                <b>카드 미리보기</b>
                <select value={s.sample} onChange={e => set({ sample: e.target.value })} className="bg-transparent border border-slate-300 dark:border-white/20 rounded-lg px-2 py-1">
                    {Object.entries(SAMPLES).map(([k, v]) => <option key={k} value={k}>{v.note}</option>)}
                </select>
                {BODIES.map(b => <button key={b} type="button" onClick={() => set({ body: b })} className={chip(s.body === b)}>본문 {b}</button>)}
                <button type="button" onClick={() => set({ theme: s.theme === 'dark' ? 'light' : 'dark' })} className={chip(false)}>{s.theme === 'dark' ? '라이트로' : '다크로'}</button>
                {(['ko', 'en', 'es', 'fr'] as Language[]).map(l => <button key={l} type="button" onClick={() => set({ lang: l })} className={chip(s.lang === l)}>{l}</button>)}
            </div>
            {/* 실제 채팅 열과 같은 래퍼 — App.tsx main(px-4 sm:px-10 lg:px-20) → max-w-3xl → ChatArea(flex-col pt-4). 바뀌면 같이 고친다 */}
            <main className="px-4 sm:px-10 lg:px-20">
                <div className="max-w-3xl w-full mx-auto">
                    <div data-preview-chat className="flex min-h-0 flex-col pt-4">
                        <ChatMessage key={message.id} message={message} language={s.lang} />
                    </div>
                </div>
            </main>
        </div>
    );
}
