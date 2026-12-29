/**
 * 병원·약국 공공 API 장애 대체 하니스 — `npx tsx tests/test-place-fallback.mts`
 *
 * 심평원·약국 API 가 응답하지 않으면 카카오 로컬 검색으로 같은 카드를 만드는지, 한 번 실패한 API 는 3분 건너뛰는지,
 * 카카오 결과는 출처를 밝히고 영업 여부를 지어내지 않는지(PLAN_PLACE_FALLBACK_261213). 네트워크는 fetch 를 바꿔 끼워 흉내 낸다.
 */
import { readFileSync } from 'node:fs';

process.env.KAKAO_REST_API_KEY = 'test-key';
const { breakerFail, breakerOk, breakerOpen } = await import('../server/upstream-breaker');
const { inArea, placeKind, toHospital, toPharmacy } = await import('../server/kakao-local');
const { hospitalTool } = await import('../server/agent/hospital-tool');
const { buildCardFollowupFacts } = await import('../server/agent/card-followup');

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// 1. 변환
const DOC = {
    place_name: '광진연세내과의원', category_name: '의료,건강 > 병원 > 내과', phone: '02-000-0000',
    address_name: '서울 광진구 자양동 1', road_address_name: '서울 광진구 아차산로 1', x: '127.0822001234', y: '37.5384009876',
    place_url: 'http://place.map.kakao.com/1',
};
const h = toHospital(DOC);
check('병원 변환: 도로명 주소·위경도(소수 6자리)·종류·의사 수 0·홈페이지 없음(장소 페이지는 넣지 않음)', h.address === '서울 광진구 아차산로 1' && h.lat === 37.538401 && h.lon === 127.0822 && h.type === '내과' && h.doctor_count === 0 && h.url === '', h);
const ph = toPharmacy({ ...DOC, place_name: '자양약국', category_name: '의료,건강 > 약국' });
check('약국 변환: 영업시간 비움, is_open_now 없음(모름)', ph.hours_today === '' && !('is_open_now' in ph), ph);
check('종류: 셋째 칸(체인 상호 대신 진료과), 모자라면 마지막', placeKind('의료,건강 > 병원 > 내과') === '내과' && placeKind('의료,건강 > 병원 > 피부과 > 유앤아이의원') === '피부과' && placeKind('의료,건강 > 병원') === '병원' && placeKind(undefined) === '');
check('지역 거르기: 구 이름이 주소에', inArea(DOC, '광진구') && !inArea(DOC, '성동구') && inArea(DOC, undefined) && inArea(DOC, '서울 광진구'));

// 2. 차단기
const t0 = 1_000_000;
breakerFail('x', t0);
check('차단기: 실패 뒤 3분 열림', breakerOpen('x', t0 + 179_000) && !breakerOpen('x', t0 + 181_000));
breakerOk('x');
check('차단기: 성공하면 바로 닫힘', !breakerOpen('x', t0 + 1000));

// 3. 병원 도구 — 심평원 무응답 → 카카오 카드, 두 번째는 심평원을 건너뜀
let hiraCalls = 0, kakaoCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('apis.data.go.kr')) { hiraCalls++; throw new DOMException('timeout', 'AbortError'); }
    if (url.includes('dapi.kakao.com/v2/local')) {
        kakaoCalls++;
        const page = new URL(url).searchParams.get('page');
        const docs = page === '1'
            ? [DOC, { ...DOC, place_name: '성수내과', address_name: '서울 성동구 성수동 1', road_address_name: '서울 성동구 왕십리로 1' }]
            : [{ ...DOC, place_name: '자양내과', x: '127.07', y: '37.53' }];
        return new Response(JSON.stringify({ documents: docs }), { status: 200 });
    }
    throw new Error(`unexpected ${url}`);
}) as typeof fetch;

const parse = (out: string) => JSON.parse(out.replace(/^```json:hospital\n/, '').replace(/\n```$/, ''));
const out1 = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '광진구', subject: '내과' }));
check('병원: 심평원 실패 → 카카오 카드(source·안내)', out1.source === 'kakao' && /카카오 지도 검색/.test(out1.notice) && out1.count === 2, out1);
check('병원: 다른 구(성동구)는 걸러짐', out1.hospitals.every((x: { address: string }) => x.address.includes('광진구')), out1.hospitals);
check('병원: 심평원이 바로 실패하면 한 번 더 부르고 카카오', hiraCalls === 2, hiraCalls);
const before = hiraCalls;
const out2 = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '광진구' }));
check('병원: 차단 중엔 심평원을 건너뛰고 바로 카카오', hiraCalls === before && out2.source === 'kakao', { hiraCalls, src: out2.source });
check('병원: 카카오는 2쪽 병렬', kakaoCalls === 4, kakaoCalls);

