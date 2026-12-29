-- ย้อนกลับ 0066 (HR ดูทะเบียน + รายงานใบเตือน) · ใบเตือนตัวจริงอยู่ที่ Warehouse Ops ไม่หาย
drop function public.warning_report(date, date), public.ops_push_warning_report(text, timestamptz, jsonb);
drop table public.ops_warning_report;
drop policy profiles_read_hr on public.profiles;
drop policy employee_skills_read_hr on public.employee_skills;
create or replace function public.can_see_photo(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_owner = (select auth.uid())
    or public.can_manage_warehouse(public.profile_warehouse(p_owner))
    or (public.role_rank(public.my_role()) >= public.role_rank('supervisor') and public.shares_unit((select auth.uid()), p_owner)),
    false)
$$;
delete from app_private.sync_state where topic = 'warning_report';
delete from app_private.migrations where name = '0066_hr_register_warnings.sql';
