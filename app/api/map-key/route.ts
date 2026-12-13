import { requireProfile } from '../../../lib/supabase/route';

/**
 * 카드 인라인 지도용 카카오 JavaScript 키 — components/PlaceMap.tsx 가 지도를 띄울 때만 부른다(PLAN_INLINE_MAP_261213).
 * 빌드 묶음에 키를 넣지 않으려고 실행 시점에 내려준다 — 키를 바꿔도 다시 빌드할 필요가 없다.
 * SDK 주소(appkey=)로 브라우저엔 결국 보이는 값이라 막는 건 콘솔의 JavaScript SDK 도메인 제한이고,
 * 로그인(게스트 포함) 확인은 아무나 이 주소로 키를 긁어 가지 못하게 하는 정도다.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const auth = await requireProfile(req, 'map-key');
    if (auth.res) return auth.res;
    return Response.json(
        { key: process.env.KAKAO_JS_API_KEY || '' },
        { headers: { 'Cache-Control': 'private, max-age=300' } },
    );
}
