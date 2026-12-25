-- chat_messages.attachment_paths — 이 메시지에 올린 파일 전부(`버킷/사용자/파일`). 여러 번 실행해도 안전.
-- 대화를 지울 때 파일도 지우려고 적는다. attachment_url 은 첫 번째 첨부 하나만 담는다(화면 미리보기용, 그대로 둔다).
-- null = 올린 파일 없음, 또는 이 칸이 생기기 전 메시지(그때는 attachment_url 로 지운다).
--
-- 코드 배포와 순서가 없다 — 열이 없으면 이 칸만 빼고 저장한다. 다만 그동안 보낸 둘째 첨부부터는 기록이 남지 않는다.
-- default 가 없어 열 추가는 테이블을 다시 쓰지 않는다(즉시 끝남). RLS 는 기존 "own messages" 가 그대로 적용된다.

alter table public.chat_messages add column if not exists attachment_paths text[];

-- 지우기 전 "다른 대화가 같은 파일을 쓰는가"를 찾는다. 파일이 있는 행만 담아 작다
create index if not exists chat_messages_attachment_paths_idx on public.chat_messages using gin (attachment_paths)
  where attachment_paths is not null;

-- PostgREST 가 새 열을 바로 알게
notify pgrst, 'reload schema';

-- 확인: 1행이 나와야 한다
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'chat_messages' and column_name = 'attachment_paths';
