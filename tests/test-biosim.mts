/**
 * 생물 시각화 계산 — lib/biosim 검산(PLAN_BIO_DIAGRAM_261129 §6).
 * 수치는 LLM 이 아니라 이 코드가 내므로 모형 오류는 여기서만 잡힌다. 교과서 값(정점 ≈ +40 mV, 과분극 ≈ −75 mV)과
 * 모형이 가진 성질(문턱, TTX, 긴 자극의 연속 발화)을 본다.
 */
import { hodgkinHuxley } from '../lib/biosim/hodgkin-huxley.js';
import { normalizeBioSim, HH_DEFAULT, withObserveTime, maxDur, BIOSIM_TYPES, MAX_BIOSIM_CARDS, SEL_DEFAULT } from '../lib/biosim/params.js';
import { hwFreqs, hwTest, genotypeGrid, pFromRecessive, erfc } from '../lib/biosim/hardy-weinberg.js';
import { selection, classify, generationsTo, relFitness } from '../lib/biosim/selection.js';
import { lotkaVolterra, invariant, smallCycle } from '../lib/biosim/lotka-volterra.js';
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
// 정규화 결과는 type 별 합집합이라 type 을 좁혀 파라미터를 읽는다 — 다른 type 이 나오면 undefined(검사 실패)
const hhOf = (x: unknown) => { const n = normalizeBioSim(x); return n?.type === 'hodgkin-huxley' ? n.parameters : undefined; };
const hwOf = (x: unknown) => { const n = normalizeBioSim(x); return n?.type === 'hardy-weinberg' ? n.parameters : undefined; };
ok('정상 블록', hhOf({ type: 'hodgkin-huxley', parameters: { I: 15, start: 2, dur: 1, T: 20 } })?.I === 15);
ok('모르는 type → null', normalizeBioSim({ type: 'krebs-cycle', parameters: {} }) === null);
// 12-05 웹 테스트: 자연선택 질문에 모델이 `natural-selection` 을 지어냈다 — 계획에만 있는 type 도 구현 전엔 그리지 않는다
ok('미구현 type(natural-selection·fisher-sex-ratio) → null',
    ['natural-selection', 'fisher-sex-ratio'].every(type => normalizeBioSim({ type, parameters: { initialFrequency: 0.2 } }) === null));

