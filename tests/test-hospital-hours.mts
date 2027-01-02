/**
 * 병원 진료시간 조회 하니스 — `npx tsx tests/test-hospital-hours.mts`
 *
 * 요양기호를 우리 DB 에서 먼저 찾고 심평원 기본목록은 없을 때만 부르는지, 이름이 같은 다른 병원을 집지 않는지.
 * `server-only` 를 끌어와 react-server 조건으로 자기 자신을 다시 띄운다. 네트워크는 fetch 를 바꿔 끼워 흉내 낸다.
 */
import { spawnSync } from 'node:child_process';

if (!process.env.__HOSPITAL_HOURS_CHILD) {
    const r = spawnSync('npx', ['tsx', '--conditions=react-server', new URL(import.meta.url).pathname], {
        stdio: 'inherit', env: { ...process.env, SUPABASE_URL: 'http://localhost:1', SUPABASE_KEY: 'test-key', SUPABASE_SERVICE_ROLE_KEY: 'test-key', PHARM_KEY: 'test-key', __HOSPITAL_HOURS_CHILD: '1' },
    });
    process.exit(r.status ?? 1);
}

type Row = { ykiho: string; address: string };
let rows: Row[] | 'error' = [];
let calls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'localhost') {
        calls.push('db');
        return rows === 'error' ? Response.json({ message: 'no table' }, { status: 400 }) : Response.json(rows);
    }
    if (url.pathname.endsWith('getHospBasisList')) {
        calls.push('list');
        return new Response('<item><yadmNm>서울내과의원</yadmNm><ykiho>API</ykiho></item>');
    }
    calls.push(`detail:${url.searchParams.get('ykiho')}`);
    return Response.json({ response: { body: { items: { item: { trmtMonStart: '0900', trmtMonEnd: 1800 } } } } });
}) as typeof fetch;

const { fetchHospitalOpenStatus } = await import('../server/agent/hospital-hours');

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => { const ok = got === want; ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };

const DOBONG = '서울특별시 도봉구 도봉로 488, (창동)';
const SUWON = '경기도 수원시 팔달구 중앙로 12, 3층 (인계동)';
const SEONGNAM = '경기도 성남시 분당구 중앙로 12, (서현동)';
const ALL: Row[] = [{ ykiho: 'DOBONG', address: DOBONG }, { ykiho: 'SUWON', address: SUWON }, { ykiho: 'SEONGNAM', address: SEONGNAM }];
// 2027-01-04 는 월요일
const run = async (address: string, db: Row[] | 'error' = ALL) => {
    rows = db; calls = [];
    const status = await fetchHospitalOpenStatus('서울내과의원', address, { sidoCd: '110000' }, new Date('2027-01-04T10:00:00+09:00'));
    return `${calls.join()} ${status?.hours_today} ${status?.is_open_now}`;
};
const viaDb = (ykiho: string) => `db,detail:${ykiho} 09:00~18:00 true`;
const viaApi = 'db,list,detail:API 09:00~18:00 true';

check('DB 에 있으면 심평원 기본목록을 부르지 않는다', await run(DOBONG), viaDb('DOBONG'));
check('시도가 빠진 주소(옛 카드)', await run('도봉구 도봉로 488, 2층 (창동)'), viaDb('DOBONG'));
check('카카오 카드의 줄인 시도', await run('서울 도봉구 도봉로 488'), viaDb('DOBONG'));
check('이름·도로명·번호가 같아도 구로 가른다', await run('경기 성남시 분당구 중앙로 12'), viaDb('SEONGNAM'));
check('건물번호 앞부분만 같은 곳은 다른 병원', await run('서울특별시 도봉구 도봉로 48'), viaApi);
check('구가 다르면 다른 병원', await run('서울특별시 강북구 도봉로 488'), viaApi);
check('둘 이상 맞으면 고르지 않는다', await run('중앙로 12'), viaApi);
check('주소가 없으면 DB 도 묻지 않는다', await run(''), viaApi.replace('db,', ''));
check('지나치게 긴 주소는 견주지 않는다(브라우저가 보낸 값)', await run(`${DOBONG}${'로'.repeat(200)}`), viaApi.replace('db,', ''));
check('DB 에 없으면 심평원 기본목록', await run(DOBONG, []), viaApi);
check('DB 오류여도 심평원 기본목록', await run(DOBONG, 'error'), viaApi);

console.log(`\n통과 ${pass} · 실패 ${fail}`);
if (fail) process.exit(1);