// 키가 없으면 대체하지 않는다(지금과 같음)
breakerOk('hira');
delete process.env.KAKAO_REST_API_KEY;
const hiraBefore3 = hiraCalls;
const out3 = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '광진구' }));
check('병원: 카카오 키 없으면 기존 실패 안내·2회 시도', out3.count === 0 && !out3.source && /불러오지 못했습니다/.test(out3.notice) && hiraCalls - hiraBefore3 === 2, { out3, n: hiraCalls - hiraBefore3 });

// 멈춤(응답 없음) — 시간은 1/100 로 줄여 흉내 낸다. 12-29 실측: 19회 중 9회가 끝내 응답하지 않았다
{
    process.env.KAKAO_REST_API_KEY = 'test-key';
    const realTimeout = globalThis.setTimeout;
    globalThis.setTimeout = ((fn: () => void, ms = 0) => realTimeout(fn, ms / 100)) as typeof setTimeout;
    const OK = '<response><body><items><item><yadmNm>심평원내과</yadmNm><addr>서울특별시 광진구 1</addr></item></items><totalCount>1</totalCount></body></response>';
    /** replies[n] = n번째 심평원 요청이 응답하는 때(ms). null 은 끊을 때까지 멈춤 */
    const scene = async (replies: (number | null)[], kakaoDocs: object[]) => {
        breakerOk('hira');
        const sent: number[] = []; let aborted = 0; const t = Date.now();
        globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
            if (String(input).includes('dapi.kakao.com')) return Promise.resolve(new Response(JSON.stringify({ documents: kakaoDocs }), { status: 200 }));
            const reply = replies[sent.length]; sent.push((Date.now() - t) * 100);
            return new Promise<Response>((resolve, reject) => {
                init?.signal?.addEventListener('abort', () => { aborted++; reject(new DOMException('abort', 'AbortError')); });
                if (reply != null) globalThis.setTimeout(() => resolve(new Response(OK, { status: 200 })), reply);
            });
        }) as typeof fetch;
        const card = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '광진구', subject: '내과' }));
        return { sent: sent.length, aborted, ms: (Date.now() - t) * 100, source: card.source ?? 'hira', count: card.count, open: breakerOpen('hira') };
    };
    const fast = await scene([1500, null], [DOC]);
    check('겹쳐 부르기: 빨리 오면 한 번만 부른다', fast.sent === 1 && fast.source === 'hira', fast);
    const rescued = await scene([null, 1500], [DOC]);
    check('겹쳐 부르기: 첫 요청이 멈추면 둘째가 받는다 · 멈춘 것은 끊는다 · 차단하지 않는다', rescued.sent === 2 && rescued.source === 'hira' && rescued.aborted >= 1 && !rescued.open, rescued);
    const slow = await scene([8000, null], [DOC]);
    check('겹쳐 부르기: 느린 첫 응답도 버리지 않는다', slow.source === 'hira' && slow.count === 1, slow);
    const dead = await scene([null, null], [DOC]);
    check('겹쳐 부르기: 둘 다 멈추면 12초쯤 카카오 · 3분 차단', dead.source === 'kakao' && dead.ms >= 11500 && dead.open && dead.aborted === 2, dead);
    const late = await scene([16500, null], []);
    check('겹쳐 부르기: 카카오에 없으면 심평원을 더 기다린다(16.5초 응답)', late.source === 'hira' && late.count === 1, late);
    const none = await scene([null, null], []);
    check('겹쳐 부르기: 둘 다 없으면 25초쯤 실패 안내', none.count === 0 && none.ms >= 24000, none);
    let n = 0;
    breakerOk('hira');
    globalThis.fetch = (async () => new Response(n++ ? OK : '', { status: 200 })) as typeof fetch;
    const empty = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '광진구' }));
    check('겹쳐 부르기: 빈 본문이면 바로 한 번 더 부른다', n === 2 && empty.count === 1, { n, empty });
    globalThis.setTimeout = realTimeout;
}

