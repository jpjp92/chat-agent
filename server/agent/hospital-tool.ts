import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { buildCardToolOutput } from "./card-tool-output";
import { breakerFail, breakerOk, breakerOpen } from "../upstream-breaker";
import { startHedged, within } from "../hedged-request";
import { searchHospitalDb, searchHospitalNear } from "../hospital-db";
import { hospitalPhone } from "../hospital-phone";
import { findPlaceAnchor, inArea, kakaoKeywordSearch, kakaoLocalEnabled, toHospital } from "../kakao-local";

const HIRA = 'hira';

/** 우리 DB 사본에서 먼저 찾는다. 실패하면 null — 조용히 넘기지 않고 로그를 남긴 뒤 심평원 API 로 간다. */
async function hospitalsFromDb(query: Parameters<typeof searchHospitalDb>[1], anchor?: { lat: number; lon: number }): ReturnType<typeof searchHospitalDb> {
    try {
        const { supabaseAdmin } = await import('../supabase');
        if (!supabaseAdmin) return null;
        return anchor ? await searchHospitalNear(supabaseAdmin, anchor, query) : await searchHospitalDb(supabaseAdmin, query);
    } catch (e) {
        console.warn('[HospitalTool] db lookup failed:', (e as Error)?.message);
        return null;
    }
}

const FAIL_NOTICE = '병원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
const KAKAO_NOTICE = '심평원 자료로 찾지 못해 카카오 지도 검색 결과로 보여 드립니다(의사 수·개설일 없음).';

/**
 * 심평원이 응답하지 않을 때 카카오 로컬 검색으로 같은 카드를 만든다(PLAN_PLACE_FALLBACK_261213).
 * 못 찾거나 키가 없으면 null — 호출한 쪽이 지금처럼 실패 안내를 낸다.
 */
async function kakaoHospitalCard(query: string, area: string, sigungu: string | undefined, dong: string | undefined, term: string): Promise<string | null> {
    if (!kakaoLocalEnabled()) return null;
    try {
        const q = [area, dong, term || '병원'].filter(Boolean).join(' ');
        const docs = (await kakaoKeywordSearch(q, 'HP8'))
            .filter((d) => inArea(d, sigungu))
            .filter((d) => !dong || `${d.address_name ?? ''} ${d.road_address_name ?? ''}`.includes(dong.trim()));
        if (!docs.length) return null;
        const hospitals = docs.slice(0, 10).map(toHospital);
        console.warn('[HospitalTool] kakao fallback:', hospitals.length);
        return buildCardToolOutput('hospital', { query, count: hospitals.length, hospitals, source: 'kakao', notice: KAKAO_NOTICE });
    } catch (e) {
        console.warn('[HospitalTool] kakao fallback failed:', (e as Error)?.message);
        return null;
    }
}

// 건강보험심사평가원_병원정보서비스 getHospBasisList
// Note: B551182 백엔드는 https 모듈에서 타임아웃 발생 → native fetch 사용
//       (pharmacy B552657은 반대로 native fetch hang → https 모듈 사용)
const HOSP_KEY = process.env.PHARM_KEY || '';

/**
 * 심평원(B551182) 백엔드는 일부 요청에 끝내 응답하지 않는다(같은 조회가 1~3초에 오기도 한다, 12-29 19회 중 9회 무응답).
 * 기다려도 오지 않으므로 4초에 하나를 더 겹쳐 부르고, 12초에 카카오로 넘긴다 → DEV_261229 §4
 */
const HEDGE_AFTER_MS = 4000;
const KAKAO_AFTER_MS = 12000;
/** 카카오로도 카드를 못 만들 때 심평원을 기다리는 끝 — 느린 날은 정상 응답도 16.5초가 걸렸다(DEV_260831 §6.16) */
const HIRA_DEADLINE_MS = 25000;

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

// 시도명 → sidoCd (curl 로 확인한 값)
const SIDO_CODE: Record<string, string> = {
    '서울': '110000', '서울특별시': '110000',
    '부산': '210000', '부산광역시': '210000',
    '인천': '220000', '인천광역시': '220000',
    '대구': '230000', '대구광역시': '230000',
    '광주': '360000', '광주광역시': '360000', '전남광주': '360000', '전남광주통합특별시': '360000',   // 전남과 합쳐져 240000 은 0건이다
    '대전': '250000', '대전광역시': '250000',
    '울산': '260000', '울산광역시': '260000',
    '경기': '310000', '경기도': '310000',
    '강원': '320000', '강원도': '320000', '강원특별자치도': '320000',
    '충북': '330000', '충청북도': '330000',
    '충남': '340000', '충청남도': '340000',
    '전북': '350000', '전라북도': '350000', '전북특별자치도': '350000',
    '전남': '360000', '전라남도': '360000',
    '경북': '370000', '경상북도': '370000',
    '경남': '380000', '경상남도': '380000',
    '제주': '390000', '제주특별자치도': '390000',
    '세종': '410000', '세종특별자치시': '410000',
};