// ── 하디-바인베르크 ──
{
    const f = hwFreqs(0.3);
    ok('HW p=0.3 → AA 0.09 · Aa 0.42 · aa 0.49, 합 1', Math.abs(f.AA - 0.09) < 1e-12 && Math.abs(f.Aa - 0.42) < 1e-12 && Math.abs(f.aa - 0.49) < 1e-12);
    ok('q²=1/10000 → p 0.99, 보인자 2pq ≈ 1.98%', Math.abs(pFromRecessive(1e-4) - 0.99) < 1e-12 && Math.abs(hwFreqs(0.99).Aa - 0.0198) < 1e-12);
    ok('erfc 알려진 값(erfc 0 = 1, erfc 1 ≈ 0.157299, erfc −1 ≈ 1.842701)', Math.abs(erfc(0) - 1) < 1e-6 && Math.abs(erfc(1) - 0.157299) < 1e-6 && Math.abs(erfc(-1) - 1.842701) < 1e-6);
    // 자유도 1 의 5% 임계값 3.841 → p 0.05
    ok('χ²=3.841 → p 값 0.05', Math.abs(erfc(Math.sqrt(3.841 / 2)) - 0.05) < 1e-3);
    // 기대값과 똑같은 관찰(p=0.5, N=100: 25·50·25) → χ² 0, p 1
    const eq = hwTest({ AA: 25, Aa: 50, aa: 25 });
    ok('평형 관찰 25·50·25 → χ² 0 · p 값 1', eq.chi2 < 1e-12 && Math.abs(eq.pValue - 1) < 1e-6);
    // 이형접합 결핍: 50·0·50 → p̂ 0.5, 기대 25·50·25, χ² = 25+50+25 = 100
    const def = hwTest({ AA: 50, Aa: 0, aa: 50 });
    ok('이형접합 없음 50·0·50 → χ² 100, p < 0.001', Math.abs(def.chi2 - 100) < 1e-9 && def.pValue < 1e-3, `χ² ${def.chi2}`);
    // 교과서 예(MN 혈액형 형식): 298·489·213 → p̂ = (596+489)/2000 = 0.5425
    const mn = hwTest({ AA: 298, Aa: 489, aa: 213 });
    ok('관찰 298·489·213 → p̂ 0.5425 · 기대 합 = N', Math.abs(mn.p - 0.5425) < 1e-12 && Math.abs(mn.expected.AA + mn.expected.Aa + mn.expected.aa - 1000) < 1e-9);
    ok('격자 합은 늘 100(최대 나머지)', [0.001, 0.1, 0.333, 0.5, 0.77, 0.99].every(p => { const g = genotypeGrid(hwFreqs(p)); return g.AA + g.Aa + g.aa === 100; }));
    const g = genotypeGrid(hwFreqs(0.3));
    ok('격자 p=0.3 → 9·42·49', g.AA === 9 && g.Aa === 42 && g.aa === 49);
    const n1 = normalizeBioSim({ type: 'hardy-weinberg', parameters: { q2: 0.0001 } });
    ok('정규화: q2 → p 0.99', n1?.type === 'hardy-weinberg' && n1.parameters.p === 0.99, JSON.stringify(n1?.parameters));
    const n2 = hwOf({ type: 'hardy-weinberg', parameters: { p: 0.3, q2: 0.5 } });
    ok('정규화: p 가 q2 보다 먼저', n2?.p === 0.3);
    const n3 = normalizeBioSim({ type: 'hardy-weinberg', parameters: { observed: { AA: 298, Aa: 489, aa: 213 } } });
    ok('정규화: 관찰 수 → p̂·observed 보존', n3?.type === 'hardy-weinberg' && n3.parameters.p === 0.5425 && n3.parameters.observed?.Aa === 489);
    const n4 = hwOf({ type: 'hardy-weinberg', parameters: { p: 1.5 } });
    ok('정규화: p 범위(0.001~0.999)로 자름·없으면 0.5', n4?.p === 0.999 && hwOf({ type: 'hardy-weinberg' })?.p === 0.5);
    const n5 = hwOf({ type: 'hardy-weinberg', parameters: { observed: { AA: 0, Aa: 0, aa: 0 }, p: 0.2 } });
    ok('정규화: 관찰 수 합 0 이면 관찰 모드 아님', n5?.observed === undefined && n5?.p === 0.2);
}

