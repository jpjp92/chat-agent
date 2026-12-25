import { NextRequest, NextResponse, after } from 'next/server';
import { geminiClient } from '../../../server/gemini-client';
import { getMemberApiKey } from '../../../server/config';
import { SUMMARY_MODELS, roleGenConfig } from '../../../server/models';
import { buildTitlePrompt, titleFrom, titleFromQuestion, FALLBACK_TITLE } from '../../../server/chat-title';
import { titleQuotaReached } from '../../../server/aux-quota';
import { saveUsage } from '../../../server/model-usage-store';
import { createUsageBag, runWithUsage } from '../../../server/model-usage';
import { requireProfile } from '../../../lib/supabase/route';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** 한 모델을 기다리는 상한 — 첫 답 뒤 화면이 제목을 기다린다 */
const TITLE_TIMEOUT_MS = 10_000;

export async function POST(req: NextRequest) {
    // 인증 — 무인증이면 누구나 우리 키로 LLM 을 부를 수 있다. 위조 토큰·anon 키 거부는 requireProfile 참고.
    const auth = await requireProfile(req, 'Title API');
    if (auth.res) return auth.res;

    const { history, language } = await req.json();
    const prompt = buildTitlePrompt(history, language);
    if (!prompt) return NextResponse.json({ error: 'History is required' }, { status: 400 });

    const apiKey = getMemberApiKey();
    if (!apiKey) return NextResponse.json({ title: FALLBACK_TITLE });
    if (await titleQuotaReached(auth)) return NextResponse.json({ title: titleFromQuestion(history) });
    const ai = geminiClient(apiKey, 'title');
    const usage = createUsageBag('none');
    after(() => saveUsage(usage));
    const title = await runWithUsage(usage, () => titleFrom(SUMMARY_MODELS, async (model) => (await ai.models.generateContent({
        model,
        contents: [{ parts: [{ text: prompt }] }],
        config: { maxOutputTokens: 400, abortSignal: AbortSignal.timeout(TITLE_TIMEOUT_MS), ...roleGenConfig(model, { sampling: { temperature: 0.3 } }) },
    })).text));
    return NextResponse.json({ title });
}
