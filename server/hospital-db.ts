import type { SupabaseClient } from '@supabase/supabase-js';
import { hospitalPhone } from './hospital-phone';

/**
 * 병원 목록을 우리 DB 사본(`hira_hospitals`, 심평원 분기 파일)에서 찾는다 — 표·적재는 docs/guide/db/hira-hospitals.sql.
 * 못 찾으면 null: 표가 없거나 비었거나, 파일 기준일 뒤에 생긴 곳일 수 있어 부른 쪽이 심평원 API 로 이어 간다.
 */
type HospitalQuery = {
    sidoName: string; sidoCd: string;
    /** "수원시" 처럼 시도 자리에 온 시 이름 */
    city?: string;
    sigungu?: string; dong?: string; name?: string;
    /** 종별코드 — 여럿이면 그중 하나 */
    clCds?: string[]; subjectCd?: string;
    /** "대학병원" — 상급종합 + 이름에 대학이 있는 종합병원 */
    university?: boolean;
    /** 코드가 없는 진료과 — 간판으로 거른다 */
    nameStem?: string;
    /** 간판에 이 말이 있는 곳을 먼저 */
    preferStem?: string;
};
type HospitalRow = {
    name: string; address: string; phone: string | null; url: string | null; cl_name: string; doctors: number;
    opened: string | null; lat: number | null; lon: number | null; as_of: string; ykiho: string;
};

const LIMIT = 10;
/** 몇 시간 쉰 뒤 첫 조회는 3초를 넘긴다(12-29). 여기서 포기하면 심평원·카카오로 12초를 더 기다린다 */
const TIMEOUT_MS = 8000;
const COLUMNS = 'ykiho,name,address,phone,url,cl_name,doctors,opened,lat,lon,as_of';

/** 2026 행정구역 개편으로 없어진 이름 — 사람들은 옛 이름으로 묻는다 */
const RENAMED: Record<string, string[]> = {
    '220000 서구': ['인천서해구', '인천검단구'], '220000 중구': ['인천제물포구', '인천영종구'], '220000 동구': ['인천제물포구'],
};
/** 도구 인자는 모델이 쓴다 — 조건식 문법에 쓰이는 글자(쉼표·괄호·%·*)를 뺀다 */
const clean = (value: string | undefined): string => (value ?? '').replace(/[^가-힣A-Za-z0-9\s]/g, ' ').trim().replace(/\s+/g, ' ');

const UNIVERSITY_CLASS = 'cl_code.eq.01,and(cl_code.eq.11,name.ilike.*대학*)';
const toCard = (r: HospitalRow) => ({
    name: r.name, address: r.address, phone: hospitalPhone(r.phone, r.address), url: r.url ?? '', type: r.cl_name, doctor_count: r.doctors,
    established: (r.opened ?? '').replace(/-/g, '.'), lat: r.lat ?? 0, lon: r.lon ?? 0,
});
const asOfLabel = (r: HospitalRow) => r.as_of.slice(0, 7).replace('-', '.');

/** 앞 글자만으로는 "대학교" 를 붙여도 안 맞는 줄임말 */
const UNIVERSITY: Record<string, string> = { 고: '고려', 연: '연세', 이: '이화여자', 이화여: '이화여자', 중: '중앙', 건: '건국' };
/** "서울대병원"·"고대구로병원" → 등록 이름에 맞는 찾기 말("서울대학교%병원"). 줄임말 꼴이 아니면 빈 문자열 */
const expandUniversity = (name: string): string => {
    const m = name.replace(/ /g, '').match(/^(.+?)대(?:학교)?(.*병원)$/);
    return m ? `${UNIVERSITY[m[1]] ?? m[1]}대학교%${m[2]}` : '';
};

