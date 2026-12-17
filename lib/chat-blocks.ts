import { hasDrawableSmiles } from './pubchem';
import { normalizeCrystal } from './crystal/params';

/**
 * 답 안 ```` ```json:<이름> ```` 카드 블록의 유일한 목록 — 블록 추출·스트리밍 미완성 판정(lib/message-parts)과
 * 말풍선 고정 폭(ChatMessage)이 모두 여기서 정규식을 만든다 — 복사본이 어긋나면 한 곳에서만 블록이 빠진다.
 *
 * - part: 렌더러 쪽 파트 종류(treemap 은 차트 렌더러가 그린다, smiles 는 chemical)
 * - normalize: 형식 판정 — null 이면 카드를 만들지 않는다. 없으면 파싱한 JSON 그대로
 * - fixedWidth: 말풍선을 고정 폭으로 연다 — 렌더러는 w-full 이라 본문이 짧으면 카드도 좁아진다.
 *   영화·날씨는 ChatMessage 에 각자 폭 규칙이 있어 false
 *
 * 순서는 정규식 대안 순서다 — `bio` 가 `biosim` 보다 앞이어도 뒤따르는 `\s*\n`·`\b` 가 되짚어 맞춘다.
 */
export const BLOCK_TYPES = {
    chart: { part: 'chart', fixedWidth: true },
    treemap: { part: 'chart', fixedWidth: true },
    // 빈 SMILES 는 그릴 게 없다 — 배지만 남은 빈 카드를 만들지 않는다(lib/pubchem.ts)
    smiles: { part: 'chemical', fixedWidth: true, normalize: (d: unknown) => (hasDrawableSmiles(d) ? d : null) },
    bio: { part: 'bio', fixedWidth: true },
    constellation: { part: 'constellation', fixedWidth: true },
    diagram: { part: 'diagram', fixedWidth: true },
    biosim: { part: 'biosim', fixedWidth: true },
    mathplot: { part: 'mathplot', fixedWidth: true },
    // 모르는 type·원소면 그리지 않는다 — 좌표는 코드가 계산하므로 형식이 맞아야만 카드가 된다
    crystal: { part: 'crystal', fixedWidth: true, normalize: normalizeCrystal },
    drug: { part: 'drug', fixedWidth: true },
    pharmacy: { part: 'pharmacy', fixedWidth: true },
    hospital: { part: 'hospital', fixedWidth: true },
    vet: { part: 'vet', fixedWidth: true },
    law: { part: 'law', fixedWidth: true },
    movie: { part: 'movie', fixedWidth: false },
    paper: { part: 'paper', fixedWidth: true },
    weather: { part: 'weather', fixedWidth: false },
} as const satisfies Record<string, { part: string; fixedWidth: boolean; normalize?: (d: unknown) => unknown }>;

export type BlockName = keyof typeof BLOCK_TYPES;
export type CardPartType = (typeof BLOCK_TYPES)[BlockName]['part'];

const NAMES = Object.keys(BLOCK_TYPES) as BlockName[];
const alt = (names: readonly string[]) => names.join('|');

/** 완성된 블록 — 전역 정규식은 lastIndex 상태를 가지므로 호출마다 새로 만든다 */
export const blockFenceRegex = () => new RegExp('```json\\s*:\\s*(' + alt(NAMES) + ')\\s*\\n([\\s\\S]*?)\\n```', 'gi');

/** 스트리밍 중 아직 닫히지 않은 블록의 여는 펜스 */
export const INCOMPLETE_BLOCK_RE = new RegExp('```json\\s*:\\s*(' + alt(NAMES) + ')', 'i');

/** 말풍선 고정 폭이 필요한 블록이 답에 있는가 */
export const FIXED_CARD_RE = new RegExp('```json\\s*:\\s*(' + alt(NAMES.filter(n => BLOCK_TYPES[n].fixedWidth)) + ')\\b', 'i');
