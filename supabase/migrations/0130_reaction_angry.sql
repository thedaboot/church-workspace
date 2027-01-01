-- 0130_reaction_angry.sql — 댓글 반응에 화나요(angry)을 더한다 (사용자 요청 2027-01-02)
-- 종류 제약만 넓힌다. 기존 반응 줄·정책·실시간 발행은 그대로다. 옛 화면은 모르는 종류를 그리지 않을 뿐이라 코드보다 먼저 넣어도 된다.
begin;
alter table public.comment_reactions drop constraint comment_reactions_kind_check;
alter table public.comment_reactions add constraint comment_reactions_kind_check
  check (kind in ('heart', 'thumbsup', 'check', 'angry'));
commit;

-- 되돌리기(angry 줄이 있으면 먼저 지워야 한다)
--   delete from public.comment_reactions where kind = 'angry';
--   alter table public.comment_reactions drop constraint comment_reactions_kind_check;
--   alter table public.comment_reactions add constraint comment_reactions_kind_check check (kind in ('heart', 'thumbsup', 'check'));
