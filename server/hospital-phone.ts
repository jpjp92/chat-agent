/** 시도 → 지역번호. 지역번호가 다른 시군구는 아래 EXCEPTIONS */
const AREA_CODE: [RegExp, string][] = [
    [/^서울/, '02'], [/^인천/, '032'], [/^경기/, '031'], [/^강원/, '033'], [/^세종/, '044'], [/^대전/, '042'],
    [/^(충남|충청남도)/, '041'], [/^(충북|충청북도)/, '043'], [/^부산/, '051'], [/^울산/, '052'], [/^대구/, '053'],
    [/^(경북|경상북도)/, '054'], [/^(경남|경상남도)/, '055'], [/^(전남|전라남도)/, '061'], [/^광주/, '062'], [/^(전북|전라북도)/, '063'], [/^제주/, '064'],
];
/** 12-29 적재분의 번호 분포로 확인한 시군구 */
const EXCEPTIONS: [RegExp, string][] = [
    [/^경기\S* (광명시|과천시)/, '02'], [/^경기\S* 부천시/, '032'], [/^(충남|충청남도) 계룡시/, '042'],
    [/^(경북|경상북도) 경산시/, '053'], [/^대구\S* 군위군/, '054'], [/^전남광주\S* (동구|서구|남구|북구|광산구)/, '062'],
];
const LOCAL = '02|03[1-3]|04[1-4]|05[1-5]|06[1-4]';

const areaCode = (address: string, exchange: string): string | undefined => {
    // 고양 덕양구는 서울 전화국 번호(3으로 시작)를 함께 쓴다
    if (/덕양구/.test(address) && exchange.startsWith('3')) return '02';
    return [...EXCEPTIONS, ...AREA_CODE].find(([area]) => area.test(address))?.[1];
};

/**
 * 심평원 전화번호를 그대로 걸 수 있는 꼴로. 지역번호가 빠진 것("462-7832")은 주소로 붙이고, 전국 대표번호에
 * 잘못 붙은 지역번호("02-1644-2899")는 떼고, 번호가 아닌 값("-"·"000-0000")은 비운다 — 카드가 전화 버튼을 숨긴다.
 */
export function hospitalPhone(raw: string | null | undefined, address: string): string {
    const text = (raw ?? '').replace(/\s/g, '');
    const nationwide = text.match(new RegExp(`^(?:(?:${LOCAL})-)?(1[5-8]\\d{2})-?(\\d{4})$`));
    if (nationwide) return `${nationwide[1]}-${nationwide[2]}`;
    // "051-313-1354-5"·"031-248-1226~7" 처럼 이어 적은 번호는 첫 번호만
    const full = text.match(new RegExp(`^(${LOCAL}|0[157]0|080|0[35]0\\d)-*(\\d{3,4})-?(\\d{4})(?!\\d)`));
    if (full) return `${full[1]}-${full[2]}-${full[3]}`;
    const local = text.match(/^([2-9]\d{2,3})-?(\d{4})$/);
    if (!local) return '';
    const code = areaCode(address.trim(), local[1]);
    return code ? `${code}-${local[1]}-${local[2]}` : text;
}
