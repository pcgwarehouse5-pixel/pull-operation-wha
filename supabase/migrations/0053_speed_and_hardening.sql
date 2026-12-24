-- 0053: ลดภาระฐานข้อมูล + ปิดสิทธิ์ที่ไม่จำเป็น (ผู้ใช้ขอ 23 ธ.ค. 2026)
-- ผลลัพธ์ที่ผู้ใช้เห็นเหมือนเดิมทุกแถว เปลี่ยนเฉพาะวิธีอ่านข้อมูล · สูตร OT ไม่เปลี่ยน
-- ย้อนกลับ: รันนิยามเดิมของฟังก์ชัน/policy ชื่อเดียวกันจาก migration ก่อนหน้า (ไม่มีการลบหรือแก้ข้อมูล)

-- ========== 1) ความเร็ว: เวลาเข้า-ออก และ OT ==========
create or replace function public.attendance_rows_core(p_users uuid[], p_from date, p_to date, p_now timestamp with time zone)
 RETURNS TABLE(user_id uuid, work_date date, shift_code text, shift_start timestamp with time zone, shift_end timestamp with time zone, first_in timestamp with time zone, last_out timestamp with time zone, punch_count integer, leave_type text, leave_period text, status text, late_min integer, early_min integer, pending_correction boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with g as (
    select (public.setting('attendance.go_live_date') #>> '{}')::date as live
  ), days as materialized (
    -- ค่าตั้งค่าตามวันที่เริ่มใช้: อ่านครั้งเดียวต่อวัน
    select ds::date as wd,
           coalesce((select (z.value #>> '{}')::numeric from public.app_settings z where z.key = 'attendance.late_grace_minutes' and z.effective_from <= ds::date order by z.effective_from desc limit 1), 0) as grace,
           coalesce((select (z.value #>> '{}')::numeric from public.app_settings z where z.key = 'attendance.early_leave_grace_minutes' and z.effective_from <= ds::date order by z.effective_from desc limit 1), 0) as egrace,
           coalesce((select (z.value #>> '{}')::numeric from public.app_settings z where z.key = 'attendance.no_out_after_hours' and z.effective_from <= ds::date order by z.effective_from desc limit 1), 4) as noout
    from generate_series(p_from, p_to, interval '1 day') ds
  ), sch as materialized (
    -- 0053: หยิบเฉพาะกะของคน/ช่วงวันที่ขอ (เดิมอ่านตารางกะทั้งตารางทุกครั้ง)
    select ss.user_id, ss.work_date, ss.shift_code from public.shift_schedules ss
    where ss.user_id = any (p_users) and ss.work_date between p_from and p_to
  ), codes as materialized (
    -- เวลาเข้า-ออกของรหัสกะ: อ่านครั้งเดียวต่อรหัส
    select c.code, m.start_min, m.end_min
    from (
      select distinct ss.shift_code as code from sch ss
    ) c
    left join lateral public.shift_minutes(c.code) m on true
  ), s as (
    select u as uid, d.wd, d.grace, d.egrace, d.noout, ss.shift_code, c.start_min, c.end_min,
           (d.wd + make_interval(mins => c.start_min)) at time zone 'Asia/Bangkok' as st,
           (d.wd + make_interval(mins => c.end_min)) at time zone 'Asia/Bangkok' as en
    from unnest(p_users) u
    cross join days d
    left join sch ss on ss.user_id = u and ss.work_date = d.wd
    left join codes c on c.code = ss.shift_code
  ), p as (
    select ap.user_id, ap.work_date,
           min(ap.punched_at) filter (where ap.kind = 'in') as fi,
           max(ap.punched_at) filter (where ap.kind = 'out') as lo,
           count(*)::integer as n
    from public.attendance_punches ap
    where ap.user_id = any (p_users) and ap.work_date between p_from and p_to
    group by 1, 2
  ), l as (
    select distinct on (lr.user_id, ld::date) lr.user_id, ld::date as wd, lr.leave_type, lr.period
    from public.leave_requests lr, generate_series(lr.start_date, lr.end_date, interval '1 day') ld
    where lr.user_id = any (p_users) and lr.status in ('approved', 'cancel_requested')
      and lr.end_date >= p_from and lr.start_date <= p_to
    order by lr.user_id, ld::date, lr.period
  ), pc as (
    select distinct ac.user_id, ac.work_date
    from public.attendance_corrections ac
    where ac.status = 'pending' and ac.user_id = any (p_users) and ac.work_date between p_from and p_to
  ), x as (
    select s.*, p.fi, p.lo, coalesce(p.n, 0) as n, l.leave_type, l.period, pc.user_id is not null as has_fix
    from s
    left join p on p.user_id = s.uid and p.work_date = s.wd
    left join l on l.user_id = s.uid and l.wd = s.wd
    left join pc on pc.user_id = s.uid and pc.work_date = s.wd
  ), y as (
    select x.*,
           case when x.fi is not null and x.st is not null and x.fi > x.st + make_interval(mins => x.grace::integer)
                then ceil(extract(epoch from x.fi - x.st) / 60)::integer else 0 end as late,
           case when x.lo is not null and x.en is not null and x.lo < x.en - make_interval(mins => x.egrace::integer)
                then ceil(extract(epoch from x.en - x.lo) / 60)::integer else 0 end as early
    from x
  )
  select y.uid, y.wd, y.shift_code, y.st, y.en, y.fi, y.lo, y.n, y.leave_type, y.period,
    case
      when y.leave_type is not null and y.period = 'full' then 'leave'
      when y.leave_type is not null then 'leave_half'
      when y.shift_code is not null and y.start_min is null then case when y.n > 0 then 'off_worked' else 'off' end
      when y.shift_code is null then case when y.n > 0 then 'no_shift_worked' else 'no_shift' end
      when y.n = 0 and ((select live from g) is null or y.wd < (select live from g)) then 'not_tracked'
      when y.fi is null and y.lo is not null then 'no_in'
      when y.fi is null and p_now < y.st then 'upcoming'
      when y.fi is null and p_now < y.en then 'waiting'
      when y.fi is null then 'absent'
      when y.lo is null and p_now < y.en + make_interval(hours => y.noout::integer) then 'working'
      when y.lo is null then 'no_out'
      when y.late > 0 and y.early > 0 then 'late_early'
      when y.late > 0 then 'late'
      when y.early > 0 then 'early'
      else 'ok'
    end,
    y.late, y.early, y.has_fix
  from y
  order by y.uid, y.wd
$$;

create or replace function public.my_attendance(p_from date, p_to date)
 RETURNS TABLE(user_id uuid, work_date date, shift_code text, shift_start timestamp with time zone, shift_end timestamp with time zone, first_in timestamp with time zone, last_out timestamp with time zone, punch_count integer, leave_type text, leave_period text, status text, late_min integer, early_min integer, pending_correction boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_sup boolean := public.can_supervise_warehouse(public.profile_warehouse((select auth.uid())));
begin
  if (select auth.uid()) is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_to - p_from > 62 then
    raise exception 'เลือกช่วงได้ไม่เกิน 62 วัน';
  end if;
  return query
  with vis as materialized (
    -- 0053: ประกาศตารางกะเป็นรายเดือน จึงเช็กเดือนละครั้ง (เดิมเช็ก 3 ครั้งต่อวัน)
    select m::date as mon, v_sup or public.is_published_for((select auth.uid()), m::date) as ok
    from generate_series(date_trunc('month', p_from::timestamp), p_to::timestamp, interval '1 month') m
  )
  select r.user_id, r.work_date,
         case when vis.ok then r.shift_code end,
         case when vis.ok then r.shift_start end,
         case when vis.ok then r.shift_end end,
         r.first_in, r.last_out, r.punch_count, r.leave_type, r.leave_period, r.status, r.late_min, r.early_min, r.pending_correction
  from public.attendance_rows_core(array[(select auth.uid())], p_from, p_to, now()) r
  left join vis on vis.mon = date_trunc('month', r.work_date::timestamp)::date
  order by r.work_date;
end $$;

create or replace function public.ot_rows_core(p_users uuid[], p_from date, p_to date, p_now timestamp with time zone)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  r record;
  v_hw text;
  v_vol boolean;
  v_type text;
  v_elig boolean;
  v_day text;
  v_min numeric; v_step numeric; v_cap numeric; v_brk numeric; v_brk_after numeric; v_hol_h numeric;
  v_worked numeric; v_cap_min numeric; v_norm_min numeric;
  v_nh numeric; v_oh numeric; v_nr numeric; v_or numeric;
  a public.ot_approvals%rowtype;
  -- 0053: ค่าตั้งค่า/อัตราของ (ประเภทพนักงาน, วันที่) อ่านครั้งเดียวแล้วจำไว้ใช้ทั้งรายงาน
  v_cache jsonb := '{}'; v_key text; k jsonb;
begin
  for r in select * from public.attendance_rows_core(p_users, p_from, p_to, p_now) x
           where x.first_in is not null and x.last_out is not null and x.last_out > x.first_in
  loop
    select s.holiday_work, s.is_volunteer into v_hw, v_vol
    from public.shift_schedules s where s.user_id = r.user_id and s.work_date = r.work_date;
    select p.employment_type, p.ot_eligible into v_type, v_elig from public.profiles p where p.id = r.user_id;
    if not coalesce(v_elig, true) or coalesce(v_vol, false) then
      continue;
    end if;
    v_day := case
      when v_hw is not null then v_hw
      when r.shift_start is not null and exists (select 1 from public.holidays h where h.holiday_date = r.work_date) then 'HOL'
      when r.shift_code is not null and r.shift_start is null then
        case
          when exists (select 1 from public.dropdown_options o where o.category = 'shift_type' and o.value = r.shift_code
                       and coalesce((o.extra ->> 'no_ot')::boolean, false)) then null
          when r.shift_code = 'HOL' or exists (select 1 from public.holidays h where h.holiday_date = r.work_date) then 'HOL'
          else 'OFF'
        end
      when r.shift_start is not null then 'normal'
      else null
    end;
    continue when v_day is null;

    -- ใหม่ (0039): เกณฑ์ขั้นต่ำตามประเภทพนักงาน
    v_key := coalesce(v_type, '') || '|' || r.work_date;
    k := v_cache -> v_key;
    if k is null then
      k := jsonb_build_object(
        'min', public.ot_min_minutes(v_type, r.work_date),
        'step', public.setting_num('ot.round_minutes', r.work_date, 30),
        'cap', public.setting_num('ot.max_hours_per_day', r.work_date, 16),
        'brk', public.setting_num('ot.break_minutes', r.work_date, 60),
        'brk_after', public.setting_num('ot.break_after_minutes', r.work_date, 480),
        'hol_h', public.setting_num('ot.holiday_normal_hours', r.work_date, 8),
        'r_work', public.ot_rate(v_type, r.work_date, 'workday'),
        'r_hol', public.ot_rate(v_type, r.work_date, 'holiday_normal'),
        'r_hol_hol', public.ot_rate(v_type, r.work_date, 'holiday_normal_hol'),
        'r_hol_ot', public.ot_rate(v_type, r.work_date, 'holiday_ot'));
      v_cache := v_cache || jsonb_build_object(v_key, k);
    end if;
    v_min := (k ->> 'min')::numeric;
    v_step := (k ->> 'step')::numeric;
    v_cap := (k ->> 'cap')::numeric;
    v_nh := 0; v_oh := 0; v_nr := null; v_or := null;

    if v_day = 'normal' then
      v_oh := public.ot_round(extract(epoch from r.last_out - r.shift_end) / 60, v_min, v_step, v_cap);
      v_or := (k ->> 'r_work')::numeric;
    else
      v_brk := (k ->> 'brk')::numeric;
      v_brk_after := (k ->> 'brk_after')::numeric;
      v_hol_h := (k ->> 'hol_h')::numeric;
      v_worked := extract(epoch from r.last_out - greatest(r.first_in, coalesce(r.shift_start, r.first_in))) / 60;
      if v_worked >= v_brk_after then
        v_worked := v_worked - v_brk;
      end if;
      v_cap_min := case
        when r.shift_start is not null then extract(epoch from r.shift_end - r.shift_start) / 60
             - case when extract(epoch from r.shift_end - r.shift_start) / 60 >= v_brk_after then v_brk else 0 end
        else v_hol_h * 60
      end;
      v_norm_min := greatest(0, least(v_worked, v_cap_min));
      v_nh := least(floor(v_norm_min / greatest(v_step, 1)) * greatest(v_step, 1) / 60.0, v_cap);
      v_oh := public.ot_round(v_worked - v_norm_min, v_min, v_step, v_cap);
      -- ใหม่ (0050): วันนักขัตฤกษ์ (HOL) ใช้อัตรา holiday_normal_hol ถ้าตั้งไว้ · ไม่ตั้ง = ใช้ holiday_normal เหมือนเดิม
      v_nr := coalesce(
        case when v_day = 'HOL' then (k ->> 'r_hol_hol')::numeric end,
        (k ->> 'r_hol')::numeric);
      v_or := (k ->> 'r_hol_ot')::numeric;
    end if;
    continue when v_nh <= 0 and v_oh <= 0;

    select * into a from public.ot_approvals oa where oa.user_id = r.user_id and oa.work_date = r.work_date;
    user_id := r.user_id; work_date := r.work_date; day_type := v_day; shift_code := r.shift_code;
    first_in := r.first_in; last_out := r.last_out;
    normal_hours := v_nh; normal_rate := case when v_nh > 0 then v_nr end;
    ot_hours := v_oh; ot_rate := case when v_oh > 0 then v_or end;
    approval := case
      when a.user_id is null then 'pending'
      when a.normal_hours = v_nh and a.ot_hours = v_oh
           and a.normal_rate is not distinct from (case when v_nh > 0 then v_nr end)
           and a.ot_rate is not distinct from (case when v_oh > 0 then v_or end) then a.status
      else 'changed'
    end;
    decided_by_name := a.decided_by_name; decided_at := a.decided_at; note := a.note;
    return next;
  end loop;
end $$;

-- ========== 2) ความเร็ว: กฎสิทธิ์ (RLS) คำนวณครั้งเดียวต่อคำขอ แทนที่จะคำนวณใหม่ทุกแถว ==========
create or replace function public.supervised_warehouse_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select w.id from public.warehouses w where public.can_supervise_warehouse(w.id)
$$;
create or replace function public.pull_view_warehouse_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select w.id from public.warehouses w where public.can_view_pull_warehouse(w.id)
$$;
create or replace function public.note_visible_user_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.warehouse_id in (select public.supervised_warehouse_ids())
     or (p.warehouse_id is null and (select public.can_supervise_warehouse(null)))
$$;
revoke execute on function public.supervised_warehouse_ids(), public.pull_view_warehouse_ids(), public.note_visible_user_ids() from public, anon;
grant execute on function public.supervised_warehouse_ids(), public.pull_view_warehouse_ids(), public.note_visible_user_ids() to authenticated;

drop policy if exists pull_bookings_read on public.pull_bookings;
create policy pull_bookings_read on public.pull_bookings for select to authenticated
  using (
    user_id = (select auth.uid())
    or to_warehouse_id in (select public.pull_view_warehouse_ids()) -- รวมคลังที่ดูแลอยู่แล้ว
    or from_warehouse_id in (select public.supervised_warehouse_ids())
  );
drop policy if exists pull_hours_read on public.pull_shift_hours;
create policy pull_hours_read on public.pull_shift_hours for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists pull_rates_read on public.pull_task_rates;
create policy pull_rates_read on public.pull_task_rates for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists pull_tasks_read on public.pull_tasks;
create policy pull_tasks_read on public.pull_tasks for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists pull_splits_read on public.pull_type_splits;
create policy pull_splits_read on public.pull_type_splits for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists pull_types_read on public.pull_workload_types;
create policy pull_types_read on public.pull_workload_types for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists pull_workloads_read on public.pull_workloads;
create policy pull_workloads_read on public.pull_workloads for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists group_order_read on public.schedule_group_order;
create policy group_order_read on public.schedule_group_order for select to authenticated
  using (warehouse_id in (select public.supervised_warehouse_ids()));
drop policy if exists shift_cell_notes_read on public.shift_cell_notes;
create policy shift_cell_notes_read on public.shift_cell_notes for select to authenticated
  using (user_id in (select public.note_visible_user_ids()));

-- กระดิ่งแจ้งเตือน: ดัชนีเฉพาะรายการที่ยังไม่อ่าน (คำสั่งที่ถูกเรียกบ่อยที่สุดของแอป)
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ========== 3) ความปลอดภัย ==========
-- ข้อมูลกลาง: ต้องเป็นพนักงานที่ยังทำงานอยู่ (เดิมบัญชีใดก็ได้ที่ล็อกอิน รวมคนลาออกและบัญชีที่ไม่ผูกพนักงาน)
alter policy app_settings_read on public.app_settings using ((select public.my_role()) is not null);
alter policy dropdown_read on public.dropdown_options using ((select public.my_role()) is not null);
alter policy holidays_read on public.holidays using ((select public.my_role()) is not null);
alter policy skills_read on public.skills using ((select public.my_role()) is not null);
alter policy warehouses_read on public.warehouses using ((select public.my_role()) is not null);
alter policy announcements_read on public.announcements using (
  (select public.my_role()) is not null and deleted_at is null
  and ((now() at time zone 'Asia/Bangkok')::date between starts_on and ends_on
       or coalesce(public.role_rank((select public.my_role())), 0) >= 2)
);

-- สิทธิ์ล้างทั้งตาราง/สร้างทริกเกอร์ ไม่มีส่วนไหนของแอปใช้
do $$
declare t record;
begin
  for t in select c.oid::regclass as n from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v') loop
    execute format('revoke truncate, trigger, references on %s from anon, authenticated', t.n);
  end loop;
end $$;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- ไฟล์: ชื่อไฟล์ใบรับรองแพทย์ต้องเป็นรูปแบบที่แอปสร้างเท่านั้น · ภาพประกาศเปิดได้เฉพาะพนักงานที่ทำงานอยู่
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $p$ alter policy leave_files_insert on storage.objects with check (
      bucket_id = 'leave-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text
      and (select public.my_role()) is not null
      and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|pdf)$') $p$;
    execute $p$ alter policy announcement_files_read on storage.objects using (
      bucket_id = 'announcements' and (select public.my_role()) is not null) $p$;
  end if;
end $$;