// sgguCd 매핑 — 심평원 전국 병원 파일(2026-09-30)의 코드. 행정구역이 바뀌면 옛 코드는 오류 없이 0건이 된다
// 비서울 대도시는 API가 '부산해운대구' 처럼 시 이름 포함해 반환
const SGGU_CODE: Record<string, string> = {
    // 서울
    '강남구': '110001', '강동구': '110002', '강서구': '110003', '관악구': '110004', '구로구': '110005', '도봉구': '110006',
    '동대문구': '110007', '동작구': '110008', '마포구': '110009', '서대문구': '110010', '성동구': '110011', '성북구': '110012',
    '영등포구': '110013', '용산구': '110014', '은평구': '110015', '종로구': '110016', '중구': '110017', '송파구': '110018',
    '중랑구': '110019', '양천구': '110020', '서초구': '110021', '노원구': '110022', '광진구': '110023', '강북구': '110024',
    '금천구': '110025',
    // 부산
    '부산남구': '210001', '부산동구': '210002', '부산진구': '210004', '부산북구': '210005', '부산서구': '210006', '부산중구': '210008',
    '부산동래구': '210003', '부산영도구': '210007', '부산사하구': '210010', '부산금정구': '210011', '부산강서구': '210012', '부산연제구': '210013',
    '부산수영구': '210014', '부산사상구': '210015', '부산기장군': '210100', '부산해운대구': '210009',
    // 인천
    '인천중구': '220010', '인천동구': '220010', /* 나뉜 옛 구 — 한 코드만 보낼 수 있어 큰 쪽 */ '인천서구': '220011', '인천부평구': '220003', '인천남동구': '220006', '인천연수구': '220007',
    '인천계양구': '220008', '인천영종구': '220009', '인천서해구': '220011', '인천검단구': '220012', '인천강화군': '220100', '인천옹진군': '220200',
    '인천미추홀구': '220001', '인천제물포구': '220010',
    // 대구
    '대구남구': '230001', '대구동구': '230002', '대구북구': '230003', '대구서구': '230004', '대구중구': '230006', '대구수성구': '230005',
    '대구달서구': '230007', '대구달성군': '230100', '대구군위군': '230200',
    // 대전
    '대전유성구': '250001', '대전대덕구': '250002', '대전서구': '250003', '대전동구': '250004', '대전중구': '250005',
    // 울산
    '울산남구': '260001', '울산동구': '260002', '울산중구': '260003', '울산북구': '260004', '울산울주군': '260100',
    // 경기
    '가평군': '310001', '양평군': '310009', '연천군': '310011', '광명시': '310100', '동두천시': '310200', '부천소사구': '310301',
    '부천오정구': '310302', '부천원미구': '310303', '성남수정구': '310401', '성남중원구': '310402', '성남분당구': '310403', '수원권선구': '310601',
    '수원장안구': '310602', '수원팔달구': '310603', '수원영통구': '310604', '안양만안구': '310701', '안양동안구': '310702', '의정부시': '310800',
    '과천시': '310900', '구리시': '311000', '안산단원구': '311101', '안산상록구': '311102', '평택시': '311200', '하남시': '311300',
    '군포시': '311400', '남양주시': '311500', '의왕시': '311600', '시흥시': '311700', '오산시': '311800', '고양덕양구': '311901',
    '고양일산서구': '311902', '고양일산동구': '311903', '용인기흥구': '312001', '용인수지구': '312002', '용인처인구': '312003', '이천시': '312100',
    '파주시': '312200', '김포시': '312300', '안성시': '312400', '화성시': '312500', '화성만세구': '312501', '화성효행구': '312502',
    '화성병점구': '312503', '화성동탄구': '312504', '경기광주시': '312600', '양주시': '312700', '포천시': '312800', '여주시': '312900',
    // 강원
    '강원고성군': '320001', '양구군': '320004', '양양군': '320005', '영월군': '320006', '인제군': '320008', '정선군': '320009',
    '철원군': '320010', '평창군': '320012', '홍천군': '320013', '화천군': '320014', '횡성군': '320015', '강릉시': '320100',
    '동해시': '320200', '속초시': '320300', '원주시': '320400', '춘천시': '320500', '태백시': '320600', '삼척시': '320700',
    // 충북
    '괴산군': '330001', '단양군': '330002', '보은군': '330003', '영동군': '330004', '옥천군': '330005', '음성군': '330006',
    '진천군': '330009', '증평군': '330011', '청주상당구': '330101', '청주흥덕구': '330102', '청주청원구': '330103', '청주서원구': '330104',
    '충주시': '330200', '제천시': '330300',
    // 충남
    '금산군': '340002', '부여군': '340007', '서천군': '340009', '예산군': '340012', '청양군': '340014', '홍성군': '340015',
    '태안군': '340016', '천안서북구': '340201', '천안동남구': '340202', '공주시': '340300', '보령시': '340400', '아산시': '340500',
    '서산시': '340600', '논산시': '340700', '계룡시': '340800', '당진시': '340900',
    // 전북
    '고창군': '350001', '무주군': '350004', '부안군': '350005', '순창군': '350006', '완주군': '350008', '임실군': '350010',
    '장수군': '350011', '진안군': '350013', '군산시': '350100', '남원시': '350200', '익산시': '350300', '전주완산구': '350401',
    '전주덕진구': '350402', '정읍시': '350500', '김제시': '350600',
    // 전남광주
    '강진군': '360001', '고흥군': '360002', '곡성군': '360003', '구례군': '360006', '담양군': '360008', '무안군': '360009',
    '보성군': '360010', '신안군': '360012', '영광군': '360014', '영암군': '360015', '완도군': '360016', '장성군': '360017',
    '장흥군': '360018', '진도군': '360019', '함평군': '360020', '해남군': '360021', '화순군': '360022', '나주시': '360200',
    '목포시': '360300', '순천시': '360400', '여수시': '360500', '광양시': '360700', '광주동구': '360801', '광주북구': '360802',
    '광주서구': '360803', '광주남구': '360805', '광주광산구': '360804',
    // 경북
    '고령군': '370002', '봉화군': '370007', '성주군': '370010', '영덕군': '370012', '영양군': '370013', '예천군': '370017',
    '울릉군': '370018', '울진군': '370019', '의성군': '370021', '청도군': '370022', '청송군': '370023', '칠곡군': '370024',
    '경주시': '370100', '구미시': '370200', '김천시': '370300', '안동시': '370400', '영주시': '370500', '영천시': '370600',
    '포항남구': '370701', '포항북구': '370702', '문경시': '370800', '상주시': '370900', '경산시': '371000',
    // 경남
    '거창군': '380002', '경남고성군': '380003', '남해군': '380005', '산청군': '380008', '의령군': '380011', '창녕군': '380014',
    '하동군': '380016', '함안군': '380017', '함양군': '380018', '합천군': '380019', '김해시': '380100', '사천시': '380300',
    '진주시': '380500', '창원마산회원구': '380701', '창원마산합포구': '380702', '창원진해구': '380703', '창원의창구': '380704', '창원성산구': '380705',
    '통영시': '380800', '밀양시': '380900', '거제시': '381000', '양산시': '381100',
    // 제주
    '서귀포시': '390100', '제주시': '390200',
};

