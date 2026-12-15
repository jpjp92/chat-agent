/**
 * 외부 이미지 바이트 다루기 — proxy-image(공개 <img> 프록시)·sync-drug-image(캐시 저장) 공용(PLAN_SECURITY_CACHE_261204 §3 A).
 * 상류 서버의 Content-Type 은 믿지 않는다: 형식은 바이트 시그니처로 정하고, 본문은 상한까지만 읽는다.
 */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** JPEG·PNG·GIF·WebP 만. SVG·HTML 은 null — 우리 도메인에서 스크립트가 도는 형식을 내보내지 않는다 */
export function sniffImageType(b: Uint8Array): string | null {
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'image/png';
    if (b.length >= 6 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return 'image/gif';
    if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

export class ImageTooLargeError extends Error {}

/**
 * 본문을 max 바이트까지만 읽는다. Content-Length 가 넘으면 읽지 않고, 없거나 거짓이면 읽는 중에 끊는다.
 * 시간 상한은 fetch 에 준 signal 이 본문 읽기까지 덮게 호출한 쪽이 타이머를 읽기 뒤에 푼다.
 */
export async function readCapped(res: Response, max = MAX_IMAGE_BYTES): Promise<Uint8Array<ArrayBuffer>> {
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > max) {
        await res.body?.cancel().catch(() => {});
        throw new ImageTooLargeError(`declared ${declared}`);
    }
    if (!res.body) return new Uint8Array(await res.arrayBuffer()).subarray(0, max + 1);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > max) throw new ImageTooLargeError(`over ${max}`);
            chunks.push(value);
        }
    } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
    } finally {
        reader.releaseLock();
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.byteLength; }
    return out;
}