export async function searchHospitalDb(db: SupabaseClient, q: HospitalQuery): Promise<{ hospitals: object[]; asOf: string } | null> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const build = (preferred: string, name: string) => {
        let query = db.from('hira_hospitals').select(COLUMNS).eq('sido_cd', q.sidoCd);
        // 광주와 전남은 한 시도 코드로 합쳐졌다 — 물은 쪽만 남긴다
        if (q.sidoCd === '360000' && /^광주/.test(q.sidoName)) query = query.like('sggu_name', '광주%');
        if (q.sidoCd === '360000' && /^(전남|전라남도)$/.test(q.sidoName)) query = query.not('sggu_name', 'like', '광주%');
        const renamed = RENAMED[`${q.sidoCd} ${clean(q.sigungu)}`];
        if (renamed) query = query.in('sggu_name', renamed);
        else if (q.sidoCd !== '410000') for (const area of [clean(q.city), ...clean(q.sigungu).split(' ')].filter(Boolean)) query = query.ilike('address', `% ${area} %`);
        const dong = clean(q.dong).replace(/ /g, '');
        if (dong) query = query.or(`dong.eq.${dong},address.ilike.*${dong}*`);
        if (name) query = query.ilike('name', `%${name}%`);
        if (q.clCds?.length) query = query.in('cl_code', q.clCds);
        if (q.university) query = query.or(UNIVERSITY_CLASS);
        if (q.subjectCd) query = query.contains('subjects', [q.subjectCd]);
        for (const stem of [clean(q.nameStem), preferred].filter(Boolean)) query = query.ilike('name', `%${stem}%`);
        return query.order('doctors', { ascending: false }).order('name').limit(LIMIT).abortSignal(signal);
    };
    const prefer = clean(q.preferStem);
    const find = async (name: string): Promise<HospitalRow[]> => {
        const answers = await Promise.all([...(prefer ? [build(prefer, name)] : []), build('', name)]);
        const failed = answers.find((a) => a.error);
        if (failed?.error) throw new Error(failed.error.message);
        return [...new Map(answers.flatMap((a) => (a.data ?? []) as HospitalRow[]).map((r) => [r.ykiho, r])).values()].slice(0, LIMIT);
    };
    const name = clean(q.name);
    let rows = await find(name.replace(/ /g, '%'));
    // 물은 그대로 있으면 풀지 않는다 — "현대병원" 은 줄임말이 아니라 진짜 이름이다
    const expanded = expandUniversity(name);
    if (!rows.length && expanded) rows = await find(expanded);
    if (!rows.length) return null;
    return {
        asOf: asOfLabel(rows[0]),
        hospitals: rows.map(toCard),
    };
}

const EARTH_M = 6_371_000;
export function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
    const rad = Math.PI / 180, h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
    return Math.round(2 * EARTH_M * Math.asin(Math.sqrt(h)));
}

/** 가까운 데부터 넓힌다 — 도심은 1km 안에 천 곳이 넘어(한 번에 받는 상한) 좁은 원부터 봐야 가장 가까운 곳을 놓치지 않는다 */
const RADII_M = [400, 1000, 3000];
const ROW_LIMIT = 1000;
/** 조건 없이 "병원" 이라고 하면 치과·한의원은 뺀다 — 거리순에서는 가장 가까운 치과가 맨 위로 온다 */
const GENERAL_CLASSES = ['01', '11', '21', '31'];

/** 기준 장소에서 가까운 순. 구 경계는 보지 않는다(강남역의 길 건너는 서초구다). 간판에 과가 있는 곳이 먼저다. */
export async function searchHospitalNear(db: SupabaseClient, anchor: { lat: number; lon: number }, q: Pick<HospitalQuery, 'clCds' | 'university' | 'subjectCd' | 'nameStem' | 'preferStem'>): Promise<{ hospitals: object[]; asOf: string } | null> {
    const signal = AbortSignal.timeout(TIMEOUT_MS), prefer = clean(q.preferStem), stem = clean(q.nameStem);
    let found: { row: HospitalRow; distance: number; preferred: boolean }[] = [];
    for (const radius of RADII_M) {
        const dLat = radius / 111_320, dLon = dLat / Math.cos(anchor.lat * Math.PI / 180);
        let query = db.from('hira_hospitals').select(COLUMNS)
            .gte('lat', anchor.lat - dLat).lte('lat', anchor.lat + dLat).gte('lon', anchor.lon - dLon).lte('lon', anchor.lon + dLon);
        if (q.clCds?.length) query = query.in('cl_code', q.clCds);
        else if (q.university) query = query.or(UNIVERSITY_CLASS);
        else if (!q.subjectCd && !stem) query = query.in('cl_code', GENERAL_CLASSES);
        if (q.subjectCd) query = query.contains('subjects', [q.subjectCd]);
        if (stem) query = query.ilike('name', `%${stem}%`);
        const { data, error } = await query.limit(ROW_LIMIT).abortSignal(signal);
        if (error) throw new Error(error.message);
        found = (data as HospitalRow[]).map((row) => ({ row, distance: distanceMeters(anchor, { lat: row.lat ?? 0, lon: row.lon ?? 0 }), preferred: !!prefer && row.name.includes(prefer) }))
            .filter((f) => f.distance <= radius);
        // 간판에 과가 있는 곳은 걸어갈 만한 1km 까지만 더 찾는다 — 그 밖의 간판이 가까운 병원보다 앞서지 않게
        if (found.filter((f) => f.preferred || !prefer || radius >= 1000).length >= LIMIT) break;
    }
    if (!found.length) return null;
    found.sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.distance - b.distance || a.row.name.localeCompare(b.row.name, 'ko'));
    return { asOf: asOfLabel(found[0].row), hospitals: found.slice(0, LIMIT).map((f) => ({ ...toCard(f.row), distance_m: f.distance })) };
}

