import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
// CommonMark 우측 플랭킹 규칙 보정 — 닫는 `**`가 구두점 뒤(`%`, `)`)에 오고 한글 조사 앞에 오면
// 닫는 구분자로 인정되지 않아 `**1.40%**를` 이 원문 그대로 노출된다(`**3.10%**,` 는 정상).
// 한국어에서 "수치+단위+조사"는 흔한 형태라 실제 답변에서 자주 터진다(DEV_260801 §3-4).
import remarkCjkFriendly from 'remark-cjk-friendly';
import type { PluggableList } from 'unified';
import { remarkCiteGroups } from './citeGroups';

// 채팅 답 마크다운의 remark 플러그인 — 렌더러(ChatMessage)와 하니스(test-chat-markdown)가 같은 목록을 쓴다.
// singleTilde: false — 기본값이면 "3~5도, 40~60%" 처럼 범위 둘 사이가 취소선이 된다.
// `~` 를 엔티티로 바꿔 피하면 코드 표기 안에서는 풀리지 않아 원문이 깨지므로 파서 옵션으로 막는다(DEV_261217 §5).
export const CHAT_REMARK_PLUGINS: PluggableList = [
    [remarkGfm, { singleTilde: false }],
    [remarkMath, { singleDollarTextMath: false }],
    remarkCjkFriendly,
    remarkCiteGroups,
];
