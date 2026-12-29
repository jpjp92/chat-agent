/**
 * 장소 카드 인라인 지도 하니스 — `npx tsx tests/test-place-map.mts`
 *
 * 동물병원 인허가 좌표(EPSG:5174 TM) → 위경도 변환이 proj4 결과와 맞는지, 지도에 찍을 좌표 판정, 카드 4종(약국·병원·
 * 동물병원·영화관)이 PlaceMap 을 쓰는지, 키가 없으면 지도를 그리지 않고 SDK 는 화면에 들어올 때만 부르는지(PLAN_INLINE_MAP_261213).
 */
import { readFileSync } from 'node:fs';
import { tm5174ToWgs84 } from '../lib/geo/tm';
import { isMappable, mappable } from '../lib/geo/places';
import { theaterCoords } from '../lib/theater-coords';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`); };
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// 1. 좌표 변환 — 기준값은 proj4(EPSG:5174 정의)로 잰 것, 주소 위치와 대조 완료(PLAN §1)
const REF: [string, number, number, number, number][] = [
    ['학동로 413(청담동)', 203924.633723523, 446220.841825233, 37.51821, 127.04518],
    ['개포로 310(개포동)', 205137.172932747, 442329.621421183, 37.48314, 127.05887],
];
for (const [name, x, y, lat, lon] of REF) {
    const r = tm5174ToWgs84(x, y);
    check(`TM→위경도 ${name} (1e-5° 이내)`, !!r && Math.abs(r.lat - lat) < 1e-5 && Math.abs(r.lon - lon) < 1e-5, r);
}
check('TM 0·NaN·음수는 null', tm5174ToWgs84(0, 0) === null && tm5174ToWgs84(NaN, 1) === null && tm5174ToWgs84(-1, 400000) === null);
check('한국 밖으로 떨어지는 값은 null', tm5174ToWgs84(9_000_000, 9_000_000) === null);

// 2. 지도에 찍을 좌표 판정
check('0,0(좌표 안 준 항목)은 제외', !isMappable(0, 0));
check('서울·제주·독도는 포함', isMappable(37.56, 126.97) && isMappable(33.5, 126.5) && isMappable(37.24, 131.86));
check('빈 문자열·undefined 제외', !isMappable('', '') && !isMappable(undefined, undefined));
check('mappable 은 찍을 것만', mappable([{ lat: 37.5, lon: 127 }, { lat: 0, lon: 0 }]).length === 1);

// 3. 영화관 좌표표 조회
check('좌표표에 없는 지점·빈 코드는 null', theaterCoords('cgv', 'no-such') === null && theaterCoords('mega', '') === null);
const table = JSON.parse(read('data/theater-coords.json')) as Record<string, Record<string, { lat: number; lon: number }>>;
const counts = (['cgv', 'lotte', 'mega'] as const).map((c) => Object.keys(table[c] || {}).length);
check('좌표표 지점 수(2026-12-13 399/416 — 크게 줄면 다시 만든 결과 확인)', counts[0] >= 160 && counts[1] >= 120 && counts[2] >= 100, counts);
const near = (p: { lat: number; lon: number } | null, lat: number, lon: number) => !!p && Math.abs(p.lat - lat) < 0.003 && Math.abs(p.lon - lon) < 0.003;
check('알려진 지점: CGV 강남(강남대로 438)·메가박스 강남(서초대로77길)·롯데 가산디지털',
    near(theaterCoords('cgv', '0056'), 37.5018, 127.0262) && near(theaterCoords('mega', '1372'), 37.4982, 127.0264) && near(theaterCoords('lotte', '1|1|1013'), 37.4773, 126.8896));
const dupFree = (['cgv', 'lotte', 'mega'] as const).every((c) => {
    const seen = new Set(Object.values(table[c] || {}).map((e) => `${e.lat.toFixed(4)},${e.lon.toFixed(4)}`));
    return seen.size === Object.keys(table[c] || {}).length;
});
check('같은 체인에서 두 지점이 한 좌표로 몰리지 않음(포항→남포항 같은 오매칭)', dupFree);
check('좌표표 값은 모두 한국 범위', (['cgv', 'lotte', 'mega'] as const).every((c) => Object.values(table[c] || {}).every((e) => isMappable(e.lat, e.lon))));

// 4. 동물병원 도구가 인허가 좌표를 위경도로 넘긴다
const vetTool = read('server/agent/vet-tool.ts');
check('vet-tool: CRD_INFO_X/Y → tm5174ToWgs84 → lat·lon(없으면 0)', /vetLatLon\(h\.CRD_INFO_X, h\.CRD_INFO_Y\)/.test(vetTool) && /tm5174ToWgs84\(/.test(vetTool) && /\{ lat: 0, lon: 0 \}/.test(vetTool));

// 5. 지도 컴포넌트
const map = read('components/PlaceMap.tsx');
check('PlaceMap: 키 없으면·실패하면·장소 없으면 렌더 안 함', /if \(!mapKey \|\| failed \|\| places\.length === 0\) return null;/.test(map));
check('PlaceMap: 키는 빌드에 넣지 않고 /api/map-key 에서', /authedFetch\('\/api\/map-key'\)/.test(map) && !/process\.env/.test(map));
const keyRoute = read('app/api/map-key/route.ts');
check('map-key 라우트: 서버 env KAKAO_JS_API_KEY, 실행 시점, 로그인 확인', /process\.env\.KAKAO_JS_API_KEY/.test(keyRoute) && /force-dynamic/.test(keyRoute) && /requireProfile\(req, 'map-key'\)/.test(keyRoute));
check('PlaceMap: SDK 는 autoload=false + kakao.maps.load', /autoload=false/.test(map) && /kakao\.maps\.load\(/.test(map));
check('PlaceMap: 고른 핀은 색 뒤집기(흰 바탕·색 숫자), 나머지는 흐리게', /background:\$\{active \? '#fff' : color\}/.test(map) && /state === 'dim' \? 0\.55/.test(map));
check('PlaceMap: 누르면 그 핀으로 panTo(확대 그대로), hover 는 이동 없음', /map\.panTo\(/.test(map) && /\}, \[panTarget, ready\]\);/.test(map) && !/setLevel\([^)]*\)[^\n]*panTarget/.test(map));
check('PlaceMap: 화면에 들어올 때만 SDK 를 부른다(IntersectionObserver)', /new IntersectionObserver/.test(map) && /if \(!visible \|\| !mapKey \|\| mapRef\.current\) return;/.test(map));
check('PlaceMap: 핀 가운데가 좌표에 온다(yAnchor 로만 맞춘다)', /yAnchor: 0\.5/.test(map) && !/translateY/.test(map));
check('PlaceMap: 강조만 바뀔 땐 범위를 다시 맞추지 않는다', /\}, \[ready, places\]\);/.test(map));

// 6. 카드 연결
for (const [file, arr] of [['components/PharmacyRenderer.tsx', 'pharmacies'], ['components/HospitalRenderer.tsx', 'hospitals'], ['components/VetRenderer.tsx', 'vets']] as const) {
    const src = read(file);
    check(`${file.split('/')[1]}: 페이지 항목 번호 핀 + 목록 배지·강조`,
        new RegExp(`usePagePlaces\\(data\\?\\.${arr} \\?\\? EMPTY_`).test(src) && /<PlaceMap places=\{pin\.places\}/.test(src)
        && /<PinBadge label=\{pin\.labelFor\(i\)\}/.test(src) && /data-place-key=\{pin\.keyFor\(i\)\}/.test(src));
    check(`${file.split('/')[1]}: 핀 색·제목 함수는 모듈 상수(렌더마다 범위 재조정 방지)`, /^const PIN_COLOR = /m.test(src) && /^const pinTitle = /m.test(src));
}
const vet = read('components/VetRenderer.tsx');
check('동물병원: 좌표 있으면 위치 링크, 없으면 검색 링크', /isMappable\(v\.lat, v\.lon\)\s*\n?\s*\? `https:\/\/map\.kakao\.com\/link\/map\//.test(vet) && /link\/search\//.test(vet));
const movie = read('components/MovieRenderer.tsx');
check('영화관: 고른 지점을 위로 알리고 좌표표에 있는 것만 핀', /onBranch\?\.\(chainKey, branch\)/.test(movie) && /theaterCoords\(ch\.key, b\?\.code\)/.test(movie) && /<PlaceMap places=\{places\}/.test(movie));

for (const f of ['PharmacyRenderer', 'HospitalRenderer', 'VetRenderer']) {
    const src = read(`components/${f}.tsx`);
    check(`${f}: 목록 항목 누르면 강조 + 지도 이동`, /onClick=\{\(\) => pin\.focus\(i\)\}/.test(src) && /panTarget=\{pin\.panTarget\}/.test(src));
}

// 7. 환경 예시에 키 안내
check('.env.example 에 KAKAO_JS_API_KEY(NEXT_PUBLIC_ 아님)', /^KAKAO_JS_API_KEY=/m.test(read('.env.example')) && !/NEXT_PUBLIC_KAKAO/.test(read('.env.example')));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