// 진료과·종별이 조회 조건으로 나가는지 — 주소의 dgsbjtCd·clCd 로 본다(TC MAP-13)
const hiraQuery = async (args: Record<string, string>) => {
    breakerOk('hira');
    let q = new URLSearchParams();
    globalThis.fetch = (async (input: string | URL | Request) => {
        q = new URL(String(input instanceof Request ? input.url : input)).searchParams;
        return new Response('<response><body><items></items><totalCount>0</totalCount></body></response>', { status: 200 });
    }) as typeof fetch;
    const card = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '강남구', ...args }));
    return { subject: q.get('dgsbjtCd'), type: q.get('clCd'), title: card.query as string };
};
const same = async (name: string, args: Record<string, string>, subject: string | null, type: string | null, title: string) => {
    const got = await hiraQuery(args);
    check(`병원 조건: ${name}`, got.subject === subject && got.type === type && got.title === `서울특별시 강남구${title}`, got);
};
await same('내과는 진료과로', { subject: '내과' }, '01', null, ' 내과');
await same('소아과 + 의원은 둘 다', { subject: '소아과', hospital_type: '의원' }, '11', '31', ' 소아과 의원');
await same('치과가 진료과 칸으로 와도 종별로', { subject: '치과' }, null, '51', ' 치과');
await same('치과 + 의원은 치과로', { subject: '치과', hospital_type: '의원' }, null, '51', ' 치과');
await same('치과 + 치과병원은 치과병원 그대로', { subject: '치과', hospital_type: '치과병원' }, null, '41', ' 치과병원');
await same('종별 칸으로 온 진료과', { hospital_type: '피부과' }, '14', null, ' 피부과');
await same('치과 교정은 치과교정과로', { subject: '치과 교정' }, '52', null, ' 치과교정');
await same('임플란트는 진료과가 아니라 치과로', { subject: '임플란트' }, null, '51', ' 치과');
await same('건강검진은 과로 좁히지 않는다', { subject: '건강검진' }, null, null, '');
await same('조건 없음', {}, null, null, '');
{
    breakerOk('hira');
    const item = (n: string, d: number) => `<item><yadmNm>${n}</yadmNm><addr>서울특별시 강남구 1</addr><drTotCnt>${d}</drTotCnt></item>`;
    globalThis.fetch = (async () => new Response(`<response><body><items>${item('큰대학교병원', 300)}${item('바른재활의학과의원', 1)}${item('바른비뇨기과의원', 1)}</items><totalCount>3</totalCount></body></response>`, { status: 200 })) as typeof fetch;
    const first = async (subject: string) => parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '강남구', subject })).hospitals[0].name;
    const got = [await first('물리치료'), await first('비뇨의학과')].join();
    check('간판 표기가 물은 말과 달라도 그 과 의원이 먼저', got === '바른재활의학과의원,바른비뇨기과의원', got);
}
await same('시도 이름 뒤의 엉뚱한 글자는 버린다', { sido_name: '서울특별시τ' }, null, null, '');
globalThis.fetch = realFetch;

// GPT 는 zod 스키마가 아니라 local-tool-registry 의 명세를 받는다 — 한쪽에만 있는 칸은 조용히 사라진다
{
    const reg = read('server/agent/local-tool-registry.ts');
    const block = reg.slice(reg.indexOf("name: 'search_hospitals'"), reg.indexOf('executeTool(hospitalTool)'));
    const missing = Object.keys((hospitalTool.schema as unknown as { shape: object }).shape).filter(k => !new RegExp(`\\b${k}:`).test(block));
    check('GPT 병원 도구 명세에 빠진 칸이 없다', missing.length === 0, missing);
}

// 지역 코드 — 코드표가 낡으면 오류 없이 0건이 된다(12-29: 광주 전체·인천 서구·부산 중구)
{
    const { resolveAreaCodesFromAddress } = await import('../server/agent/hospital-tool');
    const got = ['부산광역시 중구', '대구광역시 서구', '부산광역시 강서구', '광주광역시 서구', '전남광주통합특별시 북구', '인천광역시 서구', '인천광역시 검단구', '경기도 하남시', '강원특별자치도 고성군', '경상남도 고성군', '서울특별시 중구', '울산광역시 북구', '경기도 화성시 동탄구']
        .map(a => resolveAreaCodesFromAddress(a)?.sgguCd).join();
    check('시군구 코드: 같은 이름은 시도로 가르고, 개편된 구는 새 코드', got === '210008,230004,210012,360803,360802,220011,220012,311300,320001,380003,110017,260004,312504', got);
}

