-- chat_messages.end_state — 끝까지 오지 않은 답 표시. 여러 번 실행해도 안전.
-- null = 끝까지 온 답(기존 행 포함) · length = 길이 한도 · filter = 안전 정책 · stream = 연결 끊김 · stopped = 사용자가 중지(또는 화면이 닫힘)
--
-- 코드 배포와 순서가 없다 — 열이 없으면 표시만 빼고 저장하고, 조회는 전체 열이라 그대로 열린다.
-- default 가 없어 열 추가는 테이블을 다시 쓰지 않는다(즉시 끝남). RLS 는 기존 "own messages" 가 행 단위로 그대로 적용된다.

alter table public.chat_messages add column if not exists end_state text;

-- PostgREST 가 새 열을 바로 알게
notify pgrst, 'reload schema';

-- 확인: 1행이 나와야 한다
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'chat_messages' and column_name = 'end_state';
