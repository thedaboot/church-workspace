-- 0131_reaction_sad.sql — 댓글 반응에 슬퍼요(sad)를 더한다 (사용자 요청 2027-01-02)
-- 0130과 같은 모양 — 종류 제약만 넓힌다. 기존 반응 줄·정책·실시간 발행은 그대로다.
begin;
alter table public.comment_reactions drop constraint comment_reactions_kind_check;
alter table public.comment_reactions add constraint comment_reactions_kind_check
  check (kind in ('heart', 'thumbsup', 'check', 'sad', 'angry'));
commit;

-- 되돌리기(sad 줄이 있으면 먼저 지워야 한다)
--   delete from public.comment_reactions where kind = 'sad';
--   alter table public.comment_reactions drop constraint comment_reactions_kind_check;
--   alter table public.comment_reactions add constraint comment_reactions_kind_check check (kind in ('heart', 'thumbsup', 'check', 'angry'));
