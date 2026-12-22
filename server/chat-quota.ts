import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from './supabase';
import { isOpenAIChatModel } from './openai/models';
import type { ChatFamily } from '../lib/limits';
export { QUOTA_REACHED_ERROR } from '../lib/limits';

/**
 * 회원 하루 채팅 한도 — 등급(profiles.plan) × 모델 계열(gpt·gemini). docs/guide/db/member-quota.sql · PLAN_MEMBERS_ONLY_261222.
 * 한도 값은 DB(plan_limits)에만 있다 — 공개 저장소에 숫자를 두지 않는다.
 */
/** **사용자가 고른** 모델의 계열 — 서버가 미디어·URL 때문에 다른 모델로 돌려도 고른 계열로 센다(숫자가 어긋나지 않게). */
export const chatFamilyOf = (model: string): ChatFamily => (isOpenAIChatModel(model) ? 'gpt' : 'gemini');

type QuotaDecision =
    | { allowed: true; counted: boolean }
    | { allowed: false; reason: 'quota' | 'guest' | 'unauthenticated' | 'unavailable'; used?: number; limit?: number };

/**
 * 한 턴 차감. 한도를 확인할 수 없으면(RPC 실패·값 없음) **막는다**(fail-closed) — 설정 누락·SQL 보다 먼저 배포가
 * 유료 모델 무제한으로 이어지지 않게. 채팅 라우트는 이보다 먼저 DB 에서 프로필을 읽으므로 DB 장애로 늘어나는 차단은 거의 없다.
 * `plan` 은 그 프로필 행의 값 — admin 은 RPC 가 실패해도 통과(장애 중에도 운영자가 확인할 수 있게).
 */
export async function consumeChatQuota(db: SupabaseClient, family: ChatFamily, traceId: string, plan?: string | null): Promise<QuotaDecision> {
    const { data, error } = await db.rpc('consume_chat_quota', { p_family: family });
    if (error) {
        if (plan === 'admin') return { allowed: true, counted: false };
        console.error('[ChatQuota] rpc failed — blocking', { traceId, family, code: error.code });
        return { allowed: false, reason: 'unavailable' };
    }
    if (data?.allowed) return { allowed: true, counted: data.reason === 'ok' };
    if (data?.reason === 'quota') return { allowed: false, reason: 'quota', used: data.used, limit: data.limit };
    if (data?.reason === 'guest') return { allowed: false, reason: 'guest' };
    if (data?.reason === 'unauthenticated') return { allowed: false, reason: 'unauthenticated' };
    // unconfigured(plan_limits 값 없음)·invalid — 설정 문제라 크게 남긴다
    console.error('[ChatQuota] not configured — blocking', { traceId, family, reason: data?.reason ?? 'none' });
    return { allowed: false, reason: 'unavailable' };
}

/** 서버 오류로 답을 못 받은 턴 되돌리기 — RPC 는 service_role 만 부를 수 있다(사용자가 직접 한도를 되돌리지 못하게). */
export async function refundChatQuota(userId: string, family: ChatFamily, traceId: string): Promise<void> {
    if (!supabaseAdmin) return;
    const { error } = await supabaseAdmin.rpc('refund_chat_quota', { p_user: userId, p_family: family });
    if (error) console.error('[ChatQuota] refund failed', { traceId, family, code: error.code });
}
