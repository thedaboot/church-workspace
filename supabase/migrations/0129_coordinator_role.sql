-- ============================================================================
-- 0129 — 2027 새 직책 '간사'(coordinator) (사용자 결정 2027-01-01)
-- ----------------------------------------------------------------------------
-- 2027년에는 비전 메이커가 없고 간사가 새로 생긴다. 비전 메이커를 이어받은 자리가 아니라서 값을 따로 둔다(2026 기록은 그대로).
-- 리더진이다 — is_leader_for·leader_profile_ids_for·welcome_recipients·my_leader_years는 role <> 'vision_maker'라 고칠 것이 없다.
-- 임원진은 아니다 — is_officer가 뺀다.
-- 순서: 이 마이그레이션 → 코드(값이 먼저 있어야 명단의 '간사' 칩이 저장된다).
-- ============================================================================
begin;

alter table public.people_roles drop constraint people_roles_role_check;
alter table public.people_roles add constraint people_roles_role_check
  check (role in ('director', 'president', 'treasurer', 'lead_sunjang', 'lead_team', 'vision_maker', 'team_lead', 'worship_lead', 'coordinator'));

create or replace function public.is_officer()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1 from public.people_roles pr
    where pr.person_id = public.my_person_id() and pr.year = public.kst_year()
      and pr.role not in ('vision_maker', 'team_lead', 'worship_lead', 'coordinator')
  );
$function$;

commit;

-- ── 되돌리기 ────────────────────────────────────────────────────────────────
-- delete from public.people_roles where role = 'coordinator';
-- 0107의 people_roles_role_check와 is_officer를 다시 만든다.
