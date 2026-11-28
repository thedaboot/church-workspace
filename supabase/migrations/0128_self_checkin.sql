-- ============================================================================
-- 0128 — 스티커·QR로 찍는 주일 출석(사용자 결정 2026-11-28 · api/checkin.js · checkin.html)
-- ----------------------------------------------------------------------------
-- 구글 시트 출석체크(Netlify + Apps Script)를 은퇴시키고 우리 앱으로 옮긴다. 로그인 없이 본인이 이름을 넣으면
-- 그 주일 주보(services kind='sunday' · 발행본)의 출석(attendance)에 들어간다. 쓰기는 **서버(서비스 키)만** 한다.
--   ① people.pending_via — 명단에 없는 이름으로 스스로 출석해 등록된 사람('확인 전'). 값은 들어온 길
--      ('tag' NFC 스티커 · 'qr' 포스터 QR · 'link' 그 밖). 마스터가 '새가족으로 확인'하면 null.
--      2026-09-07 결정("명단 등록은 마스터가 얘기할 때만")을 사용자가 이 길에 한해 바꿨다 — 대신 '확인 전'을 단다.
--   ② checkin_devices — 한 폰은 그 주일에 한 사람만(사용자 결정). 정책 없음 = 서비스 키만 읽고 쓴다.
--   ③ merge_pending_person(src, dst) — 오타로 생긴 '확인 전' 사람을 기존 사람에게 합친다(마스터만).
--      출석·순·폰 기록·환영 카드를 dst로 옮기고 src를 지운다. src가 '확인 전'이 아니면 거절한다.
-- 순서: 이 마이그레이션 → 코드(코드가 pending_via를 읽는다).
-- 되돌리기는 파일 맨 아래 주석.
-- ============================================================================

begin;

alter table public.people add column if not exists pending_via text;
alter table public.people drop constraint if exists people_pending_via_check;
alter table public.people add constraint people_pending_via_check check (pending_via is null or pending_via in ('tag', 'qr', 'link'));
comment on column public.people.pending_via is '스스로 출석해 등록된 확인 전 사람의 들어온 길(tag·qr·link) — 마스터가 확인하면 null(0128)';

create table if not exists public.checkin_devices (
  service_id  uuid not null references public.services(id) on delete cascade,
  device      text not null check (char_length(device) between 8 and 64),
  person_id   uuid not null references public.people(id) on delete cascade,
  via         text,
  created_at  timestamptz not null default now(),
  primary key (service_id, device)
);
create index if not exists checkin_devices_person on public.checkin_devices (person_id);
alter table public.checkin_devices enable row level security;

create or replace function public.merge_pending_person(src uuid, dst uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_master() then raise exception '마스터만 합칠 수 있어요'; end if;
  if src is null or dst is null or src = dst then raise exception '합칠 두 사람이 필요해요'; end if;
  if not exists (select 1 from public.people where id = src and pending_via is not null) then
    raise exception '확인 전 사람만 합칠 수 있어요';
  end if;
  if not exists (select 1 from public.people where id = dst and removed_at is null) then
    raise exception '합칠 사람을 찾지 못했어요';
  end if;
  insert into public.attendance (service_id, person_id, checked_by, created_at)
    select service_id, dst, checked_by, created_at from public.attendance where person_id = src
    on conflict do nothing;
  insert into public.group_members (group_id, person_id, created_at)
    select group_id, dst, created_at from public.group_members where person_id = src
    on conflict do nothing;
  update public.checkin_devices set person_id = dst where person_id = src;
  update public.welcome_cards set person_id = dst where person_id = src;
  delete from public.people where id = src;
end;
$$;
revoke all on function public.merge_pending_person(uuid, uuid) from public;
grant execute on function public.merge_pending_person(uuid, uuid) to authenticated;

commit;

-- ── 확인 ────────────────────────────────────────────────────────────────────
--   select column_name from information_schema.columns where table_name = 'people' and column_name = 'pending_via';
--   select relrowsecurity from pg_class where relname = 'checkin_devices';   -- t (정책 0개)
--
-- ── 되돌리기 ────────────────────────────────────────────────────────────────
--   drop function if exists public.merge_pending_person(uuid, uuid);
--   drop table if exists public.checkin_devices;
--   alter table public.people drop constraint if exists people_pending_via_check;
--   alter table public.people drop column if exists pending_via;
