/**
 * 약국 영업시간 — 도구(정렬)와 카드(배지)가 같은 판정을 쓴다.
 * 약국 API 는 새벽 1시 마감을 "2500" 으로 준다. 자정이 지나면 **어제** 시간표로 봐야 아직 열려 있다.
 */
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
type DayKey = typeof DAYS[number];

/** 한국 시각의 요일과 HHMM */
export function koreaClock(at: Date = new Date()): { today: DayKey; yesterday: DayKey; hhmm: number } {
    const d = new Date(at.toLocaleString('en', { timeZone: 'Asia/Seoul' }));
    return { today: DAYS[d.getDay()], yesterday: DAYS[(d.getDay() + 6) % 7], hhmm: d.getHours() * 100 + d.getMinutes() };
}

/** "0900"·"2500" → "09:00"·"01:00". 24시 마감은 "24:00" 그대로 */
export const formatHhmm = (t: string): string => {
    if (!/^\d{4}$/.test(t)) return t || '';
    const h = Number(t.slice(0, 2));
    return `${String(h > 24 || (h === 24 && t !== '2400') ? h - 24 : h).padStart(2, '0')}:${t.slice(2)}`;
};

/** "09:00~01:00"(예전 카드는 "09:00~25:00") → [900, 2500]. 휴무·빈 값이면 null */
const parseRange = (range: string | undefined): [number, number] | null => {
    const m = range?.match(/^(\d{1,2}):(\d{2})~(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const start = Number(m[1]) * 100 + Number(m[2]), end = Number(m[3]) * 100 + Number(m[4]);
    return [start, end <= start ? end + 2400 : end];
};

export function isOpenAt(todayRange: string | undefined, yesterdayRange: string | undefined, hhmm: number): boolean {
    const today = parseRange(todayRange), yesterday = parseRange(yesterdayRange);
    return (!!today && hhmm >= today[0] && hhmm <= today[1]) || (!!yesterday && hhmm + 2400 <= yesterday[1]);
}