// 우리 DB 사본 — 보내는 조건을 받아 적는 가짜 클라이언트
{
    const { searchHospitalDb } = await import('../server/hospital-db');
    type Row = Record<string, unknown>;
    const run = async (q: object, reply: (calls: string[]) => Row[] | Error = () => []) => {
        const queries: string[][] = [];
        const db = { from: () => {
            const calls: string[] = []; queries.push(calls);
            const chain: object = new Proxy({}, { get: (_t, key: string) => key === 'then'
                ? (ok: (v: unknown) => void) => { const r = reply(calls); ok(r instanceof Error ? { data: null, error: r } : { data: r, error: null }); }
                : (...args: unknown[]) => { if (key !== 'abortSignal') calls.push(`${key}(${JSON.stringify(args).slice(1, -1)})`); return chain; } });
            return chain;
        } };
        const out = await searchHospitalDb(db as never, { sidoName: '서울특별시', sidoCd: '110000', ...q } as never).catch((e: Error) => e.message);
        return { out: out as { hospitals: { name: string }[]; asOf: string } | string | null, queries };
    };
    const row = (ykiho: string, extra: Row = {}): Row => ({ ykiho, name: ykiho, address: 'a', phone: null, url: null, cl_name: '의원', doctors: 1, opened: '2014-01-02', lat: null, lon: 127, as_of: '2026-09-30', ...extra });
    const im = await run({ sigungu: '강남구', subjectCd: '01', preferStem: '내과' }, (c) => c.some(x => x.includes('%내과%')) ? [row('강남내과'), row('둘다')] : [row('큰병원'), row('둘다')]);
    check('DB: 간판에 과가 있는 곳 먼저, 겹치면 한 번 · 기준 연월', typeof im.out === 'object' && im.out?.hospitals.map(x => x.name).join() === '강남내과,둘다,큰병원' && im.out.asOf === '2026.09', im.out);
    check('DB: 지역·진료과 조건, 의사 수 순 10곳', ['ilike("address","% 강남구 %")', 'contains("subjects",["01"])', 'order("doctors",{"ascending":false})', 'limit(10)'].every(x => im.queries[1].includes(x)), im.queries[1]);
    check('DB: 빈 값은 카드 형식대로', JSON.stringify((im.out as { hospitals: object[] }).hospitals[0]) === JSON.stringify({ name: '강남내과', address: 'a', phone: '', url: '', type: '의원', doctor_count: 1, established: '2014.01.02', lat: 0, lon: 127 }), im.out);
    check('DB: 없으면 null(심평원으로) · 오류는 던진다', (await run({})).out === null && (await run({}, () => new Error('no table'))).out === 'no table');
    const areas = await Promise.all([{ sidoName: '광주광역시', sidoCd: '360000' }, { sidoName: '전라남도', sidoCd: '360000' }, { sidoCd: '220000', sigungu: '서구' }, { sidoCd: '310000', city: '성남시', sigungu: '분당구' }, { sidoCd: '410000', sigungu: '세종시' }].map(q => run(q)));
    const has = (i: number, x: string) => areas[i].queries[0].includes(x);
    check('DB: 광주·전남 나누기, 인천 옛 서구, 시 + 구, 세종', has(0, 'like("sggu_name","광주%")') && has(1, 'not("sggu_name","like","광주%")') && has(2, 'in("sggu_name",["인천서해구","인천검단구"])') && has(3, 'ilike("address","% 성남시 %")') && has(3, 'ilike("address","% 분당구 %")') && !areas[4].queries[0].some(x => x.startsWith('ilike')), areas.map(a => a.queries[0]));
    const odd = await run({ dong: '역삼동),name.eq.(x', name: '강남 세브란스%' });
    check('DB: 조건식 글자는 빠진다 · 이름의 띄어쓰기는 느슨하게', odd.queries[0].includes('or("dong.eq.역삼동nameeqx,address.ilike.*역삼동nameeqx*")') && odd.queries[0].includes('ilike("name","%강남%세브란스%")'), odd.queries[0]);
    const named = async (name: string, hit: string) => {
        const r = await run({ name }, (c) => c.includes(`ilike("name","%${hit}%")`) ? [row(hit)] : []);
        return `${r.out ? 'O' : 'X'}${r.queries.length}`;
    };
    const names = [await named('서울대병원', '서울대학교%병원'), await named('고대 구로병원', '고려대학교%구로병원'), await named('이대목동병원', '이화여자대학교%목동병원'), await named('분당서울대학교 병원', '분당서울대학교%병원'), await named('현대병원', '현대병원'), await named('없는의원', '-')].join();
    check('DB: 대학병원 줄임말은 그대로 못 찾았을 때만 풀어서 한 번 더', names === 'O2,O2,O2,O1,O1,X1', names);
    const src = read('server/agent/hospital-tool.ts');
    check('DB: 대학병원 = 상급종합 + 이름에 대학이 있는 종합병원, 종합병원은 상급종합 포함', (await run({ university: true })).queries[0].includes('or("cl_code.eq.01,and(cl_code.eq.11,name.ilike.*대학*)")') && /'종합병원' \? \['11', '01'\]/.test(src));
    check('DB: "치과" 는 치과의원 + 치과병원', (await run({ clCds: ['51', '41'] })).queries[0].includes('in("cl_code",["51","41"])') && /hospital_type === '치과' \? \['51', '41'\]/.test(src));
    check('병원 도구는 심평원보다 DB 를 먼저 본다', src.indexOf('await hospitalsFromDb(') > 0 && src.indexOf('await hospitalsFromDb(') < src.indexOf('startHedged(async'));
}

