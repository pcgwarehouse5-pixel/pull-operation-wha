-- =====================================================================
-- 0065: หน้าร้านคลัง 5 (ผู้ใช้กำหนด 29 ธ.ค. 2569)
--
-- 1) OT ของกะวันเสาร์ที่ทำต่อเลยเที่ยงคืนเข้าวันอาทิตย์: ชั่วโมงหลัง 00:00 คิดอัตรา OT วันหยุด (3 เท่า)
--    เช่น เสาร์ 26/12/2569 กะ 15:00-23:00 ทำถึง 02:00 → 23:00-00:00 = 1.5 เท่า 1 ชม. · 00:00-02:00 = 3 เท่า 2 ชม.
--    - เฉพาะชั่วโมง OT หลังเลิกกะ (ชั่วโมงในกะปกติไม่เปลี่ยน) · อัตราจากค่าตั้งค่า ot.rates -> holiday_ot
--    - หน่วยงานที่ใช้: ค่าตั้งค่า ot.sunday_midnight = {"units": "SHOP5"} เริ่ม 1 ธ.ค. 2569 (WHA ไม่เปลี่ยน)
--    - ใบที่อนุมัติไว้แล้วและชั่วโมงถูกแยกใหม่ จะขึ้น "เวลาเปลี่ยน รออนุมัติใหม่"
-- 2) แบบแจ้งตารางการปฏิบัติงาน: กะ STD1 แสดงเป็น "8" (เดิม "1")
-- 3) อุดมศักดิ์ (0008886): กลับไปใช้ลำดับตำแหน่งปกติ = สิริพร / ศิริวัลย์ / มนัส อนุมัติได้ (ยกเลิกค่ารายคนของ 0051)
--
-- ย้อนกลับ: scripts/rollback/0065_shop_sunday_ot_down.sql
-- รันซ้ำได้
-- =====================================================================

alter table public.ot_approvals add column if not exists sun_ot_hours numeric(5,1) not null default 0;
alter table public.ot_approvals add column if not exists sun_ot_rate numeric(4,2);
comment on column public.ot_approvals.sun_ot_hours is '0065: OT ของกะวันเสาร์ส่วนหลังเที่ยงคืน (วันอาทิตย์)';

insert into public.app_settings (key, effective_from, value, note)
values ('ot.sunday_midnight', '2026-12-01', '{"units": "SHOP5"}', 'หน้าร้าน: เสาร์ทำต่อเลยเที่ยงคืนเข้าวันอาทิตย์ = 3 แรง')
on conflict (key, effective_from) do nothing;

update public.app_settings set value = jsonb_set(value, '{codes,STD1}', '"8"')
where key = 'shop.shift_form' and value -> 'codes' ->> 'STD1' = '1';

update public.app_settings set value = value #- '{SHOP5,0008886}'
where key = 'approval.person_min_level' and value -> 'SHOP5' ->> '0008886' = '2';

-- ชนิดผลลัพธ์เปลี่ยน (เพิ่ม 2 คอลัมน์) จึงต้องสร้างใหม่
drop function if exists public.my_ot(date, date);
drop function if exists public.warehouse_ot(uuid, date, date);
drop function if exists public.ot_rows_core(uuid[], date, date, timestamptz);

CREATE OR REPLACE FUNCTION public.ot_rows_core(p_users uuid[], p_from date, p_to date, p_now timestamp with time zone)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text, sun_ot_hours numeric, sun_ot_rate numeric)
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
  -- 0065: OT ของกะวันเสาร์ส่วนที่เลยเที่ยงคืนเข้าวันอาทิตย์
  v_unit text; v_sh numeric; v_pre numeric; v_midnight timestamptz;
  a public.ot_approvals%rowtype;
  -- 0053: ค่าตั้งค่า/อัตราของ (ประเภทพนักงาน, วันที่) อ่านครั้งเดียวแล้วจำไว้ใช้ทั้งรายงาน
  v_cache jsonb := '{}'; v_key text; k jsonb;
