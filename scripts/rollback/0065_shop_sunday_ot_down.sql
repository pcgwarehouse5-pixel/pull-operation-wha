-- ย้อนกลับ 0065 (รันทั้งไฟล์ใน 1 transaction) · สำรองฐานข้อมูลก่อน
-- ใบที่อนุมัติแบบแยกชั่วโมงวันอาทิตย์ไว้แล้ว จะขึ้น "เวลาเปลี่ยน รออนุมัติใหม่"
begin;
drop function if exists public.my_ot(date, date);
drop function if exists public.warehouse_ot(uuid, date, date);
drop function if exists public.ot_rows_core(uuid[], date, date, timestamptz);

CREATE OR REPLACE FUNCTION public.ot_rows_core(p_users uuid[], p_from date, p_to date, p_now timestamp with time zone)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.my_ot(p_from date, p_to date)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (select auth.uid()) is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_to - p_from > 62 then
    raise exception 'เลือกช่วงได้ไม่เกิน 62 วัน';
  end if;
  return query select * from public.ot_rows_core(array[(select auth.uid())], p_from, p_to, now());
end $function$;

CREATE OR REPLACE FUNCTION public.warehouse_ot(p_wh uuid, p_from date, p_to date)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text, employee_code text, first_name_th text, last_name_th text, nickname text, "position" text, salary_code text, employment_type text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_users uuid[];
begin
  if not public.can_supervise_warehouse(p_wh) then
    raise exception 'ไม่มีสิทธิ์ดู OT ของคลังนี้';
  end if;
  if p_to - p_from > 62 then
    raise exception 'เลือกช่วงได้ไม่เกิน 62 วัน';
  end if;
  select array_agg(p.id) into v_users from public.profiles p
  where p.warehouse_id = p_wh
    and exists (select 1 from public.attendance_punches a where a.user_id = p.id and a.work_date between p_from and p_to);
  return query
  select o.*, p.employee_code, p.first_name_th, p.last_name_th, p.nickname, p.position, p.salary_code, p.employment_type
  from public.ot_rows_core(coalesce(v_users, '{}'), p_from, p_to, now()) o
  join public.profiles p on p.id = o.user_id
  order by p.position nulls last, p.employee_code, o.work_date;
end $function$;

