import { AsyncLocalStorage } from 'node:async_hooks';
import { isRateLimitError } from './rate-limit-error';
import { searchCountOf, usageOf } from './token-usage';

/**
 * 모델 사용량 — 요청 하나의 호출을 메모리에 모은다(저장은 답이 끝난 뒤 model-usage-store.ts). PLAN_MODEL_USAGE_261225
 *
 * key-tier.ts 처럼 AsyncLocalStorage 로 요청을 잇는다. 감싸지 않은 곳(하니스·수동 프로브)은 통이 없어 아무 일도 하지 않는다.
 * 🔴 기록이 답을 막거나 바꾸지 않는다 — 응답·오류는 그대로 돌려주고, 세다가 난 오류는 버린다.
 * `server-only` 표시는 두지 않는다 — openai/chat.ts 를 직접 부르는 하니스가 조건 없이 불러온다.
 */
export type UsagePurpose = 'answer' | 'router' | 'tool_path' | 'drug_search' | 'drug_image' | 'law' | 'pill_vision' | 'pill_search'
    | 'weather' | 'weather_extra' | 'trend_search' | 'title' | 'url_fetch' | 'tts';
type Family = 'gpt' | 'gemini' | 'none';
type CallMeta = { provider: 'gemini' | 'openai'; model: string; purpose: UsagePurpose; paid: boolean };

const COUNTS = ['calls', 'rate_limited', 'errors', 'unmetered', 'input_tokens', 'cached_tokens', 'cache_write_tokens', 'output_tokens', 'thought_tokens', 'search_calls', 'search_queries'] as const;
export type UsageRow = { provider: string; model: string; purpose: string; key_kind: 'paid' | 'free'; family: Family } & Record<typeof COUNTS[number], number>;
export type UsageBag = { family: Family; rows: Map<string, UsageRow>; inflight: Set<Promise<unknown>> };

const store = new AsyncLocalStorage<UsageBag>();
export const createUsageBag = (family: Family): UsageBag => ({ family, rows: new Map(), inflight: new Set() });
export const runWithUsage = <T>(bag: UsageBag, fn: () => T): T => store.run(bag, fn);

const add = (bag: UsageBag, meta: CallMeta, counts: Partial<Record<typeof COUNTS[number], number>>) => {
    const key_kind = meta.paid ? 'paid' : 'free';
    const key = [meta.provider, meta.model, meta.purpose, key_kind].join('|');
    let row = bag.rows.get(key);
    if (!row) {
        row = { provider: meta.provider, model: meta.model, purpose: meta.purpose, key_kind, family: bag.family, ...Object.fromEntries(COUNTS.map(c => [c, 0])) as Record<typeof COUNTS[number], number> };
        bag.rows.set(key, row);
    }
    for (const c of COUNTS) row[c] += counts[c] ?? 0;
};

const tokensOf = (response: unknown) => {
    const u = usageOf(response), searches = searchCountOf(response), thoughts = u?.output_token_details?.reasoning ?? 0;
    return {
        unmetered: u ? 0 : 1,
        input_tokens: u?.input_tokens, cached_tokens: u?.input_token_details?.cache_read, cache_write_tokens: u?.input_token_details?.cache_creation,
        output_tokens: u ? Math.max(0, u.output_tokens - thoughts) : 0, thought_tokens: thoughts,
        search_calls: searches ? 1 : 0, search_queries: searches,
    };
};
const addResponse = (bag: UsageBag, meta: CallMeta, response: unknown) => add(bag, meta, { calls: 1, ...tokensOf(response) });
/** 중지·시간 초과·연결 끊김은 이미 만든 만큼 청구됐을 수 있다 — 토큰을 모르는 호출로도 센다. 상태 코드가 온 거절은 청구되지 않는다.
 *  `partial` = 끊기기 전에 토큰을 실어 온 마지막 조각 — 있으면 그 값까지는 안다 */
const addError = (bag: UsageBag, meta: CallMeta, error: unknown, partial?: unknown) => {
    const limited = isRateLimitError(error);
    const refused = typeof (error as { status?: unknown } | null)?.status === 'number';
    add(bag, meta, { calls: 1, rate_limited: limited ? 1 : 0, errors: limited ? 0 : 1, ...(partial ? tokensOf(partial) : { unmetered: limited || refused ? 0 : 1 }) });
};
const quietly = (fn: () => void) => { try { fn(); } catch { /* 집계만 잃는다 */ } };

/** 모델 호출 한 번을 센다. 결과와 오류는 그대로 지나간다 */
export const trackUsage = async <T>(meta: CallMeta, call: () => Promise<T>): Promise<T> => {
    const bag = store.getStore();
    if (!bag) return call();
    const running = call();
    bag.inflight.add(running);
    try {
        const response = await running;
        quietly(() => addResponse(bag, meta, response));
        return response;
    } catch (error) {
        quietly(() => addError(bag, meta, error));
        throw error;
    } finally {
        bag.inflight.delete(running);
    }
};

/** 스트림 호출 — 토큰은 마지막 조각에 온다. 도중에 끊기면 받은 데까지의 값, 없으면 모르는 호출 */
export async function* trackUsageStream<T>(meta: CallMeta, open: () => Promise<AsyncIterable<T>>): AsyncGenerator<T> {
    const bag = store.getStore();
    let last: T | undefined, failed: { error: unknown } | null = null;
    // 음성을 멈추면 응답이 먼저 닫힌다 — 저장(saveUsage)이 이 스트림이 적을 때까지 기다리게 한다
    let settle = () => {};
    const running = new Promise<void>(resolve => { settle = resolve; });
    bag?.inflight.add(running);
    try {
        for await (const chunk of await open()) {
            if (bag && (chunk as { usageMetadata?: unknown } | null)?.usageMetadata) last = chunk;
            yield chunk;
        }
    } catch (error) {
        failed = { error };
        throw error;
    } finally {
        if (bag) quietly(() => (failed ? addError(bag, meta, failed.error, last) : addResponse(bag, meta, last)));
        bag?.inflight.delete(running);
        settle();
    }
}

/** 이미 받은 HTTP 응답을 센다 — 오류를 던지지 않고 값으로 돌려주는 호출부용 */
export const recordResponse = (meta: CallMeta, status: number, body: unknown): void => {
    const bag = store.getStore();
    if (bag) quietly(() => (status < 400 ? addResponse(bag, meta, body) : addError(bag, meta, { status })));
};
