import { tool } from "@langchain/core/tools";
import { z } from "zod";
import https from "https";
import { buildCardToolOutput } from "./card-tool-output";
import { breakerFail, breakerOk, breakerOpen } from "../upstream-breaker";
import { districtsNear, distanceMeters } from "../hospital-db";
import { findPlaceAnchor, inArea, kakaoKeywordSearch, kakaoLocalEnabled, toPharmacy } from "../kakao-local";
import { formatHhmm, isOpenAt, koreaClock } from "../../lib/pharmacy-hours";
import { sidoCode, splitPlace } from "./hospital-tool";

const PHARM = 'pharmacy';
const FAIL_NOTICE = '약국 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
const KAKAO_NOTICE = '약국 조회가 응답하지 않아 카카오 지도 검색 결과로 보여 드립니다(영업시간 없음 — 방문 전 전화로 확인하세요).';

/** 약국 API 가 응답하지 않을 때 카카오 로컬 검색으로 같은 카드(PLAN_PLACE_FALLBACK_261213). 영업시간은 지어내지 않는다 */
async function kakaoPharmacyCard(query: string, checkedAt: string, area: string, sigungu: string | undefined, keyword: string | undefined): Promise<string | null> {
    if (!kakaoLocalEnabled()) return null;
    try {
        const inGu = (await kakaoKeywordSearch([area, keyword, '약국'].filter(Boolean).join(' '), 'PM9'))
            .filter((d) => inArea(d, sigungu));
        // 동·도로명·약국명은 기존 경로처럼 이름·주소에서 거른다. 카카오 검색어가 이미 담고 있어 비면 거르기 전 목록을 쓴다
        const kw = keyword?.trim();
        const hit = kw ? inGu.filter((d) => `${d.place_name} ${d.address_name ?? ''} ${d.road_address_name ?? ''}`.includes(kw)) : inGu;
        const docs = hit.length ? hit : inGu;
        if (!docs.length) return null;
        const pharmacies = docs.slice(0, 10).map(toPharmacy);
        console.warn('[PharmacyTool] kakao fallback:', pharmacies.length);
        return buildCardToolOutput('pharmacy', { query, checked_at: checkedAt, count: pharmacies.length, pharmacies, source: 'kakao', notice: KAKAO_NOTICE });
    } catch (e) {
        console.warn('[PharmacyTool] kakao fallback failed:', (e as Error)?.message);
        return null;
    }
}

// 국립중앙의료원 전국약국정보조회서비스
// Endpoint: getParmacyListInfoInqire (시도/시군구 기반 목록 조회)
// 참고: node fetch 가 apis.data.go.kr TLS 에서 멈춘다 → https 모듈 사용
const PHARM_KEY = process.env.PHARM_KEY || '';  // 인코딩 키

/** Node https 모듈로 GET 요청 */
function httpsGet(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { timeout: 10000 }, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
    });
}

/** XML에서 <tag>value</tag> 패턴 파싱 */
function parseXmlItems(xml: string): { totalCount: number; items: any[] } {
    const totalMatch = xml.match(/<totalCount>(\d+)<\/totalCount>/);
    const totalCount = totalMatch ? parseInt(totalMatch[1]) : 0;
    const itemBlocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    const items = itemBlocks.map(m => {
        const fields: Record<string, string> = {};
        for (const [, tag, val] of m[1].matchAll(/<([^>/\s]+)>([^<]*)<\/\1>/g)) {
            fields[tag] = val.trim();
        }
        return fields;
    });
    return { totalCount, items };
}

/** 영업 시간 범위 문자열 생성 */
const range = (s: string, c: string) => s ? `${formatHhmm(s)}~${formatHhmm(c)}` : '휴무';

type PharmacyItem = Record<string, string>;
type Clock = ReturnType<typeof koreaClock>;

