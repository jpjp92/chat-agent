import type { SupabaseClient } from '@supabase/supabase-js';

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
        if (q.university) query = query.or('cl_code.eq.01,and(cl_code.eq.11,name.ilike.*대학*)');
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
        asOf: rows[0].as_of.slice(0, 7).replace('-', '.'),
        hospitals: rows.map((r) => ({
            name: r.name, address: r.address, phone: r.phone ?? '', url: r.url ?? '', type: r.cl_name, doctor_count: r.doctors,
            established: (r.opened ?? '').replace(/-/g, '.'), lat: r.lat ?? 0, lon: r.lon ?? 0,
        })),
    };
}