// ── 자연선택 ──
{
    const neutral = selection({ p0: 0.3, fitness: { AA: 0.9, Aa: 0.9, aa: 0.9 }, generations: 50 });
    ok('중립 — 빈도 불변', neutral.kind === 'neutral' && neutral.p.every(v => Math.abs(v - 0.3) < 1e-12));
    const dir = selection({ p0: 0.1, fitness: { AA: 1, Aa: 0.95, aa: 0.9 }, generations: 300 });
    ok('방향성(A 유리) — 단조 증가·고정 쪽', dir.kind === 'directional' && dir.favored === 'A' && dir.p.every((v, i) => i === 0 || v >= dir.p[i - 1]) && dir.p.at(-1)! > 0.99);
    // 해로운 열성(aa 만 불리) 은 a 가 드물어지면 거의 이형접합 속에 숨어 느리게 준다 — 같은 s 의 우성 해로움보다 a 가 많이 남는다
    const rec = selection({ p0: 0.5, fitness: { AA: 1, Aa: 1, aa: 0.8 }, generations: 200 });
    const dom = selection({ p0: 0.5, fitness: { AA: 1, Aa: 0.8, aa: 0.8 }, generations: 200 });
    ok('해로운 열성은 우성보다 느리게 사라진다', 1 - rec.p.at(-1)! > 1 - dom.p.at(-1)! && 1 - rec.p.at(-1)! > 0.01, `q 열성 ${(1 - rec.p.at(-1)!).toFixed(4)} · 우성 ${(1 - dom.p.at(-1)!).toExponential(1)}`);
    // 초우성(겸상 형식: AA 0.8·Aa 1·aa 0.2) → p* = (1 − 0.2)/(2 − 0.8 − 0.2) = 0.8, 양쪽 시작점에서 수렴
    const lo = selection({ p0: 0.05, fitness: { AA: 0.8, Aa: 1, aa: 0.2 }, generations: 200 });
    const hi = selection({ p0: 0.98, fitness: { AA: 0.8, Aa: 1, aa: 0.2 }, generations: 200 });
    ok('초우성 — 안정 평형 p* 0.8, 양쪽에서 수렴', lo.kind === 'overdominance' && lo.equilibrium!.stable && Math.abs(lo.equilibrium!.p - 0.8) < 1e-12
        && Math.abs(lo.p.at(-1)! - 0.8) < 1e-3 && Math.abs(hi.p.at(-1)! - 0.8) < 1e-3, `${lo.p.at(-1)!.toFixed(4)} · ${hi.p.at(-1)!.toFixed(4)}`);
    // 저우성: AA 1·Aa 0.7·aa 1 → p* 0.5 불안정, 0.45 → a 고정, 0.55 → A 고정
    const u1 = selection({ p0: 0.45, fitness: { AA: 1, Aa: 0.7, aa: 1 }, generations: 300 });
    const u2 = selection({ p0: 0.55, fitness: { AA: 1, Aa: 0.7, aa: 1 }, generations: 300 });
    ok('저우성 — 불안정 p* 0.5, 시작점에 따라 갈림', u1.kind === 'underdominance' && !u1.equilibrium!.stable && u1.p.at(-1)! < 0.01 && u2.p.at(-1)! > 0.99);
    ok('평균 적합도는 방향성 선택에서 줄지 않는다(피셔 정리)', dir.wbar.every((v, i) => i === 0 || v >= dir.wbar[i - 1] - 1e-12));
    ok('적합도는 비만 중요 — ×2 해도 같은 궤적', JSON.stringify(selection({ ...SEL_DEFAULT, fitness: { AA: 2, Aa: 2, aa: 1.6 } }).p) === JSON.stringify(selection(SEL_DEFAULT).p));
    ok('relFitness — 최댓값 1, 모두 0 이면 중립', relFitness({ AA: 2, Aa: 1, aa: 0 }).AA === 1 && classify(relFitness({ AA: 0, Aa: 0, aa: 0 })).kind === 'neutral');
    ok('generationsTo — 도달 세대·못 가면 null', generationsTo([0.5, 0.9, 0.995], 0.99, 'A') === 2 && generationsTo([0.5, 0.6], 0.99, 'A') === null && generationsTo([0.5, 0.005], 0.99, 'a') === 1);
    ok('길이 = 세대 + 1, 값 모두 0~1', dir.p.length === 301 && dir.wbar.length === 301 && [dir, rec, lo, u1].every(r => r.p.every(v => v >= 0 && v <= 1)));
    const s1 = normalizeBioSim({ type: 'selection', parameters: { p0: 0.2, fitness: { AA: 2, Aa: 1.5, aa: 1 }, generations: 5000 } });
    ok('정규화: 적합도 최댓값 1·세대 1000 상한', s1?.type === 'selection' && s1.parameters.fitness.AA === 1 && s1.parameters.fitness.Aa === 0.75 && s1.parameters.fitness.aa === 0.5 && s1.parameters.generations === 1000, JSON.stringify(s1?.parameters));
    const s2 = normalizeBioSim({ type: 'selection', parameters: { fitness: { AA: 0, Aa: 0, aa: 0 } } });
    ok('정규화: 적합도 모두 0 → 기본값, 빠진 값 기본', JSON.stringify(s2?.parameters) === JSON.stringify(SEL_DEFAULT), JSON.stringify(s2?.parameters));
    const s3 = normalizeBioSim({ type: 'selection', parameters: { p0: 0.5, fitness: { AA: 1, Aa: 1, aa: 0.995 } } });
    ok('정규화: 약한 선택(0.995)이 중립으로 뭉개지지 않음', s3?.type === 'selection' && s3.parameters.fitness.aa === 0.995);
}