// 기초자치단체(시) → 광역자치단체(도) 역매핑
// LLM이 sido_name을 도 대신 시 이름으로 넘기는 경우를 처리
const CITY_TO_SIDO: Record<string, string> = {
    // 경기도
    '전주시': '350000', '남원시': '350000', '군산시': '350000', '익산시': '350000', '정읍시': '350000',
    '청주시': '330000', '충주시': '330000', '제천시': '330000',
    '천안시': '340000', '공주시': '340000', '보령시': '340000', '아산시': '340000', '서산시': '340000', '논산시': '340000', '당진시': '340000',
    '수원시': '310000', '성남시': '310000', '의정부시': '310000', '안양시': '310000', '부천시': '310000',
    '광명시': '310000', '평택시': '310000', '시흥시': '310000', '군포시': '310000', '남양주시': '310000',
    '오산시': '310000', '고양시': '310000', '용인시': '310000', '이천시': '310000', '파주시': '310000',
    '김포시': '310000', '안성시': '310000', '화성시': '310000', '구리시': '310000', '포천시': '310000', '여주시': '310000',
    '안산시': '310000',
    // 강원
    '춘천시': '320000', '원주시': '320000', '강릉시': '320000', '동해시': '320000', '속초시': '320000',
    '태백시': '320000', '삼척시': '320000',
    // 경북
    '경주시': '370000', '구미시': '370000', '김천시': '370000', '안동시': '370000', '영주시': '370000',
    '영천시': '370000', '포항시': '370000', '문경시': '370000', '상주시': '370000', '경산시': '370000',
    // 경남
    '창원시': '380000', '진주시': '380000', '통영시': '380000', '거제시': '380000', '양산시': '380000', '김해시': '380000',
    // 전남
    '목포시': '360000', '여수시': '360000', '순천시': '360000', '나주시': '360000', '광양시': '360000',
};

// 병원 종별코드
/**
 * 진료과목 코드(`dgsbjtCd`) — **종별(`clCd`)과 다른 축이다.**
 *
 * 종별 필드에 진료과("소아과")를 밀어 넣으면 CL_CODE 에 없어 `clCd` 가 undefined 가 되거나 엉뚱한 종별로
 * 조회된다. 그래서 진료과는 별도 인자로 받는다.
 *
 * 코드표는 추측하지 않는다 — `MadmDtlInfoService2.8/getDgsbjtInfo2.8`(병원별 진료과목 상세)에서
 * 큰 병원 몇 곳의 `ykiho` 로 조회해 코드-이름 쌍을 그대로 받았다(43개). 이름 일치율로 역산하면
 * 흔한 과일수록 판별이 안 된다(내과를 부수 과목으로 다는 곳이 많다). 같은 계정 키라 새 환경변수가 필요 없다 → DEV_260831
 *
 * 종합병원이 상위에 오는 건 정상이다 — 실제로 그 과를 운영한다. 다만 사용자가 과 이름을
 * 대면 그 과의 **의원**을 기대하는 쪽이 많아, 이름이 일치하면 가산점을 준다(아래 정렬).
 */
