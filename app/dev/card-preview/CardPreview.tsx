'use client';

import { useEffect, useState } from 'react';
import ChatMessage from '../../../components/ChatMessage';
import { CRYSTAL_SAMPLES, CRYSTAL_STORED_BLOCKS } from '../../../lib/crystal/samples';
import { Role, type Language, type Message } from '../../../types';

// 표본 — 대표 입력(lib/crystal/samples)은 JSON 으로 직렬화, 저장 블록은 모델이 낸 원문 그대로. 사용자 대화 아님
type Sample = { note: string; kind: 'crystal' | 'smiles' | 'bio' | 'pharmacy' | 'hospital' | 'vet' | 'movie' | 'mathplot' | 'biosim' | 'paper' | 'diagram'; block: string };
// 수학 그래프(PLAN_MATHPLOT_261213) — 슬라이더·π 눈금·점근선·계단 끊김·못 읽는 식 안내
const MATH_SAMPLES: [string, string, unknown][] = [
    ['abs', '수학 절대값 변환(슬라이더)', { title: '절대값 함수의 평행이동', expressions: [{ expr: '|x|', label: 'y = |x|' }, { expr: 'a|x - h| + k', label: 'y = a|x − h| + k' }],
        params: [{ name: 'a', value: 1, min: -3, max: 3, step: 0.5 }, { name: 'h', value: 2, min: -5, max: 5, step: 1 }, { name: 'k', value: 1, min: -5, max: 5, step: 1 }], view: { xMin: -6, xMax: 6, yMin: -6, yMax: 6 } }],
    ['trig', '수학 sin·cos·tan', { title: '삼각함수 비교', expressions: [{ expr: 'sin(x)', label: 'y = sin x' }, { expr: 'cos(x)', label: 'y = cos x' }, { expr: 'tan(x)', label: 'y = tan x' }], view: { yMin: -3, yMax: 3 } }],
    ['wave', '수학 진폭·주기(슬라이더)', { title: 'y = A sin(Bx + φ)', expressions: [{ expr: 'A*sin(B*x + p)', label: 'y = A sin(Bx + φ)' }],
        params: [{ name: 'A', value: 1, min: 0.5, max: 3, step: 0.5 }, { name: 'B', value: 1, min: 0.5, max: 4, step: 0.5 }, { name: 'p', value: 0, min: -3.14, max: 3.14, step: 0.1 }], view: { yMin: -3.5, yMax: 3.5 } }],
    ['rational', '수학 유리함수·계단', { title: '불연속 함수', expressions: [{ expr: '1/x', label: 'y = 1/x' }, { expr: 'floor(x)', label: 'y = ⌊x⌋' }] }],
    // 구간 넓이(§9) — 부호가 바뀌는 함수·π 구간·한쪽 꼬리 확률·±1σ·발산
    ['area', '수학 정적분(축 아래 포함)', { title: '정적분과 넓이', expressions: [{ expr: 'x^2 - 1', label: 'y = x² − 1' }], area: { from: 0, to: 2 }, view: { xMin: -1, xMax: 3 } }],
    ['area-sin', '수학 sin 한 주기', { title: 'sin x 의 한 주기', expressions: [{ expr: 'sin(x)', label: 'y = sin x' }], area: { from: 0, to: '2pi' } }],
    ['area-iq', '수학 정규분포 꼬리 확률', { title: 'IQ 130 이상일 확률', expressions: [{ expr: 'normpdf(x, mu, sigma)', label: 'N(μ, σ²)' }],
        params: [{ name: 'mu', value: 100, min: 80, max: 120, step: 1 }, { name: 'sigma', value: 15, min: 10, max: 20, step: 1 }], area: { from: 130, to: 'inf' }, view: { xMin: 40, xMax: 160 } }],
    ['area-sd', '수학 표준정규 ±1σ', { title: '평균에서 ±1σ', expressions: [{ expr: 'normpdf(x)', label: 'N(0, 1)' }], area: { from: -1, to: 1 } }],
    ['area-div', '수학 발산하는 구간', { title: '0 을 지나는 1/x', expressions: [{ expr: '1/x', label: 'y = 1/x' }], area: { from: -1, to: 2 }, view: { xMin: -3, xMax: 3 } }],
    // 특징점·점근선(§10) — 표가 바뀌는 이차함수, 교점, 점근선 둘
    ['quad', '수학 이차함수 a·b·c(슬라이더 3개)', { title: 'y = ax² + bx + c', expressions: [{ expr: 'a*x^2 + b*x + c', label: 'y = ax² + bx + c' }],
        params: [{ name: 'a', value: 1, min: -3, max: 3, step: 0.5 }, { name: 'b', value: 0, min: -5, max: 5, step: 1 }, { name: 'c', value: -2, min: -5, max: 5, step: 1 }], view: { xMin: -5, xMax: 5, yMin: -6, yMax: 8 } }],
    ['cross', '수학 교점', { title: 'y = x² 과 y = |x|', expressions: [{ expr: 'x^2', label: 'y = x²' }, { expr: 'abs(x)', label: 'y = |x|' }], view: { xMin: -2, xMax: 2, yMin: -0.5, yMax: 2.5 } }],
    ['asym', '수학 유리함수 점근선', { title: '유리함수의 점근선', expressions: [{ expr: '1/(x-1)+2', label: 'y = 1/(x − 1) + 2' }], view: { xMin: -5, xMax: 7, yMin: -5, yMax: 9 } }],
    ['poly', '수학 다항식 + 못 읽는 식', { title: '다항함수', expressions: [{ expr: 'x^3 - 3x', label: 'y = x³ − 3x' }, { expr: 'x^2/4', label: 'y = x²/4' }, { expr: 'gamma(x)', label: 'y = Γ(x)' }], view: { xMin: -3, xMax: 3 } }],
];
// 생물 시뮬레이션(PLAN_BIOSIM_POPGEN_261213) — HH 회귀 + 하디-바인베르크(p·q2·관찰 χ²) + 자연선택(방향성·초우성·저우성) + 포식자–먹이
const BIOSIM_SAMPLES: [string, string, unknown][] = [
    ['hh', '생물 활동전위(HH)', { type: 'hodgkin-huxley', title: '활동전위와 이온 통로', parameters: { I: 10, start: 5, dur: 1, T: 30, ttx: false } }],
    ['hw', '생물 하디-바인베르크 p=0.3', { type: 'hardy-weinberg', title: 'A 빈도 0.3 집단', parameters: { p: 0.3 } }],
    ['hw-rare', '생물 하디-바인베르크 열성 1/10000', { type: 'hardy-weinberg', title: '열성 유전병 1만 명 중 1명', parameters: { q2: 0.0001 } }],
    ['hw-obs', '생물 하디-바인베르크 관찰 χ²', { type: 'hardy-weinberg', title: 'MN 혈액형 관찰', parameters: { observed: { AA: 298, Aa: 489, aa: 213 } } }],
    ['hw-obs-off', '생물 하디-바인베르크 관찰(벗어남)', { type: 'hardy-weinberg', title: '이형접합 결핍', parameters: { observed: { AA: 40, Aa: 20, aa: 40 } } }],
    ['sel', '생물 자연선택 방향성(열성 해로움)', { type: 'selection', title: '해로운 열성 대립유전자', parameters: { p0: 0.1, fitness: { AA: 1, Aa: 1, aa: 0.8 }, generations: 100 } }],
    ['sel-over', '생물 자연선택 초우성(겸상)', { type: 'selection', title: '이형접합 우세', parameters: { p0: 0.05, fitness: { AA: 0.8, Aa: 1, aa: 0.2 }, generations: 60 } }],
    ['sel-under', '생물 자연선택 저우성', { type: 'selection', title: '이형접합 불리', parameters: { p0: 0.55, fitness: { AA: 1, Aa: 0.7, aa: 1 }, generations: 100 } }],
    ['lv', '생물 포식자–먹이 기본', { type: 'lotka-volterra', title: '토끼와 여우의 개체수', parameters: { prey0: 10, pred0: 5, preyName: '토끼', predName: '여우' } }],
    ['lv-big', '생물 포식자–먹이 크기 차이·뾰족함', { type: 'lotka-volterra', parameters: { prey0: 1000, pred0: 20, growth: 0.6, predation: 0.005, conversion: 0.1, death: 0.1, T: 120 } }],
];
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
const PT: [number, number][] = [[37.4979, 127.0276], [37.5006, 127.0262], [37.4952, 127.0292], [37.5013, 127.0300], [37.4968, 127.0241]];
const PLACE_SAMPLES: [string, Sample['kind'], string, unknown][] = [
    ['pharmacy', 'pharmacy', '장소 약국 5곳', { query: '강남역 약국', pharmacies: PT.map(([lat, lon], i) => ({
        name: `미리보기약국 ${i + 1}`, address: `서울 강남구 테헤란로 ${100 + i * 7}`, phone: '02-000-0000', lat, lon,
        hours_today: '09:00~21:00', is_open_now: i !== 3 })) }],
    ['pharmacy-near', 'pharmacy', '장소 약국 — 기준 장소에서 거리', { query: '서울특별시 강남구 강남역', near: '강남역', pharmacies: PT.map(([lat, lon], i) => ({
        name: `미리보기약국 ${i + 1}`, address: `서울 강남구 테헤란로 ${100 + i * 7}`, phone: '02-000-0000', lat, lon, distance_m: 28 + i * 260,
        hours_today: i === 3 ? '휴무' : '09:00~01:00', is_open_now: i !== 3 })) }],
    ['hospital', 'hospital', '장소 병원 5곳', { query: '강남역 내과', count: 5, hospitals: PT.map(([lat, lon], i) => ({
        name: `미리보기내과의원 ${i + 1}`, address: `서울 강남구 강남대로 ${300 + i * 9}`, phone: '02-000-0000', url: '', type: '의원',
        doctor_count: 1 + i, established: '2015-03-02', lat, lon })) }],
    // 4번째는 좌표 없음(옛 카드) — 번호·핀 없이 목록에만
    ['vet', 'vet', '장소 동물병원 5곳(1곳 좌표 없음)', { query: '강남 동물병원', count: 5, vets: PT.map(([lat, lon], i) => ({
        name: `미리보기동물병원 ${i + 1}`, address: `서울 강남구 역삼동 ${800 + i}`, phone: '02-000-0000', status: '영업/정상', status_detail: '정상',
        license_date: '2018-05-01', ...(i === 3 ? {} : { lat, lon }) })) }],
    // 공공 API 장애 때 카카오 로컬 검색 대체(PLAN_PLACE_FALLBACK_261213) — 출처 문구·의사 수/영업 배지 감춤
    ['pharmacy-kakao', 'pharmacy', '장소 약국 — 카카오 대체', { query: '서울특별시 강남구', source: 'kakao', notice: '약국 조회가 응답하지 않아 카카오 지도 검색 결과로 보여 드립니다(영업시간 없음 — 방문 전 전화로 확인하세요).',
        pharmacies: PT.map(([lat, lon], i) => ({ name: `미리보기약국 ${i + 1}`, address: `서울 강남구 테헤란로 ${100 + i * 7}`, phone: '02-000-0000', lat, lon, hours_today: '' })) }],
    ['hospital-near', 'hospital', '장소 병원 — 기준 장소에서 거리', { query: '서울특별시 강남구 강남역 내과', near: '강남역', as_of: '2026.09', count: 5,
        hospitals: PT.map(([lat, lon], i) => ({ name: `미리보기내과의원 ${i + 1}`, address: `서울 강남구 강남대로 ${300 + i * 9}`, phone: '02-000-0000', url: '', type: '의원', doctor_count: 1 + i, established: '2015.03.02', lat, lon, distance_m: 214 + i * 260 })) }],
    ['hospital-kakao', 'hospital', '장소 병원 — 카카오 대체', { query: '서울특별시 강남구 내과', source: 'kakao', count: 5, notice: '심평원 자료로 찾지 못해 카카오 지도 검색 결과로 보여 드립니다(의사 수·개설일 없음).',
        hospitals: PT.map(([lat, lon], i) => ({ name: `미리보기내과의원 ${i + 1}`, address: `서울 강남구 강남대로 ${300 + i * 9}`, phone: '02-000-0000', url: '', type: '내과', doctor_count: 0, established: '', lat, lon })) }],
    ['movie', 'movie', '장소 영화관 강남', { region: '강남', defaults: { cgv: { code: '0056', nm: '강남' }, lotte: { code: '1|1|1023', nm: '도곡' }, mega: { code: '1372', nm: '강남' } } }],
];
// 논문 카드 — 요청한 논문·관련 논문·못 찾은 제목(PLAN_IMPROVEMENT_ORDER_261218 §2-3). 가상의 논문
const pp = (pmid: string, title: string, extra: Record<string, unknown> = {}) => ({ pmid, title, journal: 'Preview Journal', year: '2024',
    authors: ['Kim A', 'Lee B'], evidence: null, retracted: false, doi: null, url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    summary: '미리보기용 가상 요약입니다. 실제 논문이 아닙니다.', summaryKind: 'conclusion', ...extra });