-- สิทธิ์เหมือนเดิม: ฟังก์ชันคำนวณเรียกตรงไม่ได้ · อีก 2 ตัวเฉพาะคนที่ล็อกอิน
revoke execute on function public.ot_rows_core(uuid[], date, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.my_ot(date, date), public.warehouse_ot(uuid, date, date) from public, anon;
grant execute on function public.my_ot(date, date), public.warehouse_ot(uuid, date, date) to authenticated;

CREATE OR REPLACE FUNCTION public.decide_ot(p_items jsonb, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  it record;
  o record;
  v_n integer := 0;
  v_wh uuid;
begin
  if v_me is null or public.my_role() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 3000 then
    raise exception 'ข้อมูลไม่ถูกต้อง';
  end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'กรุณาระบุเหตุผลที่ไม่อนุมัติ';
  end if;
  for it in select distinct x.user_id, x.work_date from jsonb_to_recordset(p_items) as x(user_id uuid, work_date date) loop
    if it.user_id = v_me then
      raise exception 'อนุมัติ OT ของตัวเองไม่ได้';
    end if;
    v_wh := public.profile_warehouse(it.user_id);
    if not public.can_approve_user(it.user_id) then
      raise exception 'ไม่มีสิทธิ์อนุมัติ OT ของคนนี้ (ต้องเป็นระดับที่สูงกว่า)';
    end if;
    select * into o from public.ot_rows_core(array[it.user_id], it.work_date, it.work_date, now()) limit 1;
    continue when not found;
    insert into public.ot_approvals (user_id, work_date, normal_hours, normal_rate, ot_hours, ot_rate, status, note, decided_by, decided_by_name)
    values (it.user_id, it.work_date, o.normal_hours, o.normal_rate, o.ot_hours, o.ot_rate,
            case when p_approve then 'approved' else 'rejected' end, nullif(trim(coalesce(p_note, '')), ''), v_me, public.leave_actor_name())
    on conflict (user_id, work_date) do update
    set normal_hours = excluded.normal_hours, normal_rate = excluded.normal_rate, ot_hours = excluded.ot_hours, ot_rate = excluded.ot_rate,
        status = excluded.status, note = excluded.note, decided_by = excluded.decided_by, decided_by_name = excluded.decided_by_name, decided_at = now();
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    insert into public.audit_logs (actor_id, action, table_name, warehouse_id, new_data)
    values (v_me, case when p_approve then 'ot_approve' else 'ot_reject' end, 'ot_approvals', v_wh,
            jsonb_build_object('items', p_items, 'count', v_n, 'note', p_note));
  end if;
  return v_n;
end $function$;

CREATE OR REPLACE FUNCTION public.dashboard_summary(p_date date)
 RETURNS TABLE(warehouse_id uuid, code text, name text, headcount integer, scheduled integer, present integer, late integer, waiting integer, absent integer, on_leave integer, mtd_absent integer, mtd_leave_days numeric, mtd_ot_hours numeric, mtd_ot_pending integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  w record;
  v_users uuid[];
  v_from date := date_trunc('month', p_date)::date;
begin
  if public.my_role() is null or public.role_rank(public.my_role()) < 2 then
    raise exception 'ไม่มีสิทธิ์';
  end if;
  for w in select ww.id, ww.code, ww.name from public.warehouses ww where ww.is_active and public.can_supervise_warehouse(ww.id) order by ww.code loop
    select array_agg(pp.id) into v_users from public.profiles pp where pp.warehouse_id = w.id and pp.status = 'active' and not pp.exclude_from_shift;
    v_users := coalesce(v_users, '{}');
    warehouse_id := w.id; code := w.code; name := w.name; headcount := cardinality(v_users);
    select count(*) filter (where x.shift_start is not null)::integer,
           count(*) filter (where x.first_in is not null)::integer,
           count(*) filter (where x.late_min > 0)::integer,
           count(*) filter (where x.status = 'waiting')::integer,
           count(*) filter (where x.status = 'absent')::integer,
           count(*) filter (where x.status in ('leave', 'leave_half'))::integer
    into scheduled, present, late, waiting, absent, on_leave
    from public.attendance_rows_core(v_users, p_date, p_date, now()) x;
    select count(*) filter (where x.status = 'absent')::integer,
           coalesce(sum(case when x.status = 'leave' then 1 when x.status = 'leave_half' then 0.5 else 0 end), 0)
    into mtd_absent, mtd_leave_days
    from public.attendance_rows_core(v_users, v_from, p_date, now()) x;
    select coalesce(sum(o.normal_hours + o.ot_hours) filter (where o.approval = 'approved'), 0),
           count(*) filter (where o.approval in ('pending', 'changed'))::integer
    into mtd_ot_hours, mtd_ot_pending
    from public.ot_rows_core(v_users, v_from, p_date, now()) o;
    return next;
  end loop;
end $function$;

delete from public.app_settings where key = 'ot.sunday_midnight';
update public.app_settings set value = jsonb_set(value, '{codes,STD1}', '"1"') where key = 'shop.shift_form' and value -> 'codes' ->> 'STD1' = '8';
update public.app_settings set value = jsonb_set(value, '{SHOP5}', coalesce(value -> 'SHOP5', '{}') || '{"0008886": "2"}') where key = 'approval.person_min_level';
-- แถวที่อนุมัติเฉพาะชั่วโมงวันอาทิตย์ต้องอนุมัติใหม่อยู่แล้ว จึงลบคอลัมน์ได้
alter table public.ot_approvals drop column if exists sun_ot_hours, drop column if exists sun_ot_rate;
commit;
