// 한 답에 웹 출처와 논문 번호가 같이 나온다 — 모양은 같은 칩, 색과 아이콘으로 가른다.
// 논문 칩은 카드의 번호와 같은 색·아이콘이라 본문에서 카드로 눈이 이어진다.
// 카드(지연 로드)가 마크다운 묶음을 끌어오지 않게 따로 둔다.
export const CHIP = 'inline-flex min-w-5 h-5 items-center justify-center rounded-md border px-1 text-[10px] font-bold leading-none tabular-nums';
export const WEB_TONE = 'border-primary-300/70 dark:border-primary-500/40 bg-primary-50 dark:bg-primary-500/10 text-primary-700 dark:text-primary-300 hover:bg-primary-100 dark:hover:bg-primary-500/20';
export const PAPER_TONE = 'gap-0.5 border-teal-400/60 dark:border-teal-400/35 bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-200';
export const PAPER_ICON = <i className="fa-solid fa-file-lines text-[8px]" aria-hidden="true" />;

/** 논문 카드 항목의 번호 — 본문 논문 칩과 같은 모양 */
export const PaperNumber = ({ n }: { n: number }) => <span className={`${CHIP} ${PAPER_TONE}`}>{PAPER_ICON}{n}</span>;