const DGSBJT_CODE: Record<string, string> = {
    // 의과
    '내과': '01', '신경과': '02', '정신건강의학과': '03', '외과': '04', '정형외과': '05',
    '신경외과': '06', '심장혈관흉부외과': '07', '성형외과': '08', '마취통증의학과': '09',
    '산부인과': '10', '소아청소년과': '11', '안과': '12', '이비인후과': '13', '피부과': '14',
    '비뇨의학과': '15', '영상의학과': '16', '방사선종양학과': '17', '병리과': '18',
    '진단검사의학과': '19', '재활의학과': '21', '핵의학과': '22', '가정의학과': '23',
    '응급의학과': '24', '직업환경의학과': '25',
    // 치과
    '구강악안면외과': '50', '치과보철과': '51', '치과교정과': '52', '소아치과': '53',
    '치주과': '54', '치과보존과': '55', '구강내과': '56', '영상치의학과': '57',
    '구강병리과': '58', '예방치과': '59', '통합치의학과': '61',
    // 한방
    '한방내과': '80', '한방부인과': '81', '한방소아과': '82', '한방안·이비인후·피부과': '83',
    '한방신경정신과': '84', '침구과': '85', '한방재활의학과': '86', '사상체질과': '87',
    // 사람들이 실제로 쓰는 말 → 공식 명칭
    '소아과': '11', '소아정형외과': '11', '정신과': '03', '신경정신과': '03',
    '흉부외과': '07', '심장외과': '07', '비뇨기과': '15', '통증의학과': '09',
    '재활의학': '21', '가정의학': '23', '응급실': '24', '산과': '10', '부인과': '10',
    '교정치과': '52', '치아교정': '52', '치과교정': '52', '물리치료': '21', '한방소아청소년과': '82',
    // 주의: '한의원'·'한방병원'·'의원' 은 **종별**(CL_CODE)이지 진료과가 아니다. 여기 넣으면
    //    라벨 로직이 종별을 지우고(카드 제목이 "서초구 병원 검색" 이 된다) 엉뚱한 과로 조회한다.
};


/** 간판 표기가 여럿인 과 — 물은 말("물리치료"·"비뇨의학과") 대신 간판에 공통으로 있는 말로 앞세운다 */
const SIGN_STEM: Record<string, string> = { '03': '정신', '07': '흉부', '09': '통증', '10': '산부인과', '11': '소아', '15': '비뇨', '21': '재활의학', '52': '교정' };

/** 모델이 진료과 칸에 넣는 말 가운데 과가 아닌 것 → 종별이거나, 어느 과로도 좁힐 수 없어 비운다 */
const NOT_SUBJECT: Record<string, string> = { '임플란트': '치과', '사랑니': '치과', '스케일링': '치과', '건강검진': '', '종합검진': '', '검진': '' };

/**
 * 종별 코드(`clCd`) — 심평원 응답의 `clCdNm` 으로 하나씩 확인한 값이다(서울 sidoCd=110000):
 *   01 상급종합 · 11 종합병원 · 21 병원 · 28 요양병원 · 29 정신병원 · 31 의원 ·
 *   41 치과병원 · 51 치과의원 · 61 조산원 · 71 보건소 · 72 보건지소 · 92 한방병원 · 93 한의원
 * 표가 한 칸 밀리면 조용히 다른 종별(의원 → 치과병원)이 나간다 — 바꿀 때는 응답으로 대조할 것 → DEV_260831 §6.16
 */
const CL_CODE: Record<string, string> = {
    '상급종합병원': '01', '상급종합': '01', '대학병원': '01',
    '종합병원': '11', '병원': '21', '요양병원': '28', '정신병원': '29',
    '의원': '31', '치과병원': '41', '치과의원': '51', '치과': '51',
    '조산원': '61', '보건소': '71', '보건지소': '72',
    '한방병원': '92', '한의원': '93',
};

/**
 * sgguCd 찾기
 * 1) 직접 매핑 (예: '강남구' → 110001)
 * 2) sidoCd 앞 3자리 기준으로 key가 sigunguName으로 끝나는 항목 검색
 *    (예: sidoCd=210000, sigunguName='해운대구' → '부산해운대구' → 210009)
 */
function findSgguCd(sidoCd: string, sigunguName: string): string | undefined {
    // 시도까지 맞아야 한다 — "부산 중구" 가 서울 중구 코드로 나가면 0건이 된다. 경기는 앞 두 자리(31)만 같다
    const prefix = sidoCd.slice(0, 2);
    if (SGGU_CODE[sigunguName]?.startsWith(prefix)) return SGGU_CODE[sigunguName];
    // suffix matching: "해운대구" → '부산해운대구' 처럼 시 prefix 붙은 키 탐색
    for (const [key, code] of Object.entries(SGGU_CODE)) {
        if (code.startsWith(prefix) && key.endsWith(sigunguName)) return code;
    }
    // "전주시 덕진구" 형태로 들어온 경우: 마지막 토큰으로 재시도
    const lastToken = sigunguName.split(/\s+/).pop();
    if (lastToken && lastToken !== sigunguName) return findSgguCd(sidoCd, lastToken);
    return undefined;
}

/** 사람들이 부르는 지역 이름("강남"·"서초"·"수원") — 두 글자 이상만. "중구" → "중" 은 말뭉치가 아니라 글자라 뺀다 */
const AREA_NAMES = [...Object.keys(SGGU_CODE), ...Object.keys(CITY_TO_SIDO)];
const AREA_STEMS = new Set([
    ...Object.keys(SIDO_CODE),
    ...AREA_NAMES.flatMap((name) => {
        const stem = name.replace(/[시군구]$/, '');
        return [stem, stem.replace(/^(부산|인천|대구|광주|대전|울산|강원|경남)(?=..)/, '')];
    }),
].filter((stem) => stem.length >= 2));
const stripParticle = (word: string): string => word.replace(/(?:에서|에|은|는|이|가|도|의|쪽|으로|로)$/, '');

