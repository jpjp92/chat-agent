import 'server-only';
import { supabaseAdmin } from './supabase';
import type { UsageBag } from './model-usage';

/** 답을 먼저 닫은 호출(중지 직후 등)이 결과를 적을 틈 */
const SETTLE_MS = 3_000;

/** 요청 하나의 사용량을 하루 합계에 더한다 — 답이 끝난 뒤 `after()` 에서. 실패해도 로그 한 줄만(docs/guide/db/model-usage.sql) */
export const saveUsage = async (bag: UsageBag): Promise<void> => {
    try {
        if (bag.inflight.size) {
            let timer: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([Promise.allSettled([...bag.inflight]), new Promise(resolve => { timer = setTimeout(resolve, SETTLE_MS); })]);
            clearTimeout(timer);
        }
        const rows = [...bag.rows.values()];
        if (!rows.length || !supabaseAdmin) return;
        const { error } = await supabaseAdmin.rpc('record_model_usage', { p_env: process.env.VERCEL_ENV ?? 'development', p_rows: rows });
        if (error) console.warn('[model-usage] save failed:', error.code ?? error.message);
    } catch (error) {
        console.warn('[model-usage] save failed:', (error as Error)?.name);
    }
};
