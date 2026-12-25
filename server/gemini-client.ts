import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { isPaidKey } from './config';
import { trackUsage, trackUsageStream, type UsagePurpose } from './model-usage';

/**
 * Gemini 클라이언트 — 🔴 앱 코드는 `new GoogleGenAI` 대신 이것만 쓴다. 부르는 자리마다 기록을 달면 빠진 자리가 티 나지 않아,
 * 만드는 곳 하나에서 모든 호출의 사용량을 센다(PLAN_MODEL_USAGE_261225). 하니스 test-model-usage 가 직접 만드는 곳을 막는다.
 */
export const geminiClient = (apiKey: string, purpose: UsagePurpose): GoogleGenAI => {
    const client = new GoogleGenAI({ apiKey });
    const { models } = client, paid = isPaidKey(apiKey);
    const generate = models.generateContent, stream = models.generateContentStream;
    models.generateContent = params => trackUsage({ provider: 'gemini', model: params.model, purpose, paid }, () => generate.call(models, params));
    models.generateContentStream = async params => trackUsageStream({ provider: 'gemini', model: params.model, purpose, paid }, () => stream.call(models, params));
    return client;
};
