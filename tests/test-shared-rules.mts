/**
 * 여러 곳이 함께 쓰는 판정 — 사용량 제한(429)·Google 경유 주소·엔티티 풀기. 실행: npx tsx tests/test-shared-rules.mts
 * 사본이 생기면 한 곳만 고쳐져 어긋난다(PLAN_CODE_CLEANUP_261225 §2) — 값과 함께 "사본이 없다"도 본다.
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isRateLimitError } from '../server/rate-limit-error';
import { classifyChatError } from '../server/chat-error-policy';
import { decodeHtmlEntities } from '../lib/html-entities';
import { GROUNDING_REDIRECT_PATTERN } from '../lib/grounding-redirect';

let fail = 0;
const check = (name: string, ok: boolean, got: unknown = '') => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  — ${String(got)}`}`); if (!ok) fail++; };

console.log('── 1. 사용량 제한 판정 ──');
const table: [string, unknown, boolean][] = [
    ['상태 429', { status: 429 }, true],
    ['문구에만 429', { message: 'got status: 429 Too Many Requests' }, true],
    ['RESOURCE_EXHAUSTED', { message: '{"error":{"status":"RESOURCE_EXHAUSTED"}}' }, true],
    ['503', { status: 503, message: 'UNAVAILABLE' }, false],
    ['무효 키(400)', { status: 400, message: 'API_KEY_INVALID' }, false],
    ['quota 라는 말만(약 검색만 넓게 본다)', { message: 'quota' }, false],
    ['상태가 글자 "429"', { status: '429' }, false],
    ['문구 없음', {}, false],
    ['문구가 글자가 아님', { message: { code: 1 } }, false],
    ['null', null, false],
];
for (const [name, err, want] of table) check(name, isRateLimitError(err) === want, isRateLimitError(err));
check('화면 분류는 code 429 도 본다', classifyChatError({ code: 429 }) === 'rate_limit', classifyChatError({ code: 429 }));
check('화면 분류: status 가 있으면 code 는 안 본다', classifyChatError({ status: 400, code: 429 }) === 'generic', classifyChatError({ status: 400, code: 429 }));
check('약 검색은 공용 판정 위에 quota 까지', /isRateLimitError\(e\) \|\| \/resource_exhausted\|quota\/i/.test(readFileSync('server/agent/drug-info-tool.ts', 'utf8')));

console.log('\n── 2. Google 경유 주소 ──');
const re = new RegExp(`^https://${GROUNDING_REDIRECT_PATTERN}`);
check('경유 주소', re.test('https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbC-1'));
check('점은 아무 글자가 아니다', !re.test('https://vertexaisearchXcloud.google.com/grounding-api-redirect/a'));

console.log('\n── 3. 상영표 이름의 엔티티 ──');
check('2D(더빙)', decodeHtmlEntities('2D&#40;더빙&#41;') === '2D(더빙)');
let bad = ''; try { bad = decodeHtmlEntities('영화&#9999999999;'); } catch (e) { bad = `예외 ${e}`; }
check('범위를 벗어난 숫자는 예외 없이 원문', bad === '영화&#9999999999;', bad);
const showtimes = readFileSync('app/api/showtimes/route.ts', 'utf8');
check('상영표는 공용 함수를 쓰고 &nbsp; 는 보통 공백', /decodeHtmlEntities\(s \|\| ''\)\.replace\(\/\\u00a0\/g, ' '\)/.test(showtimes));

console.log('\n── 4. 사본이 없다 ──');
const files = execSync('git ls-files -co --exclude-standard app server lib src components', { encoding: 'utf8' }).split('\n').filter(f => /\.tsx?$/.test(f) && !f.startsWith('app/dev/'));
const having = (pattern: RegExp, allow: string[]) => files.filter(f => !allow.includes(f) && readFileSync(f, 'utf8').split('\n').some(l => !/^\s*(\/\/|\/?\*)/.test(l) && pattern.test(l)));
const show = (l: string[]) => l.join(', ');
const r = having(/includes\(["']RESOURCE_EXHAUSTED/, ['server/rate-limit-error.ts']);
check('RESOURCE_EXHAUSTED 를 직접 찾는 곳 없음', r.length === 0, show(r));
const g = having(/grounding-api-redirect/, ['lib/grounding-redirect.ts']);
check('경유 주소를 직접 적은 곳 없음', g.length === 0, show(g));
const h = having(/fromCodePoint\(parseInt/, ['lib/html-entities.ts']);
check('엔티티 풀기 사본 없음', h.length === 0, show(h));

console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