// 기준 장소("강남역 내과") — 카카오 좌표 → DB 거리순
{
    const { distanceMeters, searchHospitalNear } = await import('../server/hospital-db');
    const { findPlaceAnchor } = await import('../server/kakao-local');
    const { namesOtherTarget, splitPlace } = await import('../server/agent/hospital-tool');
    const A = { lat: 37.5, lon: 127 };
    check('거리: 위도 0.001도 ≈ 111m', distanceMeters(A, { lat: 37.501, lon: 127 }) === 111, distanceMeters(A, { lat: 37.501, lon: 127 }));

    // [이름, 북쪽으로 몇 m] — 가짜 DB 는 위도 범위만 지킨다
    const near = async (places: [string, number][], q: object) => {
        const queries: string[][] = [];
        const db = { from: () => {
            const calls: string[] = []; let top = 0; queries.push(calls);
            const chain: object = new Proxy({}, { get: (_t, key: string) => key === 'then'
                ? (ok: (v: unknown) => void) => ok({ error: null, data: places.map(([name, m]) => ({ ykiho: name, name, address: 'a', phone: null, url: null, cl_name: '의원', doctors: 1, opened: null, lat: A.lat + m / 111_195, lon: A.lon, as_of: '2026-09-30' })).filter((r) => r.lat <= top) })
                : (...args: unknown[]) => { if (key === 'lte' && args[0] === 'lat') top = args[1] as number; if (key !== 'abortSignal') calls.push(`${key}(${JSON.stringify(args).slice(1, -1)})`); return chain; } });
            return chain;
        } };
        const out = await searchHospitalNear(db as never, A, q);
        return { names: (out?.hospitals as { name: string; distance_m: number }[] | undefined)?.map((x) => `${x.name}:${x.distance_m}`).join() ?? null, queries };
    };
    const many = Array.from({ length: 12 }, (_, i): [string, number] => [`가${i}`, 300 - i * 10]);
    const close = await near([...many, ['먼곳', 900]], {});
    check('기준: 가까운 순 10곳, 400m 안에 넉넉하면 넓히지 않는다', close.queries.length === 1 && close.names?.split(',').length === 10 && close.names.startsWith('가11:190,가10:200'), close);
    const wide = await near([['멀다', 2500]], {});
    check('기준: 없으면 3km 까지 넓힌다 · 그 밖이면 null', wide.names === '멀다:2500' && wide.queries.length === 3 && (await near([['밖', 3200]], {})).names === null, wide);
    const sign = await near([...many, ['역내과', 900], ['먼내과', 2000]], { subjectCd: '01', preferStem: '내과' });
    check('기준: 간판에 과가 있는 곳 먼저, 간판 찾기는 1km 까지만', sign.queries.length === 2 && !!sign.names?.startsWith('역내과:900,가11:190'), sign);
    const classes = 'in("cl_code",["01","11","21","31"])';
    check('기준: 조건 없는 "병원"만 치과·한의원을 뺀다', close.queries[0].includes(classes) && !sign.queries[0].includes(classes) && (await near(many, { clCds: ['51', '41'] })).queries[0].includes('in("cl_code",["51","41"])'));

    process.env.KAKAO_REST_API_KEY = 'test-key';
    let asked = '';
    globalThis.fetch = (async (input: string | URL | Request) => {
        asked = new URL(String(input)).searchParams.get('query') ?? '';
        return new Response(JSON.stringify({ documents: [
            { place_name: '스타벅스 시청역점', address_name: '부산 연제구 1', x: '1', y: '1' }, { place_name: '시청역 1호선', address_name: '서울 중구 1', x: '2', y: '2' }, { place_name: '시청역 부산1호선', address_name: '부산 연제구 2', x: '129.07', y: '35.18' }] }), { status: 200 });
    }) as typeof fetch;
    const busan = (head: string) => head === '부산';
    const got = await findPlaceAnchor('시청역', '부산광역시', busan);
    check('기준 좌표: 이름이 그 말로 시작하고 같은 시도인 곳만', asked === '부산광역시 시청역' && got?.lat === 35.18 && await findPlaceAnchor('없는역', '부산광역시', busan) === null, { asked, got });
    check('기준 좌표: 영어 이름은 같은 시도의 첫 결과', (await findPlaceAnchor('City Hall Station', '서울특별시', (h) => h === '서울'))?.lat === 2);

    // 좌표는 찾았지만 DB 가 없을 때(이 하니스) — 심평원에 묻지 않고 카카오에 장소 이름째
    const kakaoAsked: string[] = []; let hira = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input instanceof Request ? input.url : input));
        if (url.host === 'apis.data.go.kr') { hira++; throw new Error('hira'); }
        kakaoAsked.push(url.searchParams.get('query') ?? '');
        return new Response(JSON.stringify({ documents: [{ ...DOC, address_name: '서울 서초구 서초동 1', road_address_name: '' }] }), { status: 200 });
    }) as typeof fetch;
    const card = parse(await hospitalTool.invoke({ sido_name: '서울특별시', sigungu_name: '강남구', near_place: '강남역', subject: '내과' }));
    check('병원: 기준 검색이 안 되면 카카오로(길 건너 구도 남긴다)', hira === 0 && card.source === 'kakao' && card.count === 1 && card.query === '서울특별시 강남구 강남역 내과' && kakaoAsked.some((q) => q === '강남역 내과'), { hira, card, kakaoAsked });
    globalThis.fetch = realFetch;

    check('병원: 근처에서 못 찾아 지역 전체로 바뀌면 카드에 밝힌다', /near && !hospital_name \? \{ notice:/.test(read('server/agent/hospital-tool.ts')));

    const s = (p?: string, d?: string) => { const r = splitPlace(p, d); return `${r.near ?? '-'}/${r.dong ?? '-'}${r.sigungu ? `/${r.sigungu}` : ''}`; };
    const split = [s('강남역'), s(undefined, '강남역'), s('코엑스', '삼성동'), s('역삼동'), s('강남구'), s(undefined, '역삼동'), s('강남역', '강남역'), s('해운대'), s('수원'), s('분당'), s('부산'), s('홍대'), s()].join(' ');
    check('장소 칸과 동 칸이 바뀌어 와도 제자리로', split === '강남역/- 강남역/- 코엑스/삼성동 -/역삼동 -/-/강남구 -/역삼동 강남역/- -/-/해운대구 -/-/수원시 -/-/분당구 -/- 홍대/- -/-', split);
    const Q = '서울특별시 강남구 강남역 내과';
    check('후속: 다른 역이면 새로 찾고, 같은 역·"지역" 은 아니다', namesOtherTarget('역삼역은?', Q) && namesOtherTarget('선릉역 내과', Q) && !namesOtherTarget('강남역에서 제일 가까운 곳', Q) && !namesOtherTarget('이 지역 말고 다른 구역', Q));
}