/**
 * 화면 카드의 검색 조건(`query`)에 없는 지역이나 진료과·종별을 댔나 — "강남 치과" 카드 뒤의 "강남 내과"·"서초 치과".
 * "구"·"동" 이 안 붙은 지역과 바뀐 진료과는 글자 모양만으로는 못 알아봐, 조회에 쓰는 표로 본다.
 */
export function namesOtherTarget(text: string, cardQuery: string): boolean {
    if (!cardQuery.trim()) return false;
    const shown = cardQuery.split(/\s+/);
    const shownSubjects = new Set(shown.map((w) => DGSBJT_CODE[w]).filter(Boolean));
    return text.replace(/[?？!.,]/g, ' ').split(/\s+/).filter(Boolean).some((raw) => [raw, stripParticle(raw)].some((word) => {
        if (AREA_STEMS.has(word) || (isStation(word) && word.length > 2 && !/(지|구|영|전)역$/.test(word))) return !cardQuery.includes(word);
        if (DGSBJT_CODE[word]) return !shownSubjects.has(DGSBJT_CODE[word]);
        // "병원"·"의원" 은 대상이 아니라 카드 자체를 부르는 말이다("그 병원")
        return !!CL_CODE[word] && word !== '병원' && word !== '의원' && !shown.some((w) => w.startsWith(word));
    }));
}

/**
 * 카드에 표시된 주소 문자열에서 심평원 지역 코드를 되찾는다. 후속 턴의 진료시간 조회
 * (hospital-hours)가 기본목록을 1건 재조회할 때 sidoCd가 필요한데, 그 턴에는 원래
 * 도구 인자가 남아 있지 않고 카드 주소만 있다.
 */
export function resolveAreaCodesFromAddress(address: string): { sidoCd: string; sgguCd?: string } | undefined {
    const tokens = address.trim().split(/\s+/);
    if (tokens.length === 0) return undefined;

    const sidoName = tokens[0];
    const sidoCd = SIDO_CODE[sidoName]
        ?? SIDO_CODE[sidoName.replace(/특별시|광역시|특별자치시|특별자치도|도$/, '').trim()]
        ?? CITY_TO_SIDO[sidoName];

    // 카드 주소가 늘 시도로 시작하지는 않는다 — 서울 병원은 API 가 `광진구 천호대로 536` 처럼 시도를 빼고 준다.
    // 시군구 코드에서 시도를 역산한다(앞 3자리가 시도 — 110023 → 110000, 350402 → 350000).
    if (!sidoCd) {
        const sgguToken = tokens.find(token => SGGU_CODE[token]);
        if (!sgguToken) return undefined;
        const code = SGGU_CODE[sgguToken];
        return { sidoCd: `${code.slice(0, 3)}000`, sgguCd: code };
    }

    // "전북특별자치도 전주시 덕진구" — 구가 있으면 구, 없으면 시/군이 시군구 단위다.
    const gu = tokens.slice(1).find(token => token.endsWith('구'));
    const siGun = tokens.slice(1).find(token => /(시|군)$/.test(token));
    const sigunguName = gu ?? siGun;
    return { sidoCd, sgguCd: sigunguName ? findSgguCd(sidoCd, sigunguName) : undefined };
}

const fmtDate = (d: string) =>
    d && d.length === 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : '';

/** 시도 이름 → 코드. "서울특별시"·"서울" 이 같은 곳인지도 이걸로 본다 */
export const sidoCode = (name: string): string | undefined =>
    SIDO_CODE[name] ?? SIDO_CODE[name.replace(/특별시|광역시|특별자치시|특별자치도|도$/, '').trim()];

/** 동 칸으로 온 "강남역" 도 기준 장소다 — 동 이름은 "역" 으로 끝나지 않는다 */
const isStation = (name: string | undefined): boolean => /^\S+역$/.test(name?.trim() ?? '');

/** 기준 장소와 동을 제 칸으로. 장소 칸에 온 행정구역은 좌표 하나로 줄이면 그 이름의 아무 가게가 기준이 되므로 지역 조건으로 쓴다 */
export function splitPlace(place?: string | null, dong?: string | null): { near?: string; dong?: string; sigungu?: string } {
    const p = place?.trim() || undefined, d = dong?.trim() || undefined;
    const rest = isStation(d) ? { near: d } : { dong: d };
    if (!p) return rest;
    if (/[가-힣][동읍면]$/.test(p)) return { ...rest, dong: rest.dong ?? p };
    // "해운대" → "해운대구", "분당" → "분당구"(표에는 "성남분당구")
    const sigungu = [p, ...['구', '시', '군'].map((unit) => p + unit)].find((name) => /[시군구]$/.test(name) && AREA_NAMES.some((known) => known.endsWith(name)));
    if (sigungu) return { ...rest, sigungu };
    // 시도 이름("부산")은 시도 칸에 이미 있다
    return AREA_STEMS.has(p) ? rest : { near: p, dong: rest.dong };
}

