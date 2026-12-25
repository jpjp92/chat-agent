import 'server-only';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isAuthError, unauthorized } from '../lib/supabase/route';

type AuxKind = 'fetch_url' | 'drug_image' | 'showtimes';

/**
 * 보조 라우트의 하루 한도 — 유료·외부 호출 **직전**(캐시 미스 뒤)에 부른다. 회원 등급별(member-quota.sql §7, 값은 DB plan_limits).
 * 막히면 돌려줄 응답을, 통과면 null 을 준다.
 * RPC 가 실패하면 **막는다**(fail-closed, 503) — 채팅 한도와 같은 판단(server/chat-quota.ts): 확인 못 한 호출을 유료 외부 호출로 흘리지 않는다.
 */
export async function consumeAuxQuota(
    auth: { db: SupabaseClient },
    kind: AuxKind,
    tag: string,
): Promise<Response | null> {
    const { data, error } = await auth.db.rpc('consume_aux_quota', { p_kind: kind });
    if (error) {
        if (isAuthError(error)) return unauthorized();
        console.error(`[${tag}] aux quota rpc failed — blocking:`, error.message);
        return NextResponse.json({ error: 'Quota check unavailable', list: [] }, { status: 503 });
    }
    if (data?.allowed) return null;
    if (data?.reason === 'unauthenticated') return unauthorized();
    if (data?.reason === 'quota') {
        // list: [] — 상영표 화면은 오류 응답에도 list 를 배열로 읽는다
        return NextResponse.json({ error: 'Daily limit reached', reason: 'quota', used: data.used, limit: data.limit, list: [] }, { status: 429 });
    }
    return NextResponse.json({ error: 'Invalid request', reason: data?.reason ?? 'denied' }, { status: 400 });
}

/**
 * 제목 한도를 다 썼는가 — 위와 달리 **한도 초과일 때만** 막는다. 답은 이미 왔고 한 번 값이 아주 작아,
 * 한도를 확인하지 못했다고(RPC 실패 · SQL 전 배포의 'invalid') 제목까지 버리지 않는다.
 */
export const titleQuotaReached = async (auth: { db: SupabaseClient }): Promise<boolean> => {
    const { data, error } = await auth.db.rpc('consume_aux_quota', { p_kind: 'title' });
    if (error) console.warn('[Title API] quota check failed:', error.code ?? error.message);
    return !error && data?.reason === 'quota';
};