// 4. 약국 도구 — https 모듈을 바꿔 끼워 구 목록을 흉내 낸다(DB 는 이 하니스에 없어 모델이 준 구에서만 찾는다)
{
    const https = (await import('node:https')).default;
    const { EventEmitter } = await import('node:events');
    const { pharmacyTool, pharmacyAreas } = await import('../server/agent/pharmacy-tool');
    const realGet = https.get;
    const all = '0000', shut = '';
    type P = [name: string, addr: string, north: number, open: string];
    const xml = (ps: P[]) => `<response><totalCount>${ps.length}</totalCount>${ps.map(([n, a, m, s]) => `<item><hpid>${n}</hpid><dutyName>${n}</dutyName><dutyAddr>${a}</dutyAddr><wgs84Lat>${37.5 + m / 111_195}</wgs84Lat><wgs84Lon>127</wgs84Lon>${s ? [1, 2, 3, 4, 5, 6, 7].map((d) => `<dutyTime${d}s>${s}</dutyTime${d}s><dutyTime${d}c>2400</dutyTime${d}c>`).join('') : ''}</item>`).join('')}</response>`;
    const sent: string[] = [];
    const serve = (body: string) => { https.get = ((url: string, _o: unknown, cb: (r: unknown) => void) => {
        const q = new URL(url).searchParams; sent.push(`${q.get('Q0')} ${q.get('Q1') ?? ''}`);
        const res = new EventEmitter(); queueMicrotask(() => { cb(res); res.emit('data', Buffer.from(body)); res.emit('end'); });
        return Object.assign(new EventEmitter(), { destroy() {} });
    }) as never; };
    const kakao: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input instanceof Request ? input.url : input)), q = url.searchParams.get('query') ?? '', pm9 = url.searchParams.get('category_group_code') === 'PM9'; kakao.push(q);
        return new Response(JSON.stringify({ documents: pm9 ? [{ ...DOC, place_name: '카카오약국' }] : /강남역|코엑스/.test(q) ? [{ place_name: q.split(' ').pop(), address_name: '서울 강남구 1', x: '127', y: '37.5' }] : [] }), { status: 200 });
    }) as typeof fetch;
    process.env.KAKAO_REST_API_KEY = 'test-key';
    const ask = async (args: Record<string, string>) => { breakerOk('pharmacy'); sent.length = 0; return JSON.parse((await pharmacyTool.invoke({ sido: '서울특별시', sigungu: '강남구', ...args }) as string).replace(/^```json:pharmacy\n/, '').replace(/\n```$/, '')); };
    const names = (c: { pharmacies: { name: string; distance_m?: number }[] }) => c.pharmacies.map((x) => `${x.name}${x.distance_m !== undefined ? `:${x.distance_m}` : ''}`).join();

    serve(xml([['먼약국', '강남대로 1', 900, all], ['닫힌약국', '강남대로 2', 50, shut], ['가까운약국', '강남대로 3', 120, all], ['딴동네', '도곡로 1', 2500, all]]));
    const near = await ask({ near_place: '강남역' });
    check('약국 기준: 연 곳 먼저, 그 안에서 거리순 · 1km 밖은 뺀다', names(near) === '가까운약국:120,먼약국:900,닫힌약국:50' && near.near === '강남역' && near.query === '서울특별시 강남구 강남역', near);
    check('약국 기준: 역 이름이 keyword 로 와도 · "코엑스" 는 주소에서 못 찾으면', names(await ask({ keyword: '강남역' })) === names(near) && (await ask({ keyword: '코엑스' })).near === '코엑스');
    check('약국: 구에 이미 있는 말·요일로는 거르지 않는다', (await ask({ keyword: '강남' })).query === '서울특별시 강남구' && (await ask({ keyword: '일요일' })).count === 4 && names(await ask({ keyword: '강남 먼약국' })) === '먼약국');
    const lost = await ask({ near_place: '없는가나다역' });
    check('약국 기준: 장소를 못 찾으면 지역 전체 + 안내', lost.count === 4 && !lost.near && /지역 전체에서 찾았습니다/.test(lost.notice), lost);
    const road = await ask({ keyword: '도곡로' });
    check('약국: 도로 이름은 주소로 거르고 거리를 붙이지 않는다', names(road) === '딴동네' && !road.near && /거리순은 아닙니다/.test(road.notice), road);
    serve(xml([['닫힌약국', 'a', 50, shut], ['늦게까지', 'a', 1800, all]]));
    check('약국 기준: 1km 안에 연 곳이 없으면 3km 까지', names(await ask({ near_place: '강남역' })) === '늦게까지:1800,닫힌약국:50' && !(await ask({ near_place: '강남역' })).notice);
    serve(xml([['닫힌약국', 'a', 50, shut], ['먼닫힌', 'a', 4000, shut], ['오킬로', 'a', 4500, all], ['구킬로', 'a', 9000, all]]));
    const wide = await ask({ near_place: '강남역' });
    check('약국 기준: 3km 안에 연 곳이 없으면 5km 까지 + 안내', names(wide) === '오킬로:4500,닫힌약국:50,먼닫힌:4000' && /더 멀리서 찾았습니다/.test(wide.notice), wide);
    check('약국 기준: 약국 이름을 대면 3km 에서 멈춘다', names(await ask({ near_place: '강남역', keyword: '닫힌약국' })) === '닫힌약국:50' && !(await ask({ near_place: '강남역', keyword: '닫힌약국' })).notice);
    serve(xml([['닫힌약국', 'a', 50, shut], ['십킬로밖', 'a', 11000, all]]));
    const none = await ask({ near_place: '강남역' });
    check('약국 기준: 끝까지 없으면 닫힌 곳 + 119 안내, 둘레 구를 모르면 거리를 단정하지 않는다', names(none) === '닫힌약국:50' && /^가까운 곳에 지금 연 약국이 없습니다\..*119/.test(none.notice), none);
    await ask({ sido: '전라북도', sigungu: '전주시 덕진구' });
    check('약국: 옛 시도 이름은 새 이름으로, 시 + 구는 구만', sent[0] === '전북특별자치도 덕진구', sent);
    check('약국: 개편 전후 구 이름을 함께 묻는다', JSON.stringify([pharmacyAreas('인천광역시 서해구').map((x) => x[1]), pharmacyAreas('전남광주통합특별시 서구').map((x) => x[0]), pharmacyAreas('서울특별시 중구')]) === JSON.stringify([['서구', '서해구', '검단구'], ['전남광주통합특별시', '광주광역시'], [['서울특별시', '중구']]]));

    serve(''); kakao.length = 0;
    const down = await ask({ near_place: '강남역' });
    check('약국: 빈 본문이면 차단 · 카카오에 장소 이름째', breakerOpen('pharmacy') && down.source === 'kakao' && kakao.includes('강남역 약국') && !('is_open_now' in down.pharmacies[0]), { down, kakao });
    delete process.env.KAKAO_REST_API_KEY;
    check('약국: 카카오도 없으면 실패 안내(0건과 다르다)', /불러오지 못했습니다/.test((await ask({})).notice));
    process.env.KAKAO_REST_API_KEY = 'test-key';
    https.get = realGet; globalThis.fetch = realFetch; breakerOk('pharmacy');

    const reg = read('server/agent/local-tool-registry.ts'), block = reg.slice(reg.indexOf("name: 'search_pharmacies'"), reg.indexOf('executeTool(pharmacyTool)'));
    const missing = Object.keys((pharmacyTool.schema as unknown as { shape: object }).shape).filter((k) => !new RegExp(`\\b${k}:`).test(block));
    check('GPT 약국 도구 명세에 빠진 칸이 없다', missing.length === 0, missing);

    const { formatHhmm, isOpenAt, koreaClock } = await import('../lib/pharmacy-hours');
    check('영업시간 표기: 2500 → 01:00, 2400 은 그대로', ['0900', '2400', '2430', '2500'].map(formatHhmm).join() === '09:00,24:00,00:30,01:00');
    const open = [isOpenAt('09:00~01:00', '09:00~01:00', 30), isOpenAt('휴무', '09:00~25:00', 100), isOpenAt('09:00~01:00', '09:00~18:00', 30), isOpenAt('09:00~01:00', undefined, 2330), isOpenAt('00:00~24:00', undefined, 0), isOpenAt('09:00~18:00', '09:00~18:00', 1801), isOpenAt('', undefined, 1200)];
    check('자정이 지나면 어제 시간표로 본다(예전 카드의 25:00 도)', open.join() === 'true,true,false,true,true,false,false', open);
    const k = koreaClock(new Date('2026-12-28T15:30:00Z'));
    check('한국 시각: 화요일 0시 30분의 어제는 월요일', k.today === 'tue' && k.yesterday === 'mon' && k.hhmm === 30, k);
}

