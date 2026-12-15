import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCapped, ImageTooLargeError } from '../lib/image-bytes';
import { logUrlHost, logErrorCode } from '../lib/safe-log';

let cancelled = false;
const oversize = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(9)); },
    cancel() { cancelled = true; },
}));
await assert.rejects(readCapped(oversize, 8), ImageTooLargeError);
assert.equal(cancelled, true);

let declaredCancelled = false;
const declared = new Response(new ReadableStream({
    cancel() { declaredCancelled = true; },
}), { headers: { 'Content-Length': '9' } });
await assert.rejects(readCapped(declared, 8), ImageTooLargeError);
assert.equal(declaredCancelled, true);

const controller = new AbortController();
const delayed = new Response(new ReadableStream({
    start(stream) {
        controller.signal.addEventListener('abort', () => stream.error(controller.signal.reason));
    },
}));
const pending = readCapped(delayed);
controller.abort(new DOMException('Aborted', 'AbortError'));
await assert.rejects(pending, { name: 'AbortError' });

assert.equal(logUrlHost('https://user:secret@example.com/private-token?token=secret#secret'), 'example.com');
assert.equal(logUrlHost('bad secret'), 'invalid-url');
assert.equal(logErrorCode(new Error('secret', { cause: new Error('token') })), 'UPSTREAM_ERROR');
assert.equal(logErrorCode(new DOMException('secret', 'AbortError')), 'ABORTED');

const image = readFileSync('app/api/sync-drug-image/route.ts', 'utf8');
assert.match(image, /downloadDrugResponse/);
assert.match(image, /AbortSignal.any/);
const route = readFileSync('app/api/fetch-url/route.ts', 'utf8');
assert.doesNotMatch(route, /\.text\(\)/);
assert.doesNotMatch(route, /oembedResult\.value\.json\(\)/);
assert.match(route, /isYouTubeHost\(targetHostname\)/);
assert.doesNotMatch(route, /sample:|errorMessage: result/);
console.log('보안 다운로드·로그 회귀 통과');
