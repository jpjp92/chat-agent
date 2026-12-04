/**
 * 생물 시각화 계산 — lib/biosim 검산(PLAN_BIO_DIAGRAM_261129 §6).
 * 수치는 LLM 이 아니라 이 코드가 내므로 모형 오류는 여기서만 잡힌다. 교과서 값(정점 ≈ +40 mV, 과분극 ≈ −75 mV)과
 * 모형이 가진 성질(문턱, TTX, 긴 자극의 연속 발화)을 본다.
 */
import { hodgkinHuxley } from '../lib/biosim/hodgkin-huxley.js';
import { normalizeBioSim, HH_DEFAULT } from '../lib/biosim/params.js';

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

// ── 형식 판정 ──
ok('정상 블록', normalizeBioSim({ type: 'hodgkin-huxley', parameters: { I: 15, start: 2, dur: 1, T: 20 } })?.parameters.I === 15);
ok('모르는 type → null', normalizeBioSim({ type: 'krebs-cycle', parameters: {} }) === null);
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

console.log(`\n${fail ? '🔴' : '✅'} 생물 시각화 계산 — 실패 ${fail}`);
if (fail) process.exit(1);
