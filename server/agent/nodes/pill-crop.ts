/**
 * 알약 영역만 잘라 비전에 보낸다 — PLAN_PILL_IDENTIFY_261128 P2-6 A.
 * 실사진은 알약이 사진의 몇 % 라 모델이 보는 해상도에서 각인이 뭉개진다(test_pill.jpg: 3024×4032 중 ~10%).
 * 흐린 사본(그 자리 배경)과 색이 다르고 테두리에 닿지 않는 가장 큰 영역을 찾아 여백을 붙여 자른다. 확신이 없으면 원본을 그대로 쓴다.
 * 추가 모델 호출 없음 — 이미지 처리만(~0.1~0.3s).
 */
import sharp from 'sharp';

const SMALL = 256;          // 영역 검출용 축소 폭
const COLOR_DIST = 30;      // 흐린 배경과의 RGB 거리 문턱
const OUT_MAX = 1024;       // 잘라낸 결과 최대 변

type PillCropResult = { data: Buffer; mimeType: string; cropped: boolean; reason: string; ratio?: number };

export async function cropPillRegion(input: Buffer): Promise<PillCropResult> {
    const original = (reason: string): PillCropResult => ({ data: input, mimeType: '', cropped: false, reason });
    // EXIF 회전을 먼저 반영해야 좌표가 맞는다(폰 사진은 대부분 회전 태그가 있다)
    // 픽셀 상한 — 작은 파일이 거대한 이미지로 풀리는 경우(압축 폭탄)를 디코딩 전에 거부한다. 폰 사진은 ~12~50MP
    const base = sharp(input, { failOn: 'none', limitInputPixels: 60_000_000 }).rotate();
    const meta = await base.metadata();
    const W0 = meta.autoOrient?.width ?? meta.width, H0 = meta.autoOrient?.height ?? meta.height;
    if (!W0 || !H0) return original('no-size');

    const w = SMALL, h = Math.max(1, Math.round(H0 * SMALL / W0));
    const { data } = await base.clone().resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (i: number) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];

    // 배경은 사진마다 조명 기울기·그림자가 있어 한 색으로 못 잡는다(테두리 중앙값 방식은 test_pill.jpg 그림자를 알약으로 봤다).
    // 크게 흐린 사본을 "그 자리의 배경"으로 보고 차이가 큰 곳만 물체로 본다 — 완만한 그림자·기울기는 지워진다.
    const blur = (await base.clone().resize(w, h, { fit: 'fill' }).removeAlpha().blur(Math.max(3, w / 6)).raw().toBuffer());
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const p = at(i);
        mask[i] = Math.hypot(p[0] - blur[i * 3], p[1] - blur[i * 3 + 1], p[2] - blur[i * 3 + 2]) > COLOR_DIST ? 1 : 0;
    }

    // 가장 큰 연결 영역
    const seen = new Uint8Array(w * h);
    let best = { area: 0, x0: 0, y0: 0, x1: 0, y1: 0 };
    let second = 0;
    for (let i = 0; i < w * h; i++) {
        if (!mask[i] || seen[i]) continue;
        const stack = [i]; seen[i] = 1;
        let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
        while (stack.length) {
            const j = stack.pop()!, x = j % w, y = (j / w) | 0;
            area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            if (x > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack.push(j - 1); }
            if (x < w - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack.push(j + 1); }
            if (y > 0 && mask[j - w] && !seen[j - w]) { seen[j - w] = 1; stack.push(j - w); }
            if (y < h - 1 && mask[j + w] && !seen[j + w]) { seen[j + w] = 1; stack.push(j + w); }
        }
        // 테두리에 닿는 영역은 그림자·손·배경 얼룩이다 — 알약은 보통 사진 안쪽에 떠 있다
        const touchesEdge = x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1;
        if (touchesEdge) continue;
        if (area > best.area) { second = best.area; best = { area, x0, y0, x1, y1 }; }
        else if (area > second) second = area;
    }

    const boxRatio = ((best.x1 - best.x0 + 1) * (best.y1 - best.y0 + 1)) / (w * h);
    // 너무 작으면 잡티, 너무 크면 손·배경이 섞였거나 이미 알약이 꽉 찬 사진 — 원본이 낫다
    if (best.area < w * h * 0.003) return original('no-region');
    if (boxRatio > 0.5) return original(`large-region ${boxRatio.toFixed(2)}`);
    // 알약다운 영역인지 — 아니면 손 주름·무늬를 잘라 원본보다 나빠진다(위더스 사진: 캡슐 대신 손가락 주름을 잡았다).
    // 윤곽만 잡히면 속이 빈 고리라 채움 비율이 낮다 → 채움은 느슨하게, 대신 "비슷한 크기의 다른 후보가 없을 것"
    const bw0 = best.x1 - best.x0 + 1, bh0 = best.y1 - best.y0 + 1;
    const fill = best.area / (bw0 * bh0), aspect = Math.max(bw0, bh0) / Math.min(bw0, bh0);
    if (aspect > 4) return original(`elongated ${aspect.toFixed(1)}`);
    // 알약이 이미 크게 찍혔으면 자를 이유가 없고, 흐린 배경이 알약 안쪽까지 덮어 한쪽 끝만 잡힌다(스튜디오 사진에서 절반만 잘렸다).
    // 각인 해상도가 문제인 건 알약이 작게 찍힌 사진뿐이다
    if (Math.max(bw0, bh0) > w / 3) return original(`already-large ${(Math.max(bw0, bh0) / w).toFixed(2)}`);
    if (fill < 0.25) return original(`sparse ${fill.toFixed(2)}`);
    if (second > best.area * 0.5) return original(`ambiguous ${(second / best.area).toFixed(2)}`);

    const pad = 0.35; // 각인이 가장자리에 걸리지 않게 넉넉히
    const bw = best.x1 - best.x0 + 1, bh = best.y1 - best.y0 + 1;
    const side = Math.max(bw, bh) * (1 + pad * 2);
    const cx = (best.x0 + best.x1) / 2, cy = (best.y0 + best.y1) / 2;
    const s = W0 / w;
    const left = Math.max(0, Math.round((cx - side / 2) * s)), top = Math.max(0, Math.round((cy - side / 2) * s));
    const width = Math.min(W0 - left, Math.round(side * s)), height = Math.min(H0 - top, Math.round(side * s));
    if (width < 32 || height < 32) return original('tiny-crop');

    const out = await base.clone().extract({ left, top, width, height })
        .resize(OUT_MAX, OUT_MAX, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 92 }).toBuffer();
    return { data: out, mimeType: 'image/jpeg', cropped: true, reason: 'ok', ratio: boxRatio };
}