const PAPER_SAMPLES: [string, string, unknown][] = [
    ['trend', '논문 — 최근 24개월 · 8편(2쪽은 6번부터) · 이전 논문 1', { query: 'induced pluripotent stem cells', source: 'pubmed', total: 6323, recentMonths: 24, olderCount: 1, retracted: [], noAbstract: [],
        papers: Array.from({ length: 8 }, (_, i) => pp(String(100010 + i), `Sample study number ${i + 1} on pluripotent stem cells`, i === 0 ? { evidence: 'review', correctionNotice: 'https://pubmed.ncbi.nlm.nih.gov/100099/' } : i === 1 ? { preprint: true, publishedAs: 'https://pubmed.ncbi.nlm.nih.gov/100012/' } : i === 2 ? { preprintUrl: 'https://pubmed.ncbi.nlm.nih.gov/100011/' } : {})) }],
    ['requested', '논문 — 요청 1 + 관련 2', { query: 'Torque-generating units of the bacterial flagellar motor', source: 'pubmed', total: 3, retracted: [], noAbstract: [],
        papers: [pp('100001', 'Torque-generating units of the bacterial flagellar motor are rotary motors', { requested: true, evidence: 'review' }),
            pp('100002', 'Structure of the flagellar stator complex'), pp('100003', 'Mechanosensing in bacterial motility')] }],
    ['notfound', '논문 — 요청 제목 못 찾음 + 관련 2', { query: 'Ghost paper title', source: 'pubmed', total: 2, retracted: [], noAbstract: [],
        notFound: ['A paper title that does not exist in PubMed'],
        papers: [pp('100004', 'Related study one'), pp('100005', 'Related study two')] }],
    ['topic', '논문 — 일반 주제 검색(표시 없음)', { query: 'sleep memory', source: 'pubmed', total: 120, retracted: [], noAbstract: [],
        papers: [pp('100006', 'Sleep and memory consolidation'), pp('100007', 'Slow-wave sleep and recall')] }],
];
// 물리 도해 — 경사면 재생(PLAN_SIM_IMPROVEMENT B1): 미끄러짐·마찰 없음(가파름, 길이 있음)·정지, 충돌 재생(B2): 합체·튕김·부딪히지 않음, 비교용 포물선
const PHYSICS_SAMPLES: [string, string, unknown][] = [
    ['incline', '경사면 30° μ0.2', { type: 'inclined_plane', title: '경사면 위 2kg 상자', parameters: { angleDeg: 30, massKg: 2, mu: 0.2 } }],
    ['incline-steep', '마찰 없는 경사면 60° · 10 m', { type: 'inclined_plane', title: '마찰 없는 경사면', parameters: { angleDeg: 60, massKg: 5, lengthM: 10 } }],
    ['incline-still', '경사면 정지 10° μ0.5', { type: 'inclined_plane', title: '미끄러지지 않는 상자', parameters: { angleDeg: 10, massKg: 5, mu: 0.5 } }],
    ['col-stick', '완전비탄성 2kg 3m/s → 정지 1kg', { type: 'collision', title: '2kg 공과 정지한 1kg 공의 충돌', parameters: { m1: 2, v1: 3, m2: 1, v2: 0, kind: 'perfectly_inelastic' } }],
    ['col-elastic', '탄성 마주 옴', { type: 'collision', title: '마주 오는 두 공의 탄성 충돌', parameters: { m1: 1, v1: 5, m2: 4, v2: -2, kind: 'elastic' } }],
    ['col-miss', '부딪히지 않음', { type: 'collision', title: '서로 멀어지는 두 공', parameters: { m1: 1, v1: 1, m2: 1, v2: 3, kind: 'elastic' } }],
    ['projectile', '포물선 45° 20 m/s', { type: 'projectile', title: '포물선 운동', parameters: { launchDeg: 45, speed: 20 } }],
];
const SAMPLES: Record<string, Sample> = {
    ...Object.fromEntries(PHYSICS_SAMPLES.map(([k, note, data]) => [`physics-${k}`, { note: `물리 ${note}`, kind: 'diagram' as const, block: JSON.stringify(data, null, 2) }])),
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
    // 장소 카드 인라인 지도(PLAN_INLINE_MAP_261213) — 가상의 장소·좌표(강남역 근처). 지도는 서버 env KAKAO_JS_API_KEY + 도메인 등록이 있어야 뜬다
    ...Object.fromEntries(BIOSIM_SAMPLES.map(([k, note, data]) => [`biosim-${k}`, { note, kind: 'biosim' as const, block: JSON.stringify(data, null, 2) }])),
    ...Object.fromEntries(MATH_SAMPLES.map(([k, note, data]) => [`math-${k}`, { note, kind: 'mathplot' as const, block: JSON.stringify(data, null, 2) }])),
    ...Object.fromEntries(PAPER_SAMPLES.map(([k, note, data]) => [`paper-${k}`, { note, kind: 'paper' as const, block: JSON.stringify(data, null, 2) }])),
    ...Object.fromEntries(PLACE_SAMPLES.map(([k, kind, note, data]) => [`place-${k}`, { note, kind, block: JSON.stringify(data, null, 2) }])),
};