// GPT 용 도구 명세(local-tool-registry)와 함께 쓴다 — 따로 적던 시절 그쪽에만 진료과 칸이 빠져 "강남 내과" 가 의원 전체로 나갔다
export const HOSPITAL_TYPE_DESCRIPTION = "사용자가 말한 **기관 종류**: 대학병원, 상급종합병원, 종합병원, 의원, 치과, 치과병원, 한의원, 한방병원, 요양병원, 정신병원, 보건소, 조산원 중 하나를 말한 그대로 넣으세요. 이를 치료하는 곳은 치과, 침·한약은 한의원입니다. 그냥 \"병원\" 이라고 했거나 증상·진료과만 말했으면 비워 두세요.";
export const HOSPITAL_SUBJECT_DESCRIPTION = "찾는 **진료과** (예: 소아과, 내과, 정형외과, 안과, 이비인후과, 피부과, 산부인과, 비뇨의학과, 신경과, 성형외과, 재활의학과, 정신건강의학과). 과 이름을 말했거나 증상·환자로 과가 분명하면 여기에 넣고, 과가 정해지지 않으면 비워 두세요. 치과·한의원은 hospital_type 입니다.";

export const HOSPITAL_NEAR_DESCRIPTION = "사용자가 질문에 **직접 적은** 역·건물·학교·명소 이름. 그 장소에서 가까운 순으로 찾습니다. 적은 이름 그대로 넣으세요. 동네나 시·구·동 이름만 적었으면 \"역\"을 붙이지 말고 비워 두고, 그 지역은 sigungu_name·dong_name 에 넣으세요.";

