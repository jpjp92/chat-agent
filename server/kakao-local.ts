/**
 * 카카오 로컬 키워드 검색 — 병원·약국 공공 API 가 응답하지 않을 때 대체(PLAN_PLACE_FALLBACK_261213).
 * 이름·주소·전화·위경도·카카오맵 링크는 있지만 의사 수·개설일·종별·영업시간은 없다 — 카드는 출처를 밝히고 그 칸을 감춘다.
 * 키(`KAKAO_REST_API_KEY`, 서버 전용)가 없으면 대체하지 않는다.
 */
interface KakaoPlace {
    place_name: string;
    category_name?: string;
    phone?: string;
    address_name?: string;
    road_address_name?: string;
    x: string;
    y: string;
    place_url?: string;
}

type KakaoCategory = 'HP8' | 'PM9';

const TIMEOUT_MS = 5000;

export const kakaoLocalEnabled = (): boolean => !!process.env.KAKAO_REST_API_KEY;

async function searchPage(query: string, category: KakaoCategory | null, page: number): Promise<KakaoPlace[]> {
    const qs = new URLSearchParams({ query, ...(category ? { category_group_code: category } : {}), size: '15', page: String(page) });
    const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${qs}`, {
        headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_API_KEY}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`kakao local ${res.status}`);
    const j = await res.json();
    return Array.isArray(j?.documents) ? j.documents : [];
}

/** 2쪽(30건)을 함께 받는다 — 구 이름으로 거르면 줄어들어서. 한쪽이 실패해도 다른 쪽은 쓴다 */
export async function kakaoKeywordSearch(query: string, category: KakaoCategory): Promise<KakaoPlace[]> {
    const pages = await Promise.allSettled([searchPage(query, category, 1), searchPage(query, category, 2)]);
    const ok = pages.flatMap((p) => (p.status === 'fulfilled' ? p.value : []));
    if (!ok.length && pages.every((p) => p.status === 'rejected')) throw (pages[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    return ok.filter((d) => {
        const k = `${d.place_name}|${d.x}|${d.y}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/**
 * 기준 장소("강남역"·"코엑스")의 좌표. 이름이 그 말로 시작하고 `inSido`(주소의 첫 칸)를 통과한 첫 결과만 믿는다 —
 * 카카오는 없는 이름에도 비슷한 곳을 돌려주고, "시청역" 은 전국에 여럿이다. 못 찾으면 null.
 */
export async function findPlaceAnchor(place: string, sidoName: string, inSido: (addressHead: string) => boolean): Promise<{ lat: number; lon: number } | null> {
    if (!kakaoLocalEnabled()) return null;
    const docs = await searchPage(`${sidoName} ${place}`, null, 1);
    // 영어 이름("Seoul Station")은 카카오가 한글 이름으로 바꿔 주고, 모르면 빈 목록이다 — 이름을 견줄 수 없어 첫 결과를 쓴다
    const korean = /[가-힣]/.test(place);
    const hit = docs.find((d) => (!korean || squash(d.place_name).startsWith(squash(place))) && inSido((d.address_name ?? '').split(' ')[0]));
    return hit ? { lat: coord(hit.y), lon: coord(hit.x) } : null;
}

/** 키워드 검색은 이웃 구도 섞어 준다 — 물어본 구가 주소에 든 것만 */
export function inArea(d: KakaoPlace, sigungu?: string): boolean {
    const area = sigungu?.trim().split(/\s+/).pop();
    if (!area) return true;
    return `${d.address_name ?? ''} ${d.road_address_name ?? ''}`.includes(area);
}

const coord = (v: string) => Math.round((parseFloat(v) || 0) * 1e6) / 1e6;

/**
 * 병원 종류 — "의료,건강 > 병원 > 내과" → "내과". 체인은 "… > 피부과 > 유앤아이의원" 처럼 마지막에 상호가 붙어
 * 셋째 칸(진료과·대학병원 등)을 쓴다. 칸이 모자라면 마지막.
 */
export const placeKind = (c?: string): string => {
    const parts = (c ?? '').split('>').map((s) => s.trim()).filter(Boolean);
    return parts[2] ?? parts[parts.length - 1] ?? '';
};

export function toHospital(d: KakaoPlace) {
    return {
        name: d.place_name,
        address: d.road_address_name || d.address_name || '',
        phone: d.phone || '',
        // place_url 은 카카오 장소 페이지라 카드의 "병원 홈페이지" 버튼에 넣지 않는다 — 지도 버튼이 이미 카카오맵을 연다
        url: '',
        type: placeKind(d.category_name),
        doctor_count: 0,
        established: '',
        lat: coord(d.y),
        lon: coord(d.x),
    };
}

export function toPharmacy(d: KakaoPlace) {
    return {
        name: d.place_name,
        address: d.road_address_name || d.address_name || '',
        phone: d.phone || '',
        lat: coord(d.y),
        lon: coord(d.x),
        // 영업 여부를 모른다 — false 로 두면 후속 답변 사실 블록(card-followup)이 "지금 닫음" 으로 센다
        hours_today: '',
    };
}
