-- 0067: OT และงานเบื้องหลังเร็วขึ้น (ผู้ใช้ขอตรวจความเร็วทั้งแอป 31 ธ.ค. 2026)
-- ผลลัพธ์เหมือนเดิมทุกแถว เปลี่ยนเฉพาะวิธีอ่านข้อมูล · สูตรและอัตรา OT ไม่เปลี่ยน · ไม่แก้และไม่ลบข้อมูล
-- ย้อนกลับ: scripts/rollback/0067_faster_ot_down.sql

-- ========== 1) คำนวณ OT ==========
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
  -- 0053/0067: ค่าตั้งค่า/อัตราของ (ประเภทพนักงาน, ชุดที่มีผล) อ่านครั้งเดียวแล้วจำไว้ใช้ทั้งรายงาน
  v_cache jsonb := '{}'; v_key text; k jsonb;
begin
  -- 0067: อ่านกะ/ทะเบียน/วันหยุด/ผลอนุมัติของทุกคนในช่วงครั้งเดียว (เดิมถามฐานข้อมูลซ้ำทุกแถว) · สูตรคิด OT ไม่เปลี่ยน
  for r in
    with sch as materialized (
      select s.user_id, s.work_date, s.holiday_work, s.is_volunteer from public.shift_schedules s
      where s.user_id = any (p_users) and s.work_date between p_from and p_to
    ), who as materialized (
      select p.id, p.employment_type, p.ot_eligible, u.code as unit_code
      from public.profiles p
      left join public.warehouses w on w.id = p.warehouse_id
      left join public.units u on u.id = w.unit_id
      where p.id = any (p_users)
    ), hol as materialized (
      select distinct h.holiday_date from public.holidays h where h.holiday_date between p_from and p_to
    ), noot as materialized (
      select distinct o.value from public.dropdown_options o
      where o.category = 'shift_type' and coalesce((o.extra ->> 'no_ot')::boolean, false)
    ), eff as materialized (
      -- ค่าตั้งค่า ot.* ชุดที่มีผลในแต่ละวัน = วันที่เริ่มใช้ล่าสุดที่ไม่เกินวันนั้น (วันไหนใช้ชุดเดียวกันไม่ต้องอ่านซ้ำ)
      select ds::date as wd, (select max(z.effective_from) from public.app_settings z where z.key like 'ot.%' and z.effective_from <= ds::date) as since
      from generate_series(p_from, p_to, interval '1 day') ds
    ), app as materialized (
      select oa as rec, oa.user_id, oa.work_date from public.ot_approvals oa
      where oa.user_id = any (p_users) and oa.work_date between p_from and p_to
    )
    select x.*, sch.holiday_work as hw, sch.is_volunteer as vol, who.employment_type as emp_type, who.ot_eligible as elig, who.unit_code,
           hol.holiday_date is not null as is_hol, noot.value is not null as is_no_ot, eff.since, app.rec as app_rec
    from public.attendance_rows_core(p_users, p_from, p_to, p_now) x
    left join sch on sch.user_id = x.user_id and sch.work_date = x.work_date
    left join who on who.id = x.user_id
    left join hol on hol.holiday_date = x.work_date
    left join noot on noot.value = x.shift_code
    left join eff on eff.wd = x.work_date
    left join app on app.user_id = x.user_id and app.work_date = x.work_date
    where x.first_in is not null and x.last_out is not null and x.last_out > x.first_in
    order by x.user_id, x.work_date
  loop
    v_hw := r.hw; v_vol := r.vol; v_type := r.emp_type; v_elig := r.elig; v_unit := r.unit_code;
    if not coalesce(v_elig, true) or coalesce(v_vol, false) then
      continue;
    end if;
    v_day := case
      when v_hw is not null then v_hw
      when r.shift_start is not null and r.is_hol then 'HOL'
      when r.shift_code is not null and r.shift_start is null then
        case
          when r.is_no_ot then null
          when r.shift_code = 'HOL' or r.is_hol then 'HOL'
          else 'OFF'
        end
      when r.shift_start is not null then 'normal'
      else null
    end;
    continue when v_day is null;

    -- ใหม่ (0039): เกณฑ์ขั้นต่ำตามประเภทพนักงาน
    v_key := coalesce(v_type, '') || '|' || coalesce(r.since::text, '-');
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

    a := r.app_rec;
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

