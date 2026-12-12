/**
 * 깨진 json:smiles 블록 걷어내기 — 보내기·저장 직전에.
 *
 * gpt-6-luna 는 펩타이드형 큰 약물(반코마이신·답토마이신)의 SMILES 를 쓰다가 같은 조각을 끝없이 되풀이한다
 * (지금 프롬프트에서도 4/14 — PLAN_SMILES_LOOP_GUARD_261212). 블록이 닫히지 않은 채 1만 자를 넘고,
 * 화면은 미완성 블록을 버리지만 **DB 에는 그대로 저장돼 다음 턴마다 대화 기록으로 모델 입력에 다시 들어간다**.
 * OpenAI·Gemini SDK 경로는 비스트리밍이라 생성 중에 끊지는 못한다 — 완성본에서 걷어낸다.
 *
 * 정상 SMILES 는 실측 최대 607자(반코마이신), 루프는 최소 9,817자 — 상한 1,500자로 가른다.
 */
export const SMILES_MAX_CHARS = 1500;

const OPEN = /```json\s*:\s*smiles\b/gi;

export function dropBrokenSmilesBlocks(text: string): { text: string; dropped: number } {
    if (!text || !/```json\s*:\s*smiles/i.test(text)) return { text, dropped: 0 };
    let out = '';
    let dropped = 0;
    let pos = 0;
    OPEN.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = OPEN.exec(text))) {
        const start = m.index;
        const close = text.indexOf('```', start + m[0].length);
        out += text.slice(pos, start);
        if (close < 0) { dropped++; pos = text.length; break; } // 닫히지 않음 — 끝까지 버린다
        const end = close + 3;
        const body = text.slice(start + m[0].length, close);
        const smiles = body.match(/"smiles"\s*:\s*"([^"]*)/)?.[1] ?? '';
        if (smiles.length > SMILES_MAX_CHARS || body.length > SMILES_MAX_CHARS * 2) dropped++;
        else out += text.slice(start, end);
        pos = end;
        OPEN.lastIndex = end;
    }
    out += text.slice(pos);
    return dropped ? { text: out.replace(/\n{3,}$/, '\n\n').trimEnd(), dropped } : { text, dropped: 0 };
}
