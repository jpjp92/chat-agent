/**
 * 알약 영역 자르기 — `npx tsx tests/test-pill-crop.mts` (server/agent/nodes/pill-crop.ts, PLAN_PILL_IDENTIFY_261128 P2-6 A)
 * 합성 이미지만 쓴다(모델 호출 없음). 원칙: 확신이 없으면 원본 — 엉뚱한 곳을 자르면 원본보다 나빠진다.
 */
import sharp from 'sharp';
import { cropPillRegion } from '../server/agent/nodes/pill-crop';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}`); };

const W = 1200, H = 1600;
// 흰 배경에 위→아래 그림자 기울기 + 알약 타원들
const scene = (pills: string) => sharp(Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2f2f2"/><stop offset="1" stop-color="#b8b8b8"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>${pills}</svg>`)).png().toBuffer();

const small = await cropPillRegion(await scene(`<ellipse cx="600" cy="800" rx="110" ry="60" fill="#e0b020"/>`));
check('작은 알약 → 자름', small.cropped);
if (small.cropped) {
    const m = await sharp(small.data).metadata();
    check('잘라낸 결과는 원본보다 작은 정사각형 근처', (m.width ?? 0) < W && Math.abs((m.width ?? 0) - (m.height ?? 0)) < 50);
}

const big = await cropPillRegion(await scene(`<ellipse cx="600" cy="800" rx="500" ry="260" fill="#e0b020"/>`));
check('이미 크게 찍힌 알약 → 원본', !big.cropped);

const twin = await cropPillRegion(await scene(`<ellipse cx="350" cy="800" rx="100" ry="55" fill="#e0b020"/><ellipse cx="850" cy="800" rx="95" ry="55" fill="#d07040"/>`));
check('비슷한 크기 후보 둘(어느 게 알약인지 모름) → 원본', !twin.cropped && /ambiguous/.test(twin.reason));

const empty = await cropPillRegion(await scene(''));
check('물체 없음(그림자 기울기만) → 원본', !empty.cropped);

const broken = await cropPillRegion(Buffer.from('not an image')).catch(() => null);
check('이미지가 아니면 예외(호출부가 원본으로 폴백)', broken === null);

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