/** 한 지역의 약국 전부. 응답이 없거나 본문이 비면 던진다 — 0건과 장애를 섞지 않는다 */
async function listPharmacies(sido: string, sigungu?: string): Promise<PharmacyItem[]> {
    // 1페이지에 최대 1000건을 한 번에 조회하여 넓은 구역(예: 전주시 전체)도 누락 없이 커버
    const qs = new URLSearchParams({ ...(sido ? { Q0: sido } : {}), ...(sigungu ? { Q1: sigungu } : {}), numOfRows: '1000', pageNo: '1' });
    try {
        const xml = await httpsGet(`https://apis.data.go.kr/B552657/ErmctInsttInfoInqireService/getParmacyListInfoInqire?serviceKey=${PHARM_KEY}&${qs}`);
        // `<totalCount>`가 없으면 정상 응답이 아니다 — 백엔드가 느려지면 200 + 빈 본문을 돌려준다(병원 도구와 같은 경우)
        if (!xml.includes('<totalCount>')) throw new Error(`empty body: len=${xml.length}`);
        breakerOk(PHARM);
        return parseXmlItems(xml).items;
    } catch (e) {
        breakerFail(PHARM);
        throw e;
    }
}

const toCard = (p: PharmacyItem, clock: Clock) => {
    const hours = {
        mon: range(p.dutyTime1s, p.dutyTime1c), tue: range(p.dutyTime2s, p.dutyTime2c), wed: range(p.dutyTime3s, p.dutyTime3c),
        thu: range(p.dutyTime4s, p.dutyTime4c), fri: range(p.dutyTime5s, p.dutyTime5c), sat: range(p.dutyTime6s, p.dutyTime6c),
        sun: range(p.dutyTime7s, p.dutyTime7c), holiday: range(p.dutyTime8s, p.dutyTime8c),
    };
    return {
        name: p.dutyName, address: p.dutyAddr, phone: p.dutyTel1,
        lat: parseFloat(p.wgs84Lat) || 0, lon: parseFloat(p.wgs84Lon) || 0,
        hours_today: hours[clock.today],
        is_open_now: isOpenAt(hours[clock.today], hours[clock.yesterday], clock.hhmm),
        hours,
    };
};

/** 이름·주소에 말이 든 약국만 */
const matching = (items: PharmacyItem[], keyword: string): PharmacyItem[] => {
    const kw = keyword.toLowerCase().trim();
    return items.filter((p) => p.dutyName?.toLowerCase().includes(kw) || p.dutyAddr?.toLowerCase().includes(kw));
};

/** 2026 개편 전후 이름이 약국 자료에 섞여 있다(인천 서구 174곳·서해구 28곳) — 한쪽만 물으면 대부분 빠진다 */
const SAME_AREAS = [['서구', '서해구', '검단구'], ['중구', '동구', '제물포구', '영종구']];
export function pharmacyAreas(area: string): [sido: string, sigungu?: string][] {
    const [sido, sigungu] = area.split(' ');
    if (sido === '인천광역시') return (SAME_AREAS.find((g) => g.includes(sigungu)) ?? [sigungu]).map((gu) => [sido, gu]);
    if (sido === '전남광주통합특별시') return [[sido, sigungu], [/구$/.test(sigungu ?? '') ? '광주광역시' : '전라남도', sigungu]];
    return [[sido, sigungu]];
}

const NEAR_RADII_M = [1000, 3000];
// 3km 안에 연 곳이 없을 때만 — 밤에는 조금 더 가면 연 곳이 있는데 닫힌 곳만 보여 주던 것(판교역 3.03km)
const WIDE_RADII_M = [5000, 10000];
const WIDE_WAIT_MS = 4000;
type Anchor = { lat: number; lon: number };

/**
 * 기준 장소에서 가까운 약국 — 영업 중인 곳이 먼저, 그 안에서 거리순. 1km 안에 연 곳이 없으면 3km, 그래도 없으면 10km 까지 본다.
 * 약국 이름을 댔으면 그 약국을 찾는 것이라 3km 에서 멈춘다.
 * 좌표로 찾는 API(getParmacyLcinfoInqire)는 지금 연 곳만 주고 요일별 시간이 없어, 둘레 구의 목록을 받아 직접 잰다.
 */
