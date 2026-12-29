-- =====================================================================
-- 0066 (ผู้ใช้ขอ 29 ธ.ค. 2569): สิทธิ์ HR ดูทะเบียนพนักงาน + รายงานสรุปใบเตือน
--   ① HR อ่านทะเบียนพนักงาน ทักษะ และรูป ของทุกคลังในหน่วยงานตัวเอง (ดูอย่างเดียว แก้ไม่ได้)
--   ② รายงานใบเตือน: คลังไหน ใครโดนเรื่องอะไร กี่ใบ · เห็นเฉพาะ HR และผู้ดูแลระบบสูงสุด
--      ข้อมูลมาจาก Warehouse Ops (integrations/warehouse-ops/03_push_warning_report.sql) แยกจาก ops_warnings เดิม
--      เก็บเฉพาะ: เลขที่ใบ · คน · ระดับ · เรื่อง · วันที่ · เซ็นหรือยัง  ไม่เก็บ: ข้อเท็จจริงที่หัวหน้าเขียน คนที่ออกใบ ลายเซ็น
--   เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม · ย้อนกลับ: scripts/rollback/0066_hr_register_warnings_down.sql
-- =====================================================================

-- ---------- 1) HR อ่านทะเบียนพนักงาน ----------
-- (แก้ไขยังใช้ profiles_update เดิม ซึ่งไม่มี HR)
create policy profiles_read_hr on public.profiles for select to authenticated
  using ((select public.is_hr()) and id in (select public.unit_user_ids()));
create policy employee_skills_read_hr on public.employee_skills for select to authenticated
  using ((select public.is_hr()) and user_id in (select public.unit_user_ids()));

create or replace function public.can_see_photo(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_owner = (select auth.uid())
    or public.can_manage_warehouse(public.profile_warehouse(p_owner))
    or ((public.role_rank(public.my_role()) >= public.role_rank('supervisor') or public.is_hr()) and public.shares_unit((select auth.uid()), p_owner)),
    false)
$$;

-- ---------- 2) รายงานใบเตือน ----------
create table public.ops_warning_report (
  id uuid primary key,                      -- รหัสเดียวกับใบเตือนใน Warehouse Ops
  user_id uuid references public.profiles (id) on delete set null, -- null = ไม่พบรหัสในทะเบียน
  employee_code text,
  employee_name text not null,              -- ใช้แสดงเมื่อไม่พบรหัสในทะเบียน
  letter_no integer not null,
  level text not null check (level in ('verbal', 'written')),
  level_no integer not null,
  topic text not null,                      -- กฎคลังข้อที่ผิด (ไม่มี = ข้อความระเบียบ HR)
  hr_code text not null,
  hr_detail text not null,
  incident_date date not null,
  issued_on date not null,
  acked_at timestamptz,
  received_at timestamptz not null default now()
);
comment on table public.ops_warning_report is 'ใบเตือนสำหรับรายงาน HR (สำเนาจาก Warehouse Ops) · อ่านผ่าน warning_report() เท่านั้น';
create index ops_warning_report_issued on public.ops_warning_report (issued_on desc);
create index ops_warning_report_user on public.ops_warning_report (user_id);
alter table public.ops_warning_report enable row level security;
revoke all on public.ops_warning_report from public, anon, authenticated;

