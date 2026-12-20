/**
 * 별자리 카드 별 좌표 보정(lib/constellation/catalog) — 모델이 같은 별자리 안 좌표를 뒤섞던 실제 답(12-20 오리온)을 표 값으로.
 * `npx tsx tests/test-constellation-catalog.mts`
 */
import { findStar, starKey, withCatalogStars } from '../lib/constellation/catalog';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

// 12-20 운영 답(gpt-6-luna) — Bellatrix·Alnilam·Saiph 좌표가 틀림. 12-11 답도 숫자까지 같다
const orion = [
    { id: 0, name: 'Betelgeuse', ra: 5.919, dec: 7.407, mag: 0.42 },
    { id: 1, name: 'Rigel', ra: 5.242, dec: -8.201, mag: 0.12 },
    { id: 2, name: 'Bellatrix', ra: 5.603, dec: -1.202, mag: 1.64 },
    { id: 3, name: 'Mintaka', ra: 5.533, dec: -0.299, mag: 2.23 },
    { id: 4, name: 'Alnilam', ra: 5.533, dec: -1.943, mag: 1.69 },
    { id: 5, name: 'Alnitak', ra: 5.679, dec: -1.942, mag: 1.74 },
    { id: 6, name: 'Saiph', ra: 5.415, dec: -5.909, mag: 2.06 },
];
const fixed = withCatalogStars(orion);
const by = (n: string) => fixed.find(s => s.name === n)!;
check('Bellatrix → 실제 어깨(5.42h, +6.35°)', near(by('Bellatrix').ra, 5.419) && near(by('Bellatrix').dec, 6.35), by('Bellatrix'));
check('Alnilam → 허리띠 가운데(5.60h, −1.20°)', near(by('Alnilam').ra, 5.604) && near(by('Alnilam').dec, -1.202), by('Alnilam'));
check('Saiph → 무릎(5.80h, −9.67°)', near(by('Saiph').ra, 5.796) && near(by('Saiph').dec, -9.67), by('Saiph'));
check('맞던 별은 그대로 자리(Betelgeuse·Rigel)', near(by('Betelgeuse').dec, 7.407) && near(by('Rigel').dec, -8.202), [by('Betelgeuse'), by('Rigel')]);
check('id·이름 등 다른 필드 보존', fixed.every((s, i) => s.id === orion[i].id && s.name === orion[i].name));
check('원본 배열은 건드리지 않음', orion[2].dec === -1.202);

check('한국어 이름(12-11 답: 벨라트릭스)', near(findStar('벨라트릭스')?.dec ?? 0, 6.35), findStar('벨라트릭스'));
check('두 표기 섞음 "베텔게우스 (Betelgeuse)"', near(findStar('베텔게우스 (Betelgeuse)')?.dec ?? 0, 7.407));
check('대소문자·악센트("bételgeuse")', near(findStar('bételgeuse')?.dec ?? 0, 7.407));
check('프랑스어 별칭("Étoile Polaire")', near(findStar('Étoile Polaire')?.dec ?? 0, 89.26));
check('표에 없는 이름·이름 없음은 null', findStar('M42 Orion Nebula') === null && findStar(undefined) === null && findStar('') === null);
check('표에 없는 별은 모델 값 그대로', withCatalogStars([{ name: 'Made Up', ra: 1, dec: 2, mag: 3 }])[0].ra === 1);
check('starKey 공백·하이픈 무시', starKey('Alpha-Centauri') === starKey('alpha centauri'));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
if (fail) process.exit(1);
