/** 인용 번호 묶음 `[2]`·`[1, 3]`·`[2–4]`·`[1, 3-5]` — 서버(웹 링크)·화면(논문 칩)·답 복사가 같은 규칙으로 읽는다. */
// 번호는 세 자리까지 — 아주 큰 수(2^53 이상)는 1씩 더해도 그대로라 범위를 펼치다 끝나지 않는다
export const MARKER_GROUP = String.raw`\[(\d{1,3}(?:\s*[-–—~]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[-–—~]\s*\d{1,3})?)*)\]`;

// 논문 답에는 `95% CI [2–4]` 같은 통계 구간도 온다 — 바로 앞이 이런 말이면 범위는 인용이 아니다
const INTERVAL_BEFORE = /(?:\b(?:CI|IQR)|신뢰\s?구간|사분위\s?범위)[\s:=,]*$/i;
const MAX_SPAN = 20;

/** 묶음 안의 번호를 펼친다. 인용으로 볼 수 없으면(거꾸로 된·너무 넓은 범위, 통계 구간) null. */
export const markerNumbers = (group: string, before = ''): number[] | null => {
    const nums: number[] = [];
    for (const item of group.split(',')) {
        const [from, to] = item.split(/[-–—~]/).map(Number);
        if (to === undefined) { nums.push(from); continue; }
        if (!(to <= 999) || to <= from || to - from >= MAX_SPAN || INTERVAL_BEFORE.test(before)) return null;
        for (let n = from; n <= to; n++) nums.push(n);
    }
    return [...new Set(nums)];
};