// 5. 후속 답변 사실 블록 — 카카오 약국을 "닫음" 으로 세지 않는다
const facts = buildCardFollowupFacts('pharmacy', '```json:pharmacy\n' + JSON.stringify({ pharmacies: [ph, { ...ph, name: 'b' }] }) + '\n```', 'Korean');
check('후속 사실: 카카오 약국은 상태 모름 2', /0\D*\(.*\)\n.*0\D*\(.*\)\n.*2/.test(facts), facts);

// 6. 카드
const pr = read('components/PharmacyRenderer.tsx'), hr = read('components/HospitalRenderer.tsx');
check('약국 카드: 카카오면 영업중/종료 배지·영업중 수 감춤', /const viaKakao = data\.source === 'kakao'/.test(pr) && /\{!viaKakao && <span/.test(pr) && (pr.match(/totalKakao:/g) ?? []).length === 4);
check('병원 카드: 카카오면 "의사수 기준" 대신 출처, 안내 문구 표시', /data\.source === 'kakao' \? tt\.resultsKakao : data\.near && data\.as_of \? fill\(tt\.resultsNear, \{ p: data\.near, d: data\.as_of \}\) : data\.as_of \? fill\(tt\.resultsAsOf, \{ d: data\.as_of \}\) : tt\.results/.test(hr) && (hr.match(/resultsKakao:/g) ?? []).length === 4 && /\{data\.notice && \(/.test(hr));
check('.env.example 에 KAKAO_REST_API_KEY', /^KAKAO_REST_API_KEY=/m.test(read('.env.example')));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
