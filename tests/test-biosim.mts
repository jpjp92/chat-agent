/**
 * 생물 시각화 계산 — lib/biosim 검산(PLAN_BIO_DIAGRAM_261129 §6).
 * 수치는 LLM 이 아니라 이 코드가 내므로 모형 오류는 여기서만 잡힌다. 교과서 값(정점 ≈ +40 mV, 과분극 ≈ −75 mV)과
 * 모형이 가진 성질(문턱, TTX, 긴 자극의 연속 발화)을 본다.
 */
import { hodgkinHuxley } from '../lib/biosim/hodgkin-huxley.js';
import { normalizeBioSim, HH_DEFAULT, withObserveTime, maxDur, BIOSIM_TYPES, MAX_BIOSIM_CARDS } from '../lib/biosim/params.js';
import { getRendererSections } from '../server/agent/prompt.js';

let fail = 0;
const ok = (name: string, cond: boolean, d = '') => { console.log(`${cond ? '✅' : '🔴'} ${name}${d ? ` — ${d}` : ''}`); if (!cond) fail++; };

// ── Hodgkin–Huxley ──
const base = hodgkinHuxley(HH_DEFAULT);
ok('기본 자극(10 µA·1 ms) — 활동전위 1회', base.spikes === 1, `${base.spikes}회`);
ok('정점 +30~+45 mV', base.peak > 30 && base.peak < 45, `${base.peak.toFixed(1)} mV`);
ok('과분극 −80~−72 mV(휴지 −65 보다 낮음)', base.min > -80 && base.min < -72, `${base.min.toFixed(1)} mV`);
ok('휴지전위에서 시작 — 첫 표본 −65 mV', Math.abs(base.samples[0].v + 65) < 1e-9);
ok('표본 간격 0.05 ms · 끝 시각 = T', Math.abs(base.samples[1].t - 0.05) < 1e-9 && Math.abs(base.samples.at(-1)!.t - HH_DEFAULT.T) < 1e-6);
{
    const iPeak = base.samples.reduce((b, s, i, a) => (s.v > a[b].v ? i : b), 0);
    const iNa = base.samples.reduce((b, s, i, a) => (s.gNa > a[b].gNa ? i : b), 0);
    const iK = base.samples.reduce((b, s, i, a) => (s.gK > a[b].gK ? i : b), 0);
    // Vm 정점은 알짜 전류가 0 이 되는 때라 gNa 정점과 거의 같다(HH 에선 gNa 가 ~0.1 ms 늦음 — BioSim 시안의 "gNa 가 먼저"는 손 그림).
    // 모형이 보장하는 것: 둘이 0.3 ms 안, gK 정점은 그보다 0.5 ms 이상 늦다(지연 정류).
    const tP = base.samples[iPeak].t, tNa = base.samples[iNa].t, tK = base.samples[iK].t;
    ok('gNa 정점 ≈ Vm 정점(0.3 ms 안), gK 정점은 0.5 ms 이상 뒤', Math.abs(tNa - tP) <= 0.3 && tK - Math.max(tNa, tP) >= 0.5, `gNa ${tNa.toFixed(2)} · Vm ${tP.toFixed(2)} · gK ${tK.toFixed(2)} ms`);
}
const weak = hodgkinHuxley({ ...HH_DEFAULT, I: 2 });
ok('문턱 아래(2 µA·1 ms) — 활동전위 없음', weak.spikes === 0 && weak.peak < -40, `정점 ${weak.peak.toFixed(1)} mV`);
// 프롬프트가 LLM 에 알려 주는 문턱(1 ms 자극 ≈ 7 µA, 5 는 무발화, 연속 발화 ≥ 6)과 모형이 맞는지 — 문구만 고치고 모형이 바뀌면 여기서 걸린다
ok('1 ms 자극 문턱 — 5 µA 무발화, 7.5 µA 발화', hodgkinHuxley({ ...HH_DEFAULT, I: 5 }).spikes === 0 && hodgkinHuxley({ ...HH_DEFAULT, I: 7.5 }).spikes === 1);
ok('긴 자극 6.5 µA — 연속 발화(2회 이상)', hodgkinHuxley({ I: 6.5, start: 5, dur: 80, T: 100, ttx: false }).spikes >= 2);
const ttx = hodgkinHuxley({ ...HH_DEFAULT, I: 40, ttx: true });
ok('TTX — 강한 자극에도 활동전위 없음, gNa 0', ttx.spikes === 0 && ttx.samples.every(s => s.gNa === 0), `정점 ${ttx.peak.toFixed(1)} mV`);
const train = hodgkinHuxley({ I: 10, start: 5, dur: 40, T: 50, ttx: false });
ok('긴 자극(40 ms) — 연속 발화 3회 이상', train.spikes >= 3, `${train.spikes}회`);
ok('같은 입력 같은 결과', JSON.stringify(hodgkinHuxley(HH_DEFAULT)) === JSON.stringify(base));
{
    const all = [base, weak, ttx, train].flatMap(r => r.samples);
    ok('모든 값 유한(발산 없음)', all.every(s => Number.isFinite(s.v) && Number.isFinite(s.gNa) && Number.isFinite(s.gK)));
}
// v = −40·−55 의 0/0 지점을 지나도 NaN 이 나지 않는다(극한값 처리)
const sweep = [0, 3, 6.5, 20, 60].map(I => hodgkinHuxley({ ...HH_DEFAULT, I, dur: 5 }));
ok('자극 0~60 µA 전 구간 유한', sweep.every(r => r.samples.every(s => Number.isFinite(s.v))));

