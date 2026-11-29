/**
 * 비전 판독 정규화 — `npx tsx tests/test-pill-vision.mts` (server/agent/nodes/pill-vision-normalize.ts)
 * 면별 상태·혼동 글자 대안·재촬영·확인 못 한 면(PLAN_PILL_IDENTIFY_261128 P1-3·4).
 */
import { normalizePillVision, pillNeedsRetake, pillUnverifiedFace } from '../server/agent/nodes/pill-vision-normalize';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}`); };

const old = normalizePillVision({ imprint_front: 'CFX', imprint_back: null, color: '주황' });
check('예전 형식(상태 필드 없음)도 동작', old.front_status === 'readable' && old.back_status === 'no_imprint' && old.image_quality === 'good');

const unseen = normalizePillVision({ imprint_front: 'ABC', imprint_back: 'ABC', front_status: 'readable', back_status: 'not_photographed' });
check('찍히지 않은 면은 검색에서 뺀다', unseen.imprint_back === null);
check('찍히지 않은 면 → 확인 못 한 면', pillUnverifiedFace(unseen) === '뒷면');
check('양면 확인 → 확인 못 한 면 없음', pillUnverifiedFace(normalizePillVision({ imprint_front: 'A', imprint_back: 'B' })) === null);

check('글자를 냈는데 no_imprint 면 글자를 믿는다',
    normalizePillVision({ imprint_front: 'J 80', front_status: 'no_imprint' }).front_status === 'readable');

const alt = normalizePillVision({ imprint_front: 'D0', imprint_alternatives: ['DO', 'd0', '', 'x'.repeat(20), 'D8', 'DB', 'D6'] });
check('대안: 읽은 값·빈 값·긴 값 제외, 최대 3', JSON.stringify(alt.imprint_alternatives) === '["DO","D8","DB"]');
check('대안이 배열이 아니면 빈 배열', normalizePillVision({ imprint_alternatives: 'DO' }).imprint_alternatives.length === 0);

check('각인 못 읽음 + poor → 재촬영', pillNeedsRetake(normalizePillVision({ imprint_front: null, image_quality: 'poor' })));
check('각인 못 읽음 + 면 unreadable → 재촬영', pillNeedsRetake(normalizePillVision({ imprint_front: null, front_status: 'unreadable' })));
check('각인 읽었으면 poor 여도 검색', !pillNeedsRetake(normalizePillVision({ imprint_front: 'CFX', image_quality: 'poor' })));
check('무각인 약은 재촬영 안 함', !pillNeedsRetake(normalizePillVision({ imprint_front: null, front_status: 'no_imprint', back_status: 'no_imprint' })));
check('로고만 있는 면(마크)은 글자 각인 아님 → poor 면 재촬영',
    pillNeedsRetake(normalizePillVision({ imprint_front: '마크', front_status: 'logo', image_quality: 'poor' })));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