begin
  for r in select * from public.attendance_rows_core(p_users, p_from, p_to, p_now) x
           where x.first_in is not null and x.last_out is not null and x.last_out > x.first_in
  loop
    select s.holiday_work, s.is_volunteer into v_hw, v_vol
    from public.shift_schedules s where s.user_id = r.user_id and s.work_date = r.work_date;
    select p.employment_type, p.ot_eligible, u.code into v_type, v_elig, v_unit
    from public.profiles p
    left join public.warehouses w on w.id = p.warehouse_id
    left join public.units u on u.id = w.unit_id
    where p.id = r.user_id;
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
        'r_hol_ot', public.ot_rate(v_type, r.work_date, 'holiday_ot'),
        'sun_units', to_jsonb(regexp_split_to_array(upper(coalesce(public.setting('ot.sunday_midnight', r.work_date) ->> 'units', '')), '[\s,]+')));
      v_cache := v_cache || jsonb_build_object(v_key, k);
    end if;
    v_min := (k ->> 'min')::numeric;
    v_step := (k ->> 'step')::numeric;
    v_cap := (k ->> 'cap')::numeric;
    v_nh := 0; v_oh := 0; v_sh := 0; v_nr := null; v_or := null;

    if v_day = 'normal' then
      v_oh := public.ot_round(extract(epoch from r.last_out - r.shift_end) / 60, v_min, v_step, v_cap);
      v_or := (k ->> 'r_work')::numeric;
      -- ใหม่ (0065): วันเสาร์ทำต่อเลยเที่ยงคืน = ชั่วโมงหลัง 00:00 ของวันอาทิตย์คิดอัตรา OT วันหยุด (holiday_ot)
      -- ชั่วโมงรวมปัดเหมือนเดิม · ก่อนเที่ยงคืนนับตามจริง (ปัดลงทีละ step) ส่วนที่เหลือเป็นของวันอาทิตย์
      if v_oh > 0 and extract(isodow from r.work_date) = 6 and (k -> 'sun_units') ? upper(coalesce(v_unit, '-')) then
        v_midnight := (r.work_date + 1)::timestamp at time zone 'Asia/Bangkok';
        if r.last_out > v_midnight then
          v_pre := least(v_oh, floor(greatest(extract(epoch from v_midnight - r.shift_end) / 60, 0) / greatest(v_step, 1)) * greatest(v_step, 1) / 60.0);
          v_sh := v_oh - v_pre;
          v_oh := v_pre;
        end if;
      end if;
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
    continue when v_nh <= 0 and v_oh <= 0 and v_sh <= 0;

    select * into a from public.ot_approvals oa where oa.user_id = r.user_id and oa.work_date = r.work_date;
    user_id := r.user_id; work_date := r.work_date; day_type := v_day; shift_code := r.shift_code;
    first_in := r.first_in; last_out := r.last_out;
    normal_hours := v_nh; normal_rate := case when v_nh > 0 then v_nr end;
    ot_hours := v_oh; ot_rate := case when v_oh > 0 then v_or end;
    sun_ot_hours := v_sh; sun_ot_rate := case when v_sh > 0 then (k ->> 'r_hol_ot')::numeric end;
    approval := case
      when a.user_id is null then 'pending'
      when a.normal_hours = v_nh and a.ot_hours = v_oh and a.sun_ot_hours = v_sh
           and a.sun_ot_rate is not distinct from (case when v_sh > 0 then (k ->> 'r_hol_ot')::numeric end)
           and a.normal_rate is not distinct from (case when v_nh > 0 then v_nr end)
           and a.ot_rate is not distinct from (case when v_oh > 0 then v_or end) then a.status
      else 'changed'
    end;
    decided_by_name := a.decided_by_name; decided_at := a.decided_at; note := a.note;
    return next;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.my_ot(p_from date, p_to date)
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text, sun_ot_hours numeric, sun_ot_rate numeric)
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
 RETURNS TABLE(user_id uuid, work_date date, day_type text, shift_code text, first_in timestamp with time zone, last_out timestamp with time zone, normal_hours numeric, normal_rate numeric, ot_hours numeric, ot_rate numeric, approval text, decided_by_name text, decided_at timestamp with time zone, note text, sun_ot_hours numeric, sun_ot_rate numeric, employee_code text, first_name_th text, last_name_th text, nickname text, "position" text, salary_code text, employment_type text)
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
    insert into public.ot_approvals (user_id, work_date, normal_hours, normal_rate, ot_hours, ot_rate, sun_ot_hours, sun_ot_rate, status, note, decided_by, decided_by_name)
    values (it.user_id, it.work_date, o.normal_hours, o.normal_rate, o.ot_hours, o.ot_rate, o.sun_ot_hours, o.sun_ot_rate,
            case when p_approve then 'approved' else 'rejected' end, nullif(trim(coalesce(p_note, '')), ''), v_me, public.leave_actor_name())
    on conflict (user_id, work_date) do update
    set normal_hours = excluded.normal_hours, normal_rate = excluded.normal_rate, ot_hours = excluded.ot_hours, ot_rate = excluded.ot_rate,
        sun_ot_hours = excluded.sun_ot_hours, sun_ot_rate = excluded.sun_ot_rate,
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
    select coalesce(sum(o.normal_hours + o.ot_hours + o.sun_ot_hours) filter (where o.approval = 'approved'), 0),
           count(*) filter (where o.approval in ('pending', 'changed'))::integer
    into mtd_ot_hours, mtd_ot_pending
    from public.ot_rows_core(v_users, v_from, p_date, now()) o;
    return next;
  end loop;
end $function$;