// TTX 극단값 — 강한 외부 전류만으로 0 mV 를 넘어 발화로 세지 않는지(허용 범위 최대 60 µA/cm²·50 ms)
{
    const worst = [[60, 1], [60, 10], [60, 50], [30, 50]].map(([I, dur]) => hodgkinHuxley({ I, start: 5, dur, T: 100, ttx: true }));
    ok('TTX + 최대 전류·긴 자극 — 발화 0, 정점 0 mV 아래', worst.every(r => r.spikes === 0 && r.peak < 0), worst.map(r => r.peak.toFixed(0)).join('·') + ' mV');
}
// 슬라이더로 자극 길이를 늘려도 자극 뒤 10 ms 를 남긴다(12-04 웹 검토 — 끝까지 끌면 재분극이 안 보였다)
{
    const a = withObserveTime({ ...HH_DEFAULT, dur: 25 });
    ok('dur 25 → T = start + dur + 10 = 40', a.T === 40 && a.dur === 25, `T ${a.T}`);
    const b = withObserveTime({ ...HH_DEFAULT, start: 20, dur: 50, T: 30 });
    ok('T 상한 100 — start 20 이면 dur 최대 70→50(범위)·T 80', b.T === 80 && b.dur === 50, `dur ${b.dur} T ${b.T}`);
    ok('maxDur 는 T 상한 안에서 관찰 여유를 남긴다', [0, 5, 20].every(st => st + maxDur(st) + 10 <= 100));
    const c = withObserveTime({ ...HH_DEFAULT, T: 60 });
    ok('이미 충분히 긴 T 는 줄이지 않음', c.T === 60);
}

// ── 형식 판정 ──
ok('정상 블록', normalizeBioSim({ type: 'hodgkin-huxley', parameters: { I: 15, start: 2, dur: 1, T: 20 } })?.parameters.I === 15);
ok('모르는 type → null', normalizeBioSim({ type: 'krebs-cycle', parameters: {} }) === null);
// 12-05 웹 테스트: 자연선택 질문에 모델이 `natural-selection` 을 지어냈다 — 계획에만 있는 type 도 구현 전엔 그리지 않는다
ok('미구현 type(natural-selection·selection·hardy-weinberg·lotka-volterra·fisher-sex-ratio) → null',
    ['natural-selection', 'selection', 'hardy-weinberg', 'lotka-volterra', 'fisher-sex-ratio'].every(type => normalizeBioSim({ type, parameters: { initialFrequency: 0.2 } }) === null));
ok('객체 아님 → null', normalizeBioSim('x') === null && normalizeBioSim(null) === null);
{
    const n = normalizeBioSim({ type: 'hodgkin-huxley', parameters: { I: 500, dur: -3, T: 'x' } });
    ok('범위 밖은 자르고 빠진 값은 기본값', n?.parameters.I === 60 && n.parameters.dur === 0.1 && n.parameters.T === HH_DEFAULT.T);
}
{
    const n = normalizeBioSim({ type: 'hodgkin-huxley', parameters: { start: 10, dur: 40, T: 20 } });
    ok('T 가 자극보다 짧으면 자극 뒤 10 ms 까지 늘림', n?.parameters.T === 60, `T ${n?.parameters.T}`);
}
ok('ttx 는 true 일 때만', normalizeBioSim({ type: 'hodgkin-huxley', parameters: { ttx: 'yes' } })?.parameters.ttx === false);
ok('parameters 없음 → 기본값', JSON.stringify(normalizeBioSim({ type: 'hodgkin-huxley' })?.parameters) === JSON.stringify(HH_DEFAULT));