async function nearestPharmacies(anchor: Anchor, fallbackArea: string, keyword: string | undefined, clock: Clock) {
    const lists = new Map<string, Promise<PharmacyItem[]>>();
    let best: (ReturnType<typeof toCard> & { distance_m: number })[] = [];
    let searched = 0, knowsAreas = true;
    for (const radius of keyword ? NEAR_RADII_M : [...NEAR_RADII_M, ...WIDE_RADII_M]) {
        const wide = radius > 3000;
        const areas = await areasAround(anchor, radius);
        knowsAreas &&= areas.length > 0;
        for (const [sido, sigungu] of (areas.length ? areas : [fallbackArea]).flatMap(pharmacyAreas)) {
            const key = `${sido} ${sigungu ?? ''}`;
            if (!lists.has(key)) lists.set(key, listPharmacies(sido, sigungu));
        }
        const pending = Promise.all(lists.values());
        // 넓혀 찾다 늦거나 실패하면 이미 찾은 가까운 목록을 쓴다 — 먼 구 하나 때문에 카카오 결과로 바뀌지 않게
        let timer: ReturnType<typeof setTimeout> | undefined;
        const got = wide
            ? await Promise.race([pending.catch(() => null), new Promise<null>((ok) => { timer = setTimeout(ok, WIDE_WAIT_MS, null); })])
            : await pending;
        clearTimeout(timer);
        if (!got) { console.warn('[PharmacyTool] wide search stopped at', radius); breakerOk(PHARM); break; }
        const all = got.flat();
        const named = keyword ? matching(all, keyword) : [];
        const unique = new Map((named.length ? named : all).map((p) => [p.hpid || `${p.dutyName} ${p.dutyAddr}`, p]));
        const found = [...unique.values()].map((p) => { const card = toCard(p, clock); return { ...card, distance_m: distanceMeters(anchor, card) }; })
            .filter((c) => c.distance_m <= radius);
        if (!best.length || found.some((c) => c.is_open_now)) best = found;
        searched = radius;
        if (best.some((c) => c.is_open_now)) break;
    }
    const open = best.some((c) => c.is_open_now);
    const notice = keyword || !best.length || (open && searched <= 3000) ? undefined
        : open ? '가까운 곳에는 지금 연 약국이 없어 더 멀리서 찾았습니다. 가기 전에 전화로 확인하세요.'
            // 둘레 구를 몰라 한 구만 봤으면 거리를 단정하지 않는다
            : `${knowsAreas ? `${searched / 1000}km 안에` : '가까운 곳에'} 지금 연 약국이 없습니다. 급하면 119나 응급의료포털(e-gen.or.kr)에서 확인하세요.`;
    const pharmacies = best.sort((a, b) => Number(b.is_open_now) - Number(a.is_open_now) || a.distance_m - b.distance_m).slice(0, 10);
    return { pharmacies, notice };
}

/** DB 를 못 읽으면 빈 목록 — 모델이 준 구에서만 찾는다 */
async function areasAround(anchor: Anchor, radius: number): Promise<string[]> {
    try {
        const { supabaseAdmin } = await import('../supabase');
        return supabaseAdmin ? await districtsNear(supabaseAdmin, anchor, radius) : [];
    } catch (e) {
        console.warn('[PharmacyTool] district lookup failed:', (e as Error)?.message);
        return [];
    }
}

/** 약국 API 는 바뀐 이름만 안다 — 옛 이름으로 물으면 오류 없이 0건이다 */
const RENAMED_SIDO: Record<string, string> = { '전라북도': '전북특별자치도', '강원도': '강원특별자치도' };

