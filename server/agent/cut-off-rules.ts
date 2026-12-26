/**
 * 직전 답이 중간에 멈췄음(■ 또는 끊김)을 이번 턴 모델에 알린다 — 순수.
 *
 * 히스토리에는 글만 가므로 모델은 문장 중간에서 끝난 답을 까닭 없이 받는다. "이어서"는 라우터가 재구성 요청으로
 * 볼 수도 있어, 그 턴의 재구성 규칙("없던 항목을 추가하지 마세요")과 부딪쳐 이어 쓰기를 거절했다 → DEV_261226 §30
 */
export const buildCutOffRules = (): string =>
    `[PREVIOUS ANSWER WAS INTERRUPTED — this turn]\n- Your previous answer above stopped while you were still writing it, so its last sentence or item may be unfinished and later parts are missing.\n- If the user asks you to continue it, write the rest now: begin with the words that complete the unfinished sentence or item, then go on to the remaining parts in the same language, format and numbering. The earlier text is still on screen, so start exactly where it stops.\n- A continuation is new writing by you, not a reformat: the reformat rules (including [재구성 요청 처리 규칙]) do not apply to it.\n- Without web results in this turn, continue with well-established content and keep it general where a recent name, figure or date would need checking.\n- For any other request, answer that request normally.`;