-- ส่งมาเป็นภาพรวมทั้งหมด: ส่งซ้ำได้ · ใบที่หายไป = ถูกยกเลิก
create function public.ops_push_warning_report(p_token text, p_sent_at timestamptz, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_total int;
  v_unmatched int;
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops_push' and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์ส่งข้อมูล' using errcode = '42501';
  end if;
  if p_sent_at is null or p_sent_at > now() + interval '5 minutes'
     or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20000 then
    raise exception 'รูปแบบข้อมูลไม่ถูกต้อง' using errcode = '22023';
  end if;

  insert into app_private.sync_state (topic) values ('warning_report') on conflict do nothing;
  select s.last_sent_at into v_last from app_private.sync_state s where s.topic = 'warning_report' for update;
  if v_last is not null and p_sent_at < v_last then return jsonb_build_object('stale', true); end if;

  insert into public.ops_warning_report as w
    (id, user_id, employee_code, employee_name, letter_no, level, level_no, topic, hr_code, hr_detail, incident_date, issued_on, acked_at)
  select distinct on (r.id) r.id, p.id, nullif(btrim(r.code), ''), left(coalesce(nullif(btrim(r.name), ''), '-'), 200), r.letter_no, r.level, r.level_no,
         left(coalesce(nullif(btrim(r.topic), ''), r.hr_detail), 1000), r.hr_code, left(r.hr_detail, 2000), r.incident_date, r.issued_on, r.acked_at
  from jsonb_to_recordset(p_rows) as r(id uuid, code text, name text, letter_no int, level text, level_no int, topic text, hr_code text, hr_detail text,
                                       incident_date date, issued_on date, acked_at timestamptz)
  left join public.profiles p on ltrim(btrim(coalesce(r.code, '')), '0') <> '' and ltrim(lower(p.employee_code), '0') = ltrim(lower(btrim(r.code)), '0')
  where r.id is not null
  order by r.id
  on conflict (id) do update set
    user_id = excluded.user_id, employee_code = excluded.employee_code, employee_name = excluded.employee_name, letter_no = excluded.letter_no,
    level = excluded.level, level_no = excluded.level_no, topic = excluded.topic, hr_code = excluded.hr_code, hr_detail = excluded.hr_detail,
    incident_date = excluded.incident_date, issued_on = excluded.issued_on, acked_at = excluded.acked_at
  where (w.user_id, w.employee_code, w.employee_name, w.letter_no, w.level, w.level_no, w.topic, w.hr_code, w.hr_detail, w.incident_date, w.issued_on, w.acked_at)
    is distinct from (excluded.user_id, excluded.employee_code, excluded.employee_name, excluded.letter_no, excluded.level, excluded.level_no, excluded.topic,
                      excluded.hr_code, excluded.hr_detail, excluded.incident_date, excluded.issued_on, excluded.acked_at);
  delete from public.ops_warning_report w
  where not exists (select 1 from jsonb_to_recordset(p_rows) as r(id uuid) where r.id = w.id);

  select count(*), count(*) filter (where user_id is null) into v_total, v_unmatched from public.ops_warning_report;
  update app_private.sync_state set last_sent_at = p_sent_at, last_received_at = now(), row_count = v_total, unmatched = v_unmatched where topic = 'warning_report';
  return jsonb_build_object('rows', v_total, 'unmatched', v_unmatched);
end $$;

-- รายงานตามวันที่ออกใบ · คืนเป็นก้อนเดียว (ไม่ติดเพดาน 1,000 แถวของ Supabase)
-- คลัง = คลังปัจจุบันในทะเบียน · ใบที่ไม่พบรหัสในทะเบียน เห็นเฉพาะหน่วยงานหลัก
create function public.warning_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_hr() or coalesce(public.my_role() = 'super_admin', false)) then
    raise exception 'ดูรายงานใบเตือนได้เฉพาะผู้ใช้สิทธิ์ HR' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'synced_at', (select s.last_received_at from app_private.sync_state s where s.topic = 'warning_report'),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'user_id', p.id, 'employee_code', coalesce(p.employee_code, w.employee_code),
        'name', case when p.id is null then w.employee_name else concat_ws(' ', p.first_name_th, p.last_name_th) end,
        'nickname', p.nickname, 'position', p.position, 'warehouse_id', p.warehouse_id, 'resigned', p.id is not null and p.status <> 'active',
        'letter_no', w.letter_no, 'level', w.level, 'level_no', w.level_no, 'topic', w.topic, 'hr_code', w.hr_code, 'hr_detail', w.hr_detail,
        'incident_date', w.incident_date, 'issued_on', w.issued_on, 'acked_at', w.acked_at) order by w.issued_on desc, w.letter_no desc)
      from public.ops_warning_report w
      left join public.profiles p on p.id = w.user_id
      where w.issued_on between p_from and p_to
        and case when p.id is null then public.unit_unfenced() or public.in_default_unit() else p.id in (select public.unit_user_ids()) end), '[]'::jsonb));
end $$;

revoke all on function public.ops_push_warning_report(text, timestamptz, jsonb), public.warning_report(date, date) from public, anon, authenticated;
grant execute on function public.ops_push_warning_report(text, timestamptz, jsonb) to anon; -- ต้องมีรหัสลับ (ตรวจในฟังก์ชัน)
grant execute on function public.warning_report(date, date) to authenticated;