// ── 로트카–볼테라 ──
{
    const lvOf = (parameters: Record<string, unknown>) => { const d = normalizeBioSim({ type: 'lotka-volterra', parameters }); if (d?.type !== 'lotka-volterra') throw new Error('lv'); return d.parameters; };
    const p = lvOf({}), r = lotkaVolterra(p);
    const drift = (q: typeof p) => { const v0 = invariant(q, q.prey0, q.pred0); return Math.max(...lotkaVolterra(q).samples.map(s => Math.abs(invariant(q, s.prey, s.pred) / v0 - 1))); };
    ok('LV 보존량이 끝까지 그대로(오차 1e-8 미만) — 급하게 치솟는 조합도', drift(p) < 1e-8 && drift(lvOf({ prey0: 90, pred0: 1, predation: 1, conversion: 1 })) < 1e-8, `${drift(p).toExponential(1)}`);
    ok('LV 평형 N* = m/(e·a), P* = r/a', Math.abs(r.equilibrium.prey - 20) < 1e-9 && Math.abs(r.equilibrium.pred - 10) < 1e-9);
    // 한 주기 평균 = 평형(볼테라의 정리) — 카드가 평형값을 "평균" 이라고 부르는 근거
    const [a, b] = r.preyPeaks, cyc = r.samples.filter(s => s.t >= a && s.t < b), mean = (k: 'prey' | 'pred') => cyc.reduce((n, s) => n + s[k], 0) / cyc.length;
    ok('LV 한 주기 평균이 평형과 같다', Math.abs(mean('prey') / 20 - 1) < 0.01 && Math.abs(mean('pred') / 10 - 1) < 0.01, `${mean('prey').toFixed(2)} · ${mean('pred').toFixed(2)}`);
    const small = lotkaVolterra(lvOf({ prey0: 20.2, pred0: 10, growth: 1, death: 1.5, predation: 0.1, conversion: 0.75 }));
    ok('LV 평형 가까이의 주기 = 2π/√(rm), 멀수록 길다', Math.abs(small.period! / smallCycle(1, 1.5) - 1) < 1e-3 && r.period! > small.period!, `${small.period!.toFixed(4)} · ${r.period!.toFixed(4)}`);
    const predPeak = r.samples.reduce((m, s) => (s.t >= a && s.t < b && s.pred > m.pred ? s : m), cyc[0]);
    ok('LV 포식자는 먹이보다 늦게, 반 주기 안에 가장 많아진다', predPeak.t > a && predPeak.t - a < (b - a) / 2);
    const more = lotkaVolterra({ ...p, growth: 2 });
    ok('LV 먹이 증가율을 올리면 평균이 느는 것은 포식자', Math.abs(more.equilibrium.prey - 20) < 1e-9 && Math.abs(more.equilibrium.pred - 20) < 1e-9);
    ok('LV 평형에서 시작하면 그대로·주기 없음', (q => q.period === null && q.samples.every(s => Math.abs(s.prey / 20 - 1) < 1e-6))(lotkaVolterra({ ...p, prey0: 20, pred0: 10 })));
    const big = lvOf({ prey0: 1000, pred0: 50, preyName: '토끼', predName: '여우' });
    ok('LV 개체수만 주면 크기에 맞는 계수 — 모양이 같다', Math.abs(lotkaVolterra(big).period! / r.period! - 1) < 1e-6 && big.preyName === '토끼');
    const wild = lvOf({ prey0: 1e7, pred0: 1e7, predation: 100, conversion: 100, growth: 5, T: 1000 });
    ok('LV 평형에서 너무 먼 계수는 다시 정하고 끝까지 푼다', [wild, { ...wild, growth: 5, death: 4.5 }].every(q => lotkaVolterra(q).samples.length === 801));
    const edge = { ...p, growth: 3, predation: p.predation * 3, death: 0.5 };
    ok('LV 슬라이더 끝에서도 끝까지 푼다', lotkaVolterra(edge).samples.length === 801 && lotkaVolterra(edge).samples.every(s => s.prey > 0 && s.pred > 0));
    ok('LV 주어진 계수는 그대로 쓴다', (q => q.predation === 0.02 && q.conversion === 0.5 && q.death === 0.4)(lvOf({ prey0: 40, pred0: 9, growth: 0.6, predation: 0.02, conversion: 0.5, death: 0.4 })));
}
ok('객체 아님 → null', normalizeBioSim('x') === null && normalizeBioSim(null) === null);
{
    const n = hhOf({ type: 'hodgkin-huxley', parameters: { I: 500, dur: -3, T: 'x' } });
    ok('범위 밖은 자르고 빠진 값은 기본값', n?.I === 60 && n.dur === 0.1 && n.T === HH_DEFAULT.T);
}
{
    const n = hhOf({ type: 'hodgkin-huxley', parameters: { start: 10, dur: 40, T: 20 } });
    ok('T 가 자극보다 짧으면 자극 뒤 10 ms 까지 늘림', n?.T === 60, `T ${n?.T}`);
}
ok('ttx 는 true 일 때만', hhOf({ type: 'hodgkin-huxley', parameters: { ttx: 'yes' } })?.ttx === false);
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
        ['미구현 type 지어내기 금지(natural-selection 생성)', [/ONLY these four types/, /Never invent another/, /natural-selection/]],
        ['본문에 블록 이름 쓰지 않기("json:biosim 은 최대 3개")', [/never write the block name/]],
        ['기본 카드 하나·조건 나열 때만 조건마다(묻지 않은 비교 3장)', [/One block by default/, /lists conditions to compare/]],
        ['비교는 조건마다 블록·최대 3·4개 이상은 3개만(TTX 전후 거절·4조건)', [/one block per condition \(max 3\)/, /more than 3/]],
        ['"계산 못 한다" 금지·수치 직접 쓰기 금지', [/never say you cannot compute/, /Write no peak, minimum, spike-count/]],
        ['조작 항목은 전류·자극 길이·TTX 뿐(없는 시작·총 시간 슬라이더 안내)', [/ONLY stimulus current, stimulus length, and a TTX checkbox/]],
        ['T ≥ start+dur+10·총 시간 한 값 단정 금지(세 카드 50ms)', [/≥ start \+ dur \+ 10/, /one total time/]],
        ['곡선은 있고 시점 값 읽기는 없음(전도도 안 보인다)', [/no readout of a value at a chosen time/]],
        ['사용법 질문엔 새 블록 없음·하나만 바꾸기는 블록 하나', [/no new block/, /one block, only X changed/]],
        ['미구현 과정은 글·표, ASCII 그림·지어낸 데이터 금지(도파민 래스터)', [/NO json:biosim block/, /No ASCII art/, /no made-up data/, /not available yet/]],
        ['이름 붙은 모형은 그 기전으로(피셔 30% 유지만)', [/named model/, /frequency-dependent selection/]],
        ['HW 본문 산수는 블록과 같은 값·χ² 는 카드에(관찰 수)', [/same numbers as the block/, /leave χ² and the p-value to the card/]],
        ['선택 본문엔 세대 수·빈도 없이 방향만', [/write no generation counts or frequencies/]],
        ['포식자–먹이: 계수는 사용자가 줄 때만·본문에 주기 값 없음', [/ONLY if the user gives them/, /write no period, peak or mean value/]],
        ['숫자만 묻는 HW 질문에도 카드(12-13 실측 biology 2건 중 1건 글로만)', [/gets its block even when it asks only for numbers/]],
    ];
    for (const [rule, res] of RULES) ok(`프롬프트 규칙: ${rule}`, res.every(r => r.test(sec)), res.filter(r => !r.test(sec)).map(String).join(' '));
    // 12-13 type 3개(HW·선택 추가)로 4,131자 → 12-19 압축 3,403자(DEV_261219 §9) — type 하나 ~600자, 상한 넘으면 다시 압축부터
    ok('biosim 조각 길이 상한 4,200자(덧대기 누적 방지 — 넘으면 압축부터)', sec.length <= 4200, `${sec.length}자`);
}

console.log(`\n${fail ? '🔴' : '✅'} 생물 시각화 계산 — 실패 ${fail}`);
if (fail) process.exit(1);