// ── 프롬프트 ↔ 구현 대조 — 프롬프트 예시에 없는 type 을 렌더러가 받거나, 렌더러가 못 그리는 type 을 프롬프트가 알려 주면 안 된다 ──
{
    const all = getRendererSections('biology');
    // biosim 조각만 — json:bio 의 sequence·pdb 예시는 빼고 본다
    const from = all.indexOf('[BIOLOGY SIMULATION'), to = all.indexOf('[CHEMICAL STRUCTURES]', from);
    const sec = from < 0 ? '' : all.slice(from, to < 0 ? undefined : to);
    const named = [...sec.matchAll(/"type":\s*"([a-z-]+)"/g)].map(m => m[1]);
    ok('프롬프트 예시 type = 구현 type', JSON.stringify([...new Set(named)].sort()) === JSON.stringify([...BIOSIM_TYPES].sort()), named.join(','));
    ok('구현 type 은 모두 normalize 통과', BIOSIM_TYPES.every(type => normalizeBioSim({ type }) !== null));
    // 웹 테스트에서 깨졌던 행동마다 규칙 하나 — 문장은 바꿔도 되지만 각 규칙의 핵심어는 남아야 한다(12-05 압축 때 문장 의존을 이 표로 바꿈).
    // 문구가 있다는 것까지만 본다. 모델이 지키는지는 tests/manual/probe-biosim-generation.mts(실호출)로.
    // 화면 상한(ChatMessage)과 프롬프트 숫자가 어긋나면 본문은 4개를 말하고 화면은 3개만 그린다
    ok('프롬프트 카드 상한 = MAX_BIOSIM_CARDS', sec.includes(`(max ${MAX_BIOSIM_CARDS})`) && sec.includes(`more than ${MAX_BIOSIM_CARDS} blocks`));
    const RULES: [string, RegExp[]][] = [
        ['미구현 type 지어내기 금지(natural-selection 생성)', [/ONLY type is "hodgkin-huxley"/, /Never invent another type/, /natural-selection/]],
        ['본문에 블록 이름 쓰지 않기("json:biosim 은 최대 3개")', [/never write the block name/]],
        ['기본 카드 하나·조건 나열 때만 조건마다(묻지 않은 비교 3장)', [/One block by default/, /lists conditions to compare/]],
        ['비교는 조건마다 블록·최대 3·4개 이상은 3개만(TTX 전후 거절·4조건)', [/one block per condition \(max 3\)/, /more than 3/]],
        ['"계산 못 한다" 금지·수치 직접 쓰기 금지', [/never say you cannot compute/, /write no peak, minimum, spike-count/]],
        ['조작 항목은 전류·자극 길이·TTX 뿐(없는 시작·총 시간 슬라이더 안내)', [/ONLY stimulus current, stimulus length, and a TTX checkbox/]],
        ['T ≥ start+dur+10·총 시간 한 값 단정 금지(세 카드 50ms)', [/≥ start \+ dur \+ 10/, /one total time/]],
        ['곡선은 있고 시점 값 읽기는 없음(전도도 안 보인다)', [/no readout of a value at a chosen time/]],
        ['사용법 질문엔 새 블록 없음·하나만 바꾸기는 블록 하나', [/no new block/, /one block, only X changed/]],
        ['미구현 과정은 글·표, ASCII 그림·지어낸 데이터 금지(도파민 래스터)', [/NO json:biosim block/, /No ASCII art/, /no made-up data/, /not available yet/]],
        ['이름 붙은 모형은 그 기전으로(피셔 30% 유지만)', [/named model/, /frequency-dependent selection/]],
    ];
    for (const [rule, res] of RULES) ok(`프롬프트 규칙: ${rule}`, res.every(r => r.test(sec)), res.filter(r => !r.test(sec)).map(String).join(' '));
    ok('biosim 조각 길이 상한 3,000자(덧대기 누적 방지 — 넘으면 압축부터)', sec.length <= 3000, `${sec.length}자`);
}

console.log(`\n${fail ? '🔴' : '✅'} 생물 시각화 계산 — 실패 ${fail}`);
if (fail) process.exit(1);