export const hospitalTool = tool(
    async ({ sido_name: givenSido, sigungu_name: givenSigungu, dong_name: givenDong, near_place, hospital_name, hospital_type: givenType, subject }: {
        sido_name: string;
        sigungu_name?: string;
        dong_name?: string;
        near_place?: string;
        hospital_name?: string;
        hospital_type?: string;
        subject?: string;
    }) => {
        // "치과"·"한의원" 은 진료과 코드가 없고 종별이다 — 진료과 칸으로 오면 종별로 옮긴다. 두지 않으면 조건이 통째로 사라진다
        const asked = NOT_SUBJECT[subject?.replace(/\s/g, '') ?? ''] ?? subject?.trim() ?? '';
        const hospital_type = CL_CODE[asked] && !DGSBJT_CODE[asked] && !givenType?.trim().startsWith(asked) ? asked : givenType;
        // 모델이 가끔 끝에 엉뚱한 글자를 붙인다("부산광역시τ", 12-29) — 코드표에서 못 찾아 조회가 통째로 빠진다
        const sido_name = givenSido.replace(/[^가-힣\s]/g, '').trim() || givenSido;
        const { near, dong: dong_name, sigungu } = splitPlace(near_place, givenDong);
        const sigungu_name = givenSigungu?.trim() || sigungu;
        try {
            const sidoCd = sidoCode(sido_name)
                ?? CITY_TO_SIDO[sido_name]; // LLM이 시(市) 이름을 sido_name으로 넘긴 경우 fallback

            if (!sidoCd) return `${sido_name} 지역의 시도 코드를 찾을 수 없습니다.`;

            const clCd = hospital_type ? (CL_CODE[hospital_type] ?? undefined) : undefined;
            // 모델이 진료과를 hospital_type 으로 잘못 넣는 경우를 여기서 건진다. 종별 코드가
            //   안 나왔는데 진료과 코드가 나오면, 그건 진료과를 종별 자리에 넣은 것이다.
            // 모델이 진료과를 hospital_type 으로 잘못 넣는 경우를 여기서 건진다. 종별 코드가
            // 안 나왔는데 그 값이 진료과처럼 보이면, 그건 진료과를 종별 자리에 넣은 것이다.
            const rawSubject = asked.replace(/(?<=치과)\s+/, '') || (!clCd && hospital_type?.trim()) || '';
            const dgsbjtCd = rawSubject ? DGSBJT_CODE[rawSubject] : undefined;
            // 표에 없는 과라고 **버리지 않는다** — 버리면 진료과가 사라져 엉뚱한 병원이 나간다.
            // 코드가 없으면 이름으로 거른다. 놓치는 게 있지만(간판에 과가 없는 곳) 엉뚱한 병원을 근거처럼
            // 내미는 것보다 낫다.
            const subjectName = dgsbjtCd ? rawSubject : undefined;
            const nameFilter = !dgsbjtCd && rawSubject && !CL_CODE[rawSubject] ? rawSubject : undefined;
            // 라벨용 종별 — 모델이 종별 자리에 진료과를 넣었다면 그건 subjectName 이 이미 갖고 있다
            const typeLabel = hospital_type && DGSBJT_CODE[hospital_type.trim()] ? undefined : hospital_type;
            const subjectLabel = subjectName ?? nameFilter;
            const sgguCd = sigungu_name ? findSgguCd(sidoCd, sigungu_name.trim()) : undefined;
            const useSgguFilter = !!sgguCd;

            // sgguCd API 필터 가능: 소규모 응답 → 약국과 동일 패턴
            // sgguCd 없음: 전체 sido 조회 후 addr 텍스트 필터
            const numOfRows = useSgguFilter || hospital_name ? '200' : '100';


            const baseQs: Record<string, string> = { sidoCd, numOfRows, pageNo: '1' };
            if (sgguCd) baseQs.sgguCd = sgguCd;
            if (hospital_name) baseQs.yadmNm = hospital_name;
            if (clCd) baseQs.clCd = clCd;
            if (dgsbjtCd) baseQs.dgsbjtCd = dgsbjtCd;

            const label = [sido_name, sigungu_name, dong_name, hospital_name, subjectLabel, typeLabel].filter(Boolean).join(' ');
            const viaKakao = () => kakaoHospitalCard(label, sigungu_name?.trim() || sido_name, sigungu_name, dong_name,
                hospital_name || subjectLabel || typeLabel || '');
            // 간판으로 앞세울 말. "내과"·"안과" 를 "내"·"안" 으로 줄이면 "분당내일의원" 까지 걸려 그대로 둔다
            const hitStem = (dgsbjtCd && SIGN_STEM[dgsbjtCd]) || (subjectName ?? nameFilter)?.replace(/(?<=..)과$/, '');
            const university = hospital_type === '대학병원';
            const conditions = {
                // "치과" 라고만 하면 치과의원과 치과병원을 모두 뜻한다. 심평원 API 는 종별을 하나만 받아 의원만 찾는다
                // "종합병원" 도 그보다 큰 상급종합을 빼라는 말이 아니다
                clCds: hospital_type === '치과' ? ['51', '41'] : hospital_type === '종합병원' ? ['11', '01'] : clCd && !university ? [clCd] : [],
                university,
                sidoName: sido_name.trim(), sidoCd, city: CITY_TO_SIDO[sido_name] ? sido_name : undefined, sigungu: sigungu_name, dong: dong_name,
                name: hospital_name, subjectCd: dgsbjtCd, nameStem: nameFilter?.replace(/과$/, ''), preferStem: hitStem,
            };
            // 이름을 댄 병원은 그 병원을 찾는 것이지 주변을 찾는 게 아니다
            if (near && !hospital_name) {
                const nearLabel = [sido_name, sigungu_name, near, subjectLabel, typeLabel].filter(Boolean).join(' ');
                const anchor = await findPlaceAnchor(near, sido_name.trim(), (head) => SIDO_CODE[head] === sidoCd).catch(() => null);
                const around = anchor && await hospitalsFromDb(conditions, anchor);
                if (around) return buildCardToolOutput('hospital', { query: nearLabel, count: around.hospitals.length, hospitals: around.hospitals, as_of: around.asOf, near });
                // 심평원 API 는 장소로 못 찾는다 — 좌표나 DB 결과가 없으면 카카오에 장소 이름째 묻는다
                const card = await kakaoHospitalCard(nearLabel, near, undefined, undefined, subjectLabel || typeLabel || '');
                if (card) return card;
            }
            const saved = await hospitalsFromDb(conditions);
            if (saved) return buildCardToolOutput('hospital', { query: label, count: saved.hospitals.length, hospitals: saved.hospitals, as_of: saved.asOf,
                ...(near && !hospital_name ? { notice: `${near} 근처에서 찾지 못해 지역 전체에서 찾았습니다.` } : {}) });

            // 방금 실패한 심평원은 건너뛴다 — 장애 동안 사용자마다 12초씩 기다리지 않게
            if (breakerOpen(HIRA)) {
                const card = await viaKakao();
                if (card) return card;
            }

            const url = `https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList?serviceKey=${HOSP_KEY}&${new URLSearchParams(baseQs)}`;
            const hira = startHedged(async (signal) => (await fetch(url, { signal })).text(), (text) => text.includes('<totalCount>'), HEDGE_AFTER_MS);
            let xml: string;
            try {
                const waitMs = kakaoLocalEnabled() ? KAKAO_AFTER_MS : HIRA_DEADLINE_MS;
                let first = await within(hira.done, waitMs);
                if (first === null && waitMs < HIRA_DEADLINE_MS) {
                    const card = await viaKakao();
                    if (card) { breakerFail(HIRA); return card; }
                    first = await within(hira.done, HIRA_DEADLINE_MS - waitMs);
                }
                if (first === null) throw new Error('hospital API timeout');
                xml = first;
            } catch (e) {
                breakerFail(HIRA);
                const card = await viaKakao();
                if (card) return card;
                throw e;
            } finally {
                hira.cancel();
            }

            // `<totalCount>`가 없으면 정상 응답이 아니다 — 0건이 아니라 **조회 실패**다.
            // 심평원 백엔드가 느려지면 200 + 빈 본문(errMsg 없음)을 돌려준다. 일시적 장애를 "그런 병원이 없다"로
            // 보고하면 사용자가 잘못된 결론을 내린다.
            // 장애 시 `resultCode 99` + weblogic `ResourceLimitException`(심평원 DB 커넥션 풀 고갈)이 온다 —
            // 우리 키·쿼터 문제가 아니므로 원인 메시지를 그대로 남긴다 → DEV_260824
            const errMatch = xml.match(/<errMsg>(.*?)<\/errMsg>/) ?? xml.match(/<resultMsg>(.*?)<\/resultMsg>/);
            if (!xml.includes('<totalCount>')) {
                console.warn('[HospitalTool] API error or empty body:', errMatch?.[1]?.slice(0, 160) ?? `len=${xml.length}`);
                breakerFail(HIRA);
                const card = await viaKakao();
                if (card) return card;
                return buildCardToolOutput('hospital', { query: label, count: 0, hospitals: [], notice: FAIL_NOTICE });
            }
            breakerOk(HIRA);

            let { items: allItems } = parseXmlItems(xml);

            // sgguCd 매핑 실패 시 addr 텍스트 필터 fallback
            if (sigungu_name && !useSgguFilter) {
                allItems = allItems.filter(h => h.addr?.includes(sigungu_name.trim()));
            }
            // 광주와 전남이 한 시도 코드라 광주만 남긴다
            if (sidoCd === '360000' && !useSgguFilter && /^광주/.test(sido_name)) {
                allItems = allItems.filter(h => /광주광역시|통합특별시 (동|서|남|북|광산)구/.test(h.addr ?? ''));
            }
            // 동(洞) 필터: API에 읍면동 파라미터가 없으므로 addr 텍스트 필터
            if (dong_name) {
                allItems = allItems.filter(h => h.addr?.includes(dong_name.trim()));
            }
            // 코드 없는 진료과: 간판으로 거른다 ('재활의학과의원' → 이름에 '재활의학' 포함)
            if (nameFilter) {
                const stem = nameFilter.replace(/과$/, '');
                allItems = allItems.filter(h => h.yadmNm?.includes(stem));
            }

            const locationLabel = [sido_name, sigungu_name, dong_name, hospital_name, subjectLabel, typeLabel].filter(Boolean).join(' ').trim();

            if (allItems.length === 0) {
                // "못 찾았다" 로 끝내면 사용자가 다음에 뭘 할지 모른다. 진료과를 물었는데
                //   0건이면 그건 **그 지역에 그 과가 없다**는 뜻이므로 그렇게 말하고, 범위를
                //   넓히라고 안내한다(구 → 시/도). 조회 실패와는 다른 상황이라 문구도 다르다.
                const area = [sido_name, sigungu_name, dong_name].filter(Boolean).join(' ');
                const notice = subjectLabel
                    ? `${area}에는 ${subjectLabel} 진료 기관이 검색되지 않았습니다. 인접 지역이나 더 넓은 범위(예: ${sigungu_name ? sido_name : '전국'})로 다시 찾아보세요.`
                    : `${locationLabel || '해당 조건'}에 해당하는 병원 정보를 찾을 수 없습니다.`;
                return buildCardToolOutput('hospital', {
                    query: locationLabel, count: 0, hospitals: [], notice,
                });
            }

            const hospitals = allItems.map((h: any) => ({
                name: h.yadmNm || '',
                address: h.addr || '',
                // 서울은 주소가 시도 없이 "광진구 …" 로 온다
                phone: hospitalPhone(h.telno, /^\S+구\s/.test(h.addr || '') ? `${sido_name} ${h.addr}` : h.addr || ''),
                url: h.hospUrl || '',
                type: h.clCdNm || '',
                doctor_count: parseInt(h.drTotCnt) || 0,
                established: fmtDate(h.estbDd),
                lat: parseFloat(h.YPos) || 0,
                lon: parseFloat(h.XPos) || 0,
            }));

            // 진료과를 물었으면 그 과가 **간판인** 곳을 위로 올린다. dgsbjtCd 필터만으로는
            // 그 과를 운영하는 종합병원이 의사수 순으로 상위를 독식한다 — 틀린 결과는 아니지만
            // "소아과 알려줘" 에 대학병원 5곳이 나오는 건 사용자가 기대한 답이 아니다.
            const nameHit = hitStem ? (n: string) => n.includes(hitStem) : () => false;
            hospitals.sort((a, b) => {
                const ah = nameHit(a.name) ? 1 : 0, bh = nameHit(b.name) ? 1 : 0;
                if (ah !== bh) return bh - ah;
                return b.doctor_count !== a.doctor_count
                    ? b.doctor_count - a.doctor_count
                    : a.name.localeCompare(b.name, 'ko');
            });

            const top10 = hospitals.slice(0, 10);
            return buildCardToolOutput('hospital', { query: locationLabel, count: top10.length, hospitals: top10 });

        } catch (error: any) {
            console.error('[HospitalTool] Exception:', error);
            return buildCardToolOutput('hospital', {
                query: [sido_name, sigungu_name, dong_name, hospital_name, hospital_type].filter(Boolean).join(' '),
                count: 0, hospitals: [], notice: FAIL_NOTICE,
            });
        }
    },
    {
        name: "hospitalTool",
        description: `전국 병원·의원 위치, 의사수, 종별(상급종합/종합병원/병원/의원 등) 정보를 검색합니다. sido_name(시도)은 반드시 입력해야 합니다. 결과는 UI 카드 데이터입니다.`,
        schema: z.object({
            sido_name: z.string().describe("병원이 위치한 '시/도'의 공식 명칭 (예: 서울특별시, 경기도, 부산광역시). 시/도를 생략해도 올바른 공식 명칭을 유추해서 반드시 입력하세요."),
            sigungu_name: z.string().optional().describe("병원이 위치한 '시/군/구' 명칭. 구 이름만 입력하세요 (예: '강남구', '해운대구', '팔달구'). '수원시 팔달구' → '팔달구'처럼 최소 단위로 입력."),
            dong_name: z.string().optional().describe("병원이 위치한 읍/면/동 명칭 (예: '금암동', '역삼동'). 사용자가 동 단위를 명시한 경우에만 입력하세요."),
            near_place: z.string().optional().describe(HOSPITAL_NEAR_DESCRIPTION),
            hospital_name: z.string().optional().describe("찾고자 하는 특정 병원 이름 (예: 서울아산병원). 있을 때만 입력하세요."),
            hospital_type: z.string().optional().describe(HOSPITAL_TYPE_DESCRIPTION),
            subject: z.string().optional().describe(HOSPITAL_SUBJECT_DESCRIPTION),
        }),
    }
);