/** 기준 장소 둘레의 시도·시군구("서울특별시 서초구") — 구 단위로만 찾는 약국 API 가 어느 구를 물어야 하는지 병원 주소로 안다 */
export async function districtsNear(db: SupabaseClient, anchor: { lat: number; lon: number }, radius: number): Promise<string[]> {
    const dLat = radius / 111_320, dLon = dLat / Math.cos(anchor.lat * Math.PI / 180);
    const { data, error } = await db.from('hira_hospitals').select('address')
        .gte('lat', anchor.lat - dLat).lte('lat', anchor.lat + dLat).gte('lon', anchor.lon - dLon).lte('lon', anchor.lon + dLon)
        .limit(ROW_LIMIT).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw new Error(error.message);
    return [...new Set((data as { address: string }[]).map(({ address }) => {
        const [sido, ...rest] = address.split(' ');
        // "경기도 성남시 분당구" 는 분당구. 화성시의 구는 2026 에 생겨 약국 자료에는 대부분 시 이름뿐이다
        const area = rest[0] === '화성시' ? rest[0] : rest.slice(0, 2).filter((w) => /[시군구]$/.test(w)).pop();
        return [sido, area].filter(Boolean).join(' ');
    }))];
}

/** 도로명 + 건물번호("사가정로49길 53"). 카드마다 시도 표기와 층·동이 달라 이 부분만 견준다 */
const roadKey = (address: string): string => address.match(/\S+[로길]\s+(?:지하\s*)?\d+(?:-\d+)?/)?.[0].replace(/\s+/g, '') ?? '';
/** 도로명 앞의 시·군·구. 시도는 카드에 따라 빠지거나 줄어 견주지 않는다 */
const districts = (address: string): string[] => address.split(/\S+[로길]\s+(?:지하\s*)?\d/)[0].split(/\s+/).filter((w) => /[시군구]$/.test(w) && !/(특별|광역|통합|자치)/.test(w));

/** 카드에 나온 병원의 요양기호. 같은 이름이 전국에 수십 곳이라 주소까지 맞는 한 곳만 — 아니면 undefined(다른 병원의 진료시간을 답하지 않게) */
export async function findYkiho(db: SupabaseClient, name: string, address: string): Promise<string | undefined> {
    // 카드는 브라우저가 보낸 값이다. 아래 정규식은 길이의 제곱으로 느려진다(등록된 주소는 모두 200자 안)
    if (address.length > 200) return undefined;
    const key = roadKey(address), areas = districts(address);
    if (!key) return undefined;
    const { data, error } = await db.from('hira_hospitals').select('ykiho,address').eq('name', name).limit(ROW_LIMIT).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw new Error(error.message);
    const rows = data as { ykiho: string; address: string }[];
    const same = rows.filter((r) => r.address === address);
    const found = same.length ? same : rows.filter((r) => roadKey(r.address) === key && areas.every((area) => r.address.split(/\s+/).includes(area)));
    return found.length === 1 ? found[0].ykiho : undefined;
}
