/**
 * GPT 답 스트리밍 실호출 — 첫 조각까지 시간·완성본과 조각 합이 같은지.
 *   npx tsx --env-file=.env.local --tsconfig tests/tsconfig.probe.json tests/manual/probe-openai-stream.mts
 *
 * 호출 수 = 사례 4(검색 2 포함) × 1 — 회원 키(OPENAI_API_KEY_TIER1), 약 $0.03.
 * 본문은 찍지 않는다(앞 60자만). (docs/plans/models/PLAN_STREAMING_ANSWER_261221.md)
 */
import { HumanMessage } from '@langchain/core/messages';
import { generateOpenAIChat } from '../../server/openai/chat.js';

const CASES = [
    { model: 'gpt-6-luna', search: false, q: '광합성이 무엇인지 세 문단으로 설명해줘' },
    { model: 'gpt-5.6-luna', search: false, q: '뉴턴의 운동 법칙 세 가지를 예시와 함께 설명해줘' },
    { model: 'gpt-6-luna', search: true, q: '이번 주 국내 주요 IT 뉴스 세 가지 알려줘' },
    { model: 'gpt-5.6-luna', search: true, q: '최근 발표된 반도체 수출 통계 요약해줘' },
];

for (const c of CASES) {
    const t0 = Date.now();
    let first = 0, pieces = 0, streamed = '';
    try {
        const r = await generateOpenAIChat({
            model: c.model, instructions: '한국어로 답한다.', messages: [new HumanMessage(c.q)],
            useWebSearch: c.search, maxOutputTokens: 2048,
            onTextDelta: d => { if (!first) first = Date.now() - t0; pieces++; streamed += d; },
        });
        const total = Date.now() - t0;
        const same = streamed.trim() === r.text.trim();
        console.log(`${c.model.padEnd(13)} search=${String(c.search).padEnd(5)} 첫 조각 ${(first / 1000).toFixed(1)}s · 전체 ${(total / 1000).toFixed(1)}s · 조각 ${pieces} · ${r.text.length}자 · 출처 ${r.sources.length} · 조각 합=완성본 ${same ? '같음' : '다름(끝에 바꿔 끼움)'} · "${r.text.slice(0, 60).replace(/\n/g, ' ')}"`);
    } catch (e: any) {
        console.log(`${c.model} search=${c.search} 오류 ${e?.status ?? ''} ${e?.code ?? ''} ${String(e?.message).slice(0, 120)}`);
    }
}
