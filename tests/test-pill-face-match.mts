/**
 * MFDS exact 면별 대조 — `npx tsx tests/test-pill-face-match.mts` (server/pill-face-match.ts)
 * G9(한 면만 맞은 약이 카드로) · DEV_261129 §13(1글자 토큰 `N` 으로 칼브록정 exact).
 */
import { faceMatchesCodes } from '../server/pill-face-match';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const whole = (f: string) => [f.replace(/[^a-z0-9]/gi, '').toUpperCase()];
const both = (codes: string[] | null, front: string, back: string) => faceMatchesCodes(codes, front, whole) && faceMatchesCodes(codes, back, whole);

check('양면 모두 있으면 일치', both(['ABC', '123'], 'ABC', '123'));
check('뒷면 코드가 행에 없으면 불일치(G9)', !both(['ABC'], 'ABC', '123'));
check('앞면만 읽었으면 앞면만 본다', both(['ABC'], 'ABC', ''));
check('대소문자 무시', both(['DP'], 'dP', ''));
check('앞면이 다르면 불일치', !both(['XYZ', '123'], 'ABC', '123'));
check('mark_codes 없음 → 각인 읽었으면 불일치', !both(null, 'ABC', ''));
check('1글자 토큰 하나로는 불일치("5 N" vs 코드 N — 칼브록정)', !both(['UNI', 'N7', 'N'], '5 N', ''));
check('토큰이 전부 있으면 일치("Kowa 203" vs KOWA·203)', both(['KOWA', '203'], 'Kowa 203', ''));
check('토큰 일부만 있으면 불일치', !both(['KOWA'], 'Kowa 203', ''));
check('마크는 토큰이 아니다("마크 CFX" vs CFX)', both(['CFX'], '마크 CFX', ''));
check('읽은 글자가 없는 면은 확인 안 함', both(['ABC'], 'ABC', '마크'));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
