import { isRateLimitError } from './rate-limit-error';

export type ChatErrorType =
    | 'rate_limit'
    | 'daily_exhausted'
    | 'openai_quota'
    | 'unavailable'
    | 'auth'
    | 'safety'
    | 'generic';

// OpenAI 결제·쿼터 실패는 크레딧이나 계정 한도가 바뀔 때까지 계속된다.
// 이 내부 코드는 분류·로그에만 쓰고 UI 로는 절대 돌려주지 않는다.
export const OPENAI_QUOTA_ERROR_CODES = new Set([
    'insufficient_quota',
    'credit_balance_exhausted',
    'organization_spend_limit_exceeded',
    'project_spend_limit_exceeded',
    'organization_usage_limit_exceeded',
]);

const isOpenAIQuotaError = (error: any): boolean =>
    OPENAI_QUOTA_ERROR_CODES.has(String(error?.code ?? '')) ||
    String(error?.type ?? '') === 'insufficient_quota';

export const classifyChatError = (
    error: any,
    options: { geminiDailyQuota?: boolean } = {},
): ChatErrorType => {
    const status = error?.status ?? error?.code;
    const message = String(error?.message ?? '');

    if (error?.safetyBlock) return 'safety';
    if (isOpenAIQuotaError(error)) return 'openai_quota';
    if (isRateLimitError({ status, message })) {
        return options.geminiDailyQuota ? 'daily_exhausted' : 'rate_limit';
    }
    if (message.includes('No API key available') || message.includes('All API keys')) {
        return options.geminiDailyQuota ? 'daily_exhausted' : 'rate_limit';
    }
    // 타임아웃은 "일시적" 이다 — 전엔 이름을 안 봐 generic("응답 생성 중 문제")으로 나갔다 → REF_ErrorCodes §4
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'unavailable';
    // OpenAI 연결 실패(재시도 뒤에도) — 일시적이다. 전엔 generic 이었다
    if (error?.code === 'network_error') return 'unavailable';
    if (
        status === 503 || status === 504 ||
        message.includes('503') || message.includes('UNAVAILABLE') || message.includes('DEADLINE_EXCEEDED')
    ) return 'unavailable';
    if (status === 401 || status === 403) return 'auth';
    return 'generic';
};