-- ========== 2) งานทุก 15 นาที ==========
CREATE OR REPLACE FUNCTION public.run_jobs_at(p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (p_now at time zone 'Asia/Bangkok')::date;
  v_hour integer := extract(hour from p_now at time zone 'Asia/Bangkok')::integer;
  v_miss integer := public.setting_num('notify.missing_in_minutes', v_today, 30)::integer;
  v_noout integer := public.setting_num('attendance.no_out_after_hours', v_today, 4)::integer;
  v_streak integer := public.setting_num('notify.absent_streak_days', v_today, 3)::integer;
  v_daily boolean := v_hour >= public.setting_num('notify.daily_hour', v_today, 9);
  r record;
  a uuid;
  n_in integer := 0; n_out integer := 0; n_auto integer := 0; n_abs integer := 0; n_ot integer := 0;
  v_dates date[];
  v_cnt integer;
  v_live date := (public.setting('attendance.go_live_date') #>> '{}')::date;
begin
  if v_live is null or v_today < v_live then
    return jsonb_build_object('skipped', 'ยังไม่ถึงวันเริ่มใช้ลงเวลาในแอป');
  end if;
  -- กะของวันนี้และเมื่อวาน (กะดึก) ที่มีเวลาเข้า-ออก
  for r in
    select s.user_id, s.work_date, s.shift_code, m.start_min, m.end_min, p.auto_check_in, p.warehouse_id,
           public.local_ts(s.work_date, m.start_min) as st, public.local_ts(s.work_date, m.end_min) as en,
           exists (select 1 from public.attendance_punches x where x.user_id = s.user_id and x.work_date = s.work_date and x.kind = 'in') as has_in,
           exists (select 1 from public.attendance_punches x where x.user_id = s.user_id and x.work_date = s.work_date and x.kind = 'out') as has_out,
           exists (select 1 from public.leave_requests l where l.user_id = s.user_id and l.status in ('approved', 'cancel_requested')
                   and s.work_date between l.start_date and l.end_date) as on_leave
    from public.shift_schedules s
    join public.profiles p on p.id = s.user_id and p.status = 'active'
    cross join lateral public.shift_minutes(s.shift_code) m
    where s.work_date between v_today - 1 and v_today and m.start_min is not null
  loop
    continue when r.on_leave or r.work_date < v_live;
    -- Check In อัตโนมัติ (เฉพาะคนที่ติ๊กในทะเบียน) ที่เวลาเริ่มกะ
    if r.auto_check_in and not r.has_in and p_now >= r.st and p_now < r.en then
      insert into public.attendance_punches (user_id, kind, punched_at, work_date, warehouse_id, is_auto)
      values (r.user_id, 'in', r.st, r.work_date, r.warehouse_id, true);
      perform public.notify(r.user_id, 'auto_check_in', 'ระบบลงเวลาเข้างานอัตโนมัติแล้ว',
        'กะ ' || r.shift_code || ' เวลา ' || to_char(r.st at time zone 'Asia/Bangkok', 'HH24:MI') || ' น.', '/attendance', 'auto:' || r.user_id || ':' || r.work_date);
      n_auto := n_auto + 1;
      continue;
    end if;
    -- ยังไม่ลงเวลาเข้า
    if not r.has_in and not r.has_out and p_now >= r.st + make_interval(mins => v_miss) and p_now < r.en then
      perform public.notify(r.user_id, 'missing_in', 'ยังไม่ได้ลงเวลาเข้างาน',
        'กะ ' || r.shift_code || ' เริ่ม ' || to_char(r.st at time zone 'Asia/Bangkok', 'HH24:MI') || ' น. ถ้ามาแล้วให้กดเข้างาน หรือขอแก้เวลา',
        '/attendance', 'miss_in:' || r.user_id || ':' || r.work_date);
      n_in := n_in + 1;
    end if;
    -- ลืมลงเวลาออก
    if r.has_in and not r.has_out and p_now >= r.en + make_interval(hours => v_noout) and p_now < r.en + interval '30 hours' then
      perform public.notify(r.user_id, 'missing_out', 'ลืมลงเวลาออกงาน?',
        public.thai_day(r.work_date) || ' กะ ' || r.shift_code || ' ยังไม่มีเวลาออก กด "ขอแก้เวลา" ให้หัวหน้าอนุมัติ',
        '/attendance', 'miss_out:' || r.user_id || ':' || r.work_date);
      n_out := n_out + 1;
    end if;
  end loop;

  if v_daily then
    -- ขาดงานติดต่อกัน N วันทำงาน (วันทำงานตามตารางกะล่าสุด N วันก่อนวันนี้ ไม่มีเวลาเข้า-ออกและไม่ได้ลา)
    for r in select p.id, p.warehouse_id from public.profiles p where p.status = 'active' and p.warehouse_id is not null loop
      select array_agg(d order by d desc), count(*) into v_dates, v_cnt from (
        select s.work_date as d from public.shift_schedules s, public.shift_minutes(s.shift_code) m
        where s.user_id = r.id and s.work_date < v_today and s.work_date >= v_today - 60 and m.start_min is not null
        order by s.work_date desc limit v_streak
      ) z;
      continue when v_cnt < v_streak or v_streak < 1 or v_dates[v_cnt] < v_live;
      continue when exists (select 1 from public.attendance_punches x where x.user_id = r.id and x.work_date = any (v_dates));
      continue when exists (select 1 from public.leave_requests l, unnest(v_dates) dd
                            where l.user_id = r.id and l.status in ('approved', 'cancel_requested') and dd between l.start_date and l.end_date);
      continue when exists (select 1 from public.attendance_corrections c where c.user_id = r.id and c.work_date = any (v_dates) and c.status = 'pending');
      for a in select public.warehouse_approvers(r.warehouse_id) loop
        perform public.notify(a, 'absent_streak', public.short_name(r.id) || ' ขาดงานติดต่อกัน ' || v_cnt || ' วันทำงาน',
          'วันที่ ' || (select string_agg(public.thai_day(x), ', ' order by x) from unnest(v_dates) x)
          || ' — ตรวจสอบเหตุผลกับพนักงานก่อน และปรึกษาฝ่ายบุคคล/นักกฎหมายแรงงานก่อนดำเนินการใดๆ',
          '/attendance/team', 'absent:' || r.id || ':' || v_dates[1] || ':' || a);
      end loop;
      n_abs := n_abs + 1;
    end loop;

    -- OT รออนุมัติ (7 วันล่าสุด) สรุปวันละครั้งให้ผู้อนุมัติของคลัง
    for r in select w.id from public.warehouses w where w.is_active loop
      -- 0067: วันนี้แจ้งผู้อนุมัติของคลังนี้ครบทุกคนแล้ว ไม่ต้องคำนวณ OT ใหม่ทุก 15 นาที
      continue when not exists (
        select 1 from public.warehouse_approvers(r.id) w(uid)
        where not exists (select 1 from public.notifications n where n.dedup_key = 'ot:' || r.id || ':' || v_today || ':' || w.uid));
      select count(*) into v_cnt from public.ot_rows_core(
        (select coalesce(array_agg(p.id), '{}') from public.profiles p where p.warehouse_id = r.id and p.status = 'active'),
        greatest(v_today - 7, v_live), v_today - 1, p_now) o
      where o.approval in ('pending', 'changed');
      continue when v_cnt = 0;
      for a in select public.warehouse_approvers(r.id) loop
        perform public.notify(a, 'ot_pending', 'มี OT รออนุมัติ ' || v_cnt || ' รายการ', 'ช่วง 7 วันที่ผ่านมา', '/ot', 'ot:' || r.id || ':' || v_today || ':' || a);
      end loop;
      n_ot := n_ot + v_cnt;
    end loop;
  end if;

  return jsonb_build_object('missing_in', n_in, 'missing_out', n_out, 'auto_check_in', n_auto, 'absent_streak', n_abs, 'ot_pending', n_ot);
end $function$;

-- ========== 3) รับข้อมูลจาก Warehouse Ops ทุก 10 นาที: หาแจ้งเตือนเดิมโดยไม่อ่านทั้งตาราง ==========
create index if not exists notifications_ops_kind on public.notifications (kind) where kind in ('warning', 'mistake');