// 본문 길이 — 말풍선은 내용 폭으로 줄어든다. none(카드만)·short·long(최대 폭) 에서 카드 폭이 같아야 한다(hasFixedCard)
type Body = 'none' | 'short' | 'long' | 'cut' | 'formula';
const BODIES: Body[] = ['none', 'short', 'long', 'cut', 'formula'];
const LONG = [
    '카드는 이상적인 입방정 모형입니다. 원자 좌표와 결합, 배위수는 구조 유형과 격자 상수로 계산했습니다.',
    '실제 물질은 온도와 조성에 따라 팔면체가 기울거나 격자가 늘어날 수 있습니다. 그래서 카드의 격자 상수는 대표 실측값이고, 결합 길이도 그 값에서 나온 이상적인 거리입니다.',
    '2×2×2 로 바꾸면 이웃한 단위격자가 어떻게 이어지는지 볼 수 있습니다. 회전은 드래그로, 처음 각도는 시점 초기화로 돌아옵니다.',
].join('\n\n');
const compose = ({ kind, block }: Sample, body: Body) => {
    const card = '```json:' + kind + '\n' + block + '\n```';
    if (body === 'none') return card;
    if (body === 'formula') return String.raw`본문 속 수식 $E = mc^2$, $\frac{a}{b}$, $\sqrt[3]{x^2+1}$ 와 글자 $\text{속도}$ 입니다.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

$$
\begin{pmatrix} a & b \\ c & d \end{pmatrix} \begin{bmatrix} x \\ y \end{bmatrix} = \begin{cases} 1 & x > 0 \\ 0 & \text{그 밖} \end{cases}
$$

$$
\sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}, \quad \int_0^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}, \quad \overbrace{a+b+c}^{3} \quad \hat{\mathbf{x}} \quad \mathcal{L} \quad \mathbb{R}
$$

$$
f(x) = a_0 + a_1x + a_2x^2 + a_3x^3 + a_4x^4 + a_5x^5 + a_6x^6 + a_7x^7 + a_8x^8 + a_9x^9 + a_{10}x^{10} + a_{11}x^{11} + a_{12}x^{12}
$$`;
    if (body === 'cut') return '광합성은 빛에너지를 화학에너지로 바꾸는 과정입니다. 먼저 명반응에서는 엽록소가 빛을 흡수해 물을 분해하고, 이때 나온 전자가';
    // 논문·웹 번호 칩: 하나·둘(다 보임)·셋(첫 번호 +2)·코드와 없는 번호는 그대로
    if (kind === 'paper') return `최근 연구는 임상 단계로 옮겨 가고 있습니다 [1]. 두 연구가 같은 결과를 보고했고 [2, 6][9](https://example.org/news), 배열 표기 \`a[1]\` 와 없는 번호 [12] 는 그대로입니다 [3][4]. 임상 결과도 나왔습니다 [1][10](https://example.org/a)[11](https://example.org/b).\n\n${card}`;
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
    const message: Message = { id: `preview-${s.sample}-${s.body}`, role: Role.MODEL, content: compose(SAMPLES[s.sample], s.body), timestamp: 0, isCutOff: s.body === 'cut' || undefined,
        // 웹 출처 — 9·10 은 Gemini 모양(제목 자리에 도메인뿐), 11 은 GPT 모양(페이지 제목)
        ...(SAMPLES[s.sample].kind === 'paper' && s.body !== 'none' ? { groundingSources: [
            { title: 'example.org', uri: 'https://example.org/news', citationNumber: 9 }, { title: 'example.org', uri: 'https://example.org/a', citationNumber: 10 },
            { title: '[다시보기] 2026년 12월 24일 아침 신문 1면… 지방 이전 기준 논란과 유도만능줄기세포 임상 결과 발표, 연구진이 밝힌 다음 단계까지 한 번에 정리 (2026.12.24)', uri: 'https://example.org/b', citationNumber: 11 }] } : {}) };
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
                        {s.body === 'cut' && ['광합성 알려줘', '광합성의 명반응과 암반응이 어떻게 이어지는지 단계별로 자세히 설명해줘'].map((q, i) => <ChatMessage key={q} message={{ id: `preview-q${i}`, role: Role.USER, content: q, timestamp: 0 }} language={s.lang} />)}
                        <ChatMessage key={message.id} message={message} language={s.lang} />
                    </div>
                </div>
            </main>
        </div>
    );
}
