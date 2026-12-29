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
    clCd?: string; subjectCd?: string;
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
const TIMEOUT_MS = 3000;
const COLUMNS = 'ykiho,name,address,phone,url,cl_name,doctors,opened,lat,lon,as_of';

/** 2026 행정구역 개편으로 없어진 이름 — 사람들은 옛 이름으로 묻는다 */
const RENAMED: Record<string, string[]> = {
    '220000 서구': ['인천서해구', '인천검단구'], '220000 중구': ['인천제물포구', '인천영종구'], '220000 동구': ['인천제물포구'],
};
/** 도구 인자는 모델이 쓴다 — 조건식 문법에 쓰이는 글자(쉼표·괄호·%·*)를 뺀다 */
const clean = (value: string | undefined): string => (value ?? '').replace(/[^가-힣A-Za-z0-9\s]/g, ' ').trim().replace(/\s+/g, ' ');

export async function searchHospitalDb(db: SupabaseClient, q: HospitalQuery): Promise<{ hospitals: object[]; asOf: string } | null> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const build = (preferred: string) => {
        let query = db.from('hira_hospitals').select(COLUMNS).eq('sido_cd', q.sidoCd);
        // 광주와 전남은 한 시도 코드로 합쳐졌다 — 물은 쪽만 남긴다
        if (q.sidoCd === '360000' && /^광주/.test(q.sidoName)) query = query.like('sggu_name', '광주%');
        if (q.sidoCd === '360000' && /^(전남|전라남도)$/.test(q.sidoName)) query = query.not('sggu_name', 'like', '광주%');
        const renamed = RENAMED[`${q.sidoCd} ${clean(q.sigungu)}`];
        if (renamed) query = query.in('sggu_name', renamed);
        else if (q.sidoCd !== '410000') for (const area of [clean(q.city), ...clean(q.sigungu).split(' ')].filter(Boolean)) query = query.ilike('address', `% ${area} %`);
        const dong = clean(q.dong).replace(/ /g, '');
        if (dong) query = query.or(`dong.eq.${dong},address.ilike.*${dong}*`);
        if (clean(q.name)) query = query.ilike('name', `%${clean(q.name).replace(/ /g, '%')}%`);
        if (q.clCd) query = query.eq('cl_code', q.clCd);
        if (q.subjectCd) query = query.contains('subjects', [q.subjectCd]);
        for (const stem of [clean(q.nameStem), preferred].filter(Boolean)) query = query.ilike('name', `%${stem}%`);
        return query.order('doctors', { ascending: false }).order('name').limit(LIMIT).abortSignal(signal);
    };
    const prefer = clean(q.preferStem);
    const answers = await Promise.all([...(prefer ? [build(prefer)] : []), build('')]);
    const failed = answers.find((a) => a.error);
    if (failed?.error) throw new Error(failed.error.message);
    const rows = [...new Map(answers.flatMap((a) => (a.data ?? []) as HospitalRow[]).map((r) => [r.ykiho, r])).values()].slice(0, LIMIT);
    if (!rows.length) return null;
    return {
        asOf: rows[0].as_of.slice(0, 7).replace('-', '.'),
        hospitals: rows.map((r) => ({
            name: r.name, address: r.address, phone: r.phone ?? '', url: r.url ?? '', type: r.cl_name, doctor_count: r.doctors,
            established: (r.opened ?? '').replace(/-/g, '.'), lat: r.lat ?? 0, lon: r.lon ?? 0,
        })),
    };
}