export const PHARMACY_NEAR_DESCRIPTION = "사용자가 질문에 **직접 적은** 역·건물·학교·병원·명소 이름. 그 장소에서 가까운 순으로 찾습니다. 적은 이름 그대로 넣으세요. 동네나 시·구·동·도로 이름만 적었으면 \"역\"을 붙이지 말고 비워 두고, 그 지역은 sigungu·keyword 에 넣으세요.";

export const pharmacyTool = tool(
    async ({ sido: givenSido, sigungu: givenSigungu, keyword: givenKeyword, near_place }: { sido: string; sigungu?: string; keyword?: string; near_place?: string; current_time_kst?: string }) => {
        const cleanSido = givenSido.replace(/[^가-힣\s]/g, '').trim() || givenSido;
        const sido = RENAMED_SIDO[cleanSido] ?? cleanSido;
        const place = splitPlace(near_place, givenKeyword);
        const sigungu = givenSigungu?.trim() || place.sigungu;
        // 이름·주소로 거를 말만 남긴다 — 다른 칸에 이미 있는 말("강남"·"종로")과 시간 조건("일요일")은 거르면 0건이 된다
        const keyword = place.dong === place.near ? undefined
            : place.dong?.split(/\s+/).filter((w) => !sigungu?.includes(w) && !/^(.요일|평일|주말|공휴일|야간|심야|오늘|지금|24시간?|영업중?)$/.test(w)).join(' ') || undefined;
        const labelOf = (near?: string) => [sido, sigungu, near, keyword].filter(Boolean).join(' ');
        const clock = koreaClock();
        const checkedAt = new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium', hour12: false,
        }).format(new Date()).replace(' ', 'T') + '+09:00';
        try {
            // API는 '전주시 완산구' 처럼 시와 구가 결합된 형태를 인식하지 못함 (0건 반환).
            // 띄어쓰기가 있다면 무조건 마지막 단어('완산구')만 추출하여 사용.
            const cleanSigungu = sigungu?.split(/\s+/).pop();
            const viaKakao = () => place.near
                ? kakaoPharmacyCard(labelOf(place.near), checkedAt, place.near, undefined, undefined)
                : kakaoPharmacyCard(labelOf(), checkedAt, cleanSigungu || sido, cleanSigungu, keyword);
            // 방금 실패한 약국 API 는 잠시 건너뛴다
            if (breakerOpen(PHARM)) {
                const card = await viaKakao();
                if (card) return card;
            }

            const nearCard = async (near: string, name?: string): Promise<string | null> => {
                const anchor = await findPlaceAnchor(near, sido, (head) => sidoCode(head) === sidoCode(sido)).catch(() => null);
                if (!anchor) return null;
                const { pharmacies, notice } = await nearestPharmacies(anchor, [sido, cleanSigungu].filter(Boolean).join(' '), name, clock);
                return pharmacies.length ? buildCardToolOutput('pharmacy', { query: name ? labelOf(near) : [sido, sigungu, near].filter(Boolean).join(' '), checked_at: checkedAt, count: pharmacies.length, pharmacies, near, ...(notice ? { notice } : {}) }) : null;
            };
            let items: PharmacyItem[], widened = false;
            try {
                if (place.near) {
                    const card = await nearCard(place.near, keyword);
                    if (card) return card;
                }
                items = await listPharmacies(sido, cleanSigungu);
                if (keyword) items = matching(items, keyword);
                else if (place.near) {
                    const named = matching(items, place.near);
                    widened = !named.length;
                    if (!widened) items = named;
                }
                // "코엑스" 가 이름 칸으로 오면 주소에 없어 0건이다 — 동·도로·약국 이름이 아니면 장소로 다시 본다
                if (!items.length && keyword && !place.near && !/(약국|[동읍면리로길가]|\d)$/.test(keyword)) {
                    const card = await nearCard(keyword);
                    if (card) return card;
                }
            } catch (e) {
                console.warn('[PharmacyTool] API failed:', (e as Error)?.message);
                const card = await viaKakao();
                if (card) return card;
                return buildCardToolOutput('pharmacy', { query: labelOf(place.near), checked_at: checkedAt, count: 0, pharmacies: [], notice: FAIL_NOTICE });
            }

            const query = labelOf(place.near);
            if (!items.length) {
                return buildCardToolOutput('pharmacy', {
                    query, checked_at: checkedAt, count: 0, pharmacies: [],
                    notice: '해당 조건에 맞는 약국 정보를 찾을 수 없습니다.',
                });
            }

            // 영업중 > 일·공휴일 영업 > 토요일 영업, 같으면 가나다순
            const pharmacies = items.map((p) => {
                const card = toCard(p, clock);
                return { ...card, score: (card.is_open_now ? 100 : 0) + (p.dutyTime7s || p.dutyTime8s ? 20 : 0) + (p.dutyTime6s ? 10 : 0) };
            }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ko')).slice(0, 10);

            const isRoadKeyword = Boolean(keyword && /(?:로|길)(?:\s+\d.*)?$/.test(keyword));
            return buildCardToolOutput('pharmacy', {
                query, checked_at: checkedAt, count: pharmacies.length, pharmacies,
                ...(isRoadKeyword ? { notice: '도로명과 일치하는 결과이며, 사용자 위치 기준 거리순은 아닙니다.' } : widened ? { notice: `${place.near} 근처에서 찾지 못해 지역 전체에서 찾았습니다.` } : {}),
            });
        } catch (error: any) {
            console.error('[PharmacyTool] Exception:', error);
            return buildCardToolOutput('pharmacy', { query: labelOf(place.near), checked_at: checkedAt, count: 0, pharmacies: [], notice: FAIL_NOTICE });
        }
    },
    {
        name: "pharmacyTool",
        description: `전국 약국 위치와 영업시간을 검색합니다. 도로명·세부 주소·동 이름·약국명도 keyword로 필터링할 수 있으므로 도로명 요청을 거절하지 마세요. 시도(sido)와 시군구(sigungu)는 분리해서 전달합니다. (예: sido="경기도", sigungu="일산동구", keyword="중앙로"). 역·건물 이름은 near_place 로 받아 그곳에서 가까운 순으로 찾습니다. 도로명 결과는 주소 일치 목록이며 거리순은 아닙니다. 결과는 UI 카드 데이터입니다.`,
        schema: z.object({
            sido: z.string().describe("약국이 위치한 '시/도'의 공식 명칭 (예: 서울특별시, 경기도, 전북특별자치도, 강원특별자치도 등). 사용자가 '전주 덕진구'나 '동탄'처럼 시/도를 생략해도, 올바른 공식 시/도 명칭을 유추해서 반드시 입력해야 합니다."),
            sigungu: z.string().optional().describe("약국이 위치한 '시/군/구'의 명칭. **[주의]** '전주시 덕진구', '수원시 영통구'처럼 '시'와 '구'가 합쳐진 지명인 경우, 앞의 '시'를 제외하고 '덕진구' 처럼 최종 '구' 단위만 입력하세요. 단, 사용자가 '구'를 언급하지 않고 '전주', '수원' 등 '시'만 말한 경우에는 해당 시 이름 전체(예: '전주시', '수원시')를 입력하세요."),
            keyword: z.string().optional().describe("사용자가 도로명(예: '안덕원로', '테헤란로'), 동 이름(예: '중화산동'), 약국 이름(예: '종로약국'), 또는 세부 주소를 명시한 경우 원문의 핵심 주소 키워드를 입력하세요. 도로명도 지원됩니다. 없으면 생략합니다."),
            near_place: z.string().optional().describe(PHARMACY_NEAR_DESCRIPTION),
            current_time_kst: z.string().optional().describe("호환성용 선택 필드. 현재 영업 여부는 서버의 한국 표준시를 기준으로 계산하므로 보통 생략합니다."),
        }),
    }
);
