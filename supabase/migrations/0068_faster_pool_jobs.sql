-- 0068: รายชื่อจองคน (Pull) และงานเบื้องหลังทุก 15 นาทีเร็วขึ้น (ผู้ใช้ขอตรวจความหนักของระบบทั้งแอป 31 ธ.ค. 2026)
-- ผลลัพธ์เหมือนเดิมทุกแถว เปลี่ยนเฉพาะวิธีอ่านข้อมูล · ไม่แก้และไม่ลบข้อมูล · สิทธิ์เรียกฟังก์ชันเหมือนเดิม
-- ย้อนกลับ: scripts/rollback/0068_faster_pool_jobs_down.sql

-- ========== 1) กะเช้า/กะดึกของรหัสกะ ==========
CREATE OR REPLACE FUNCTION public.pull_shift_of(p_code text, p_date date)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when m.start_min between coalesce((select (z.value #>> '{}')::numeric from public.app_settings z where z.key = 'pull.morning_from_hour'
                                     and z.effective_from <= coalesce(p_date, (now() at time zone 'Asia/Bangkok')::date) order by z.effective_from desc limit 1), 6) * 60
                         and coalesce((select (z.value #>> '{}')::numeric from public.app_settings z where z.key = 'pull.morning_to_hour'
                                     and z.effective_from <= coalesce(p_date, (now() at time zone 'Asia/Bangkok')::date) order by z.effective_from desc limit 1), 13) * 60 + 59 then 'morning'
    else 'night' end
  from public.shift_minutes(p_code) m
  where m.start_min is not null
$function$;

-- ========== 2) รายชื่อคนที่จองได้ ==========
CREATE OR REPLACE FUNCTION public.pull_pool(p_to_wh uuid, p_date date, p_shift text)
 RETURNS TABLE(user_id uuid, employee_code text, name text, nickname text, emp_position text, warehouse_id uuid, warehouse_code text, shift_code text, start_min integer, status text, reason text, skills text[], booking_id uuid, booked_to uuid, booked_to_code text, booked_skill text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.can_view_pull_warehouse(p_to_wh) then
    raise exception 'ไม่มีสิทธิ์ดูคลังกลางของคลังนี้';
  end if;
  if not public.unit_has_module(p_to_wh, 'pull') then
    raise exception 'คลังนี้ไม่ได้ใช้ระบบดึงคน';
  end if;
  if p_shift is null or p_shift not in ('morning', 'night') then
    raise exception 'กรุณาเลือกกะ';
  end if;
  return query
  with codes as materialized (
    -- 0068: เวลาเข้า/กะเช้า-ดึกของรหัสกะ คิดครั้งเดียวต่อรหัส (เดิมคิดซ้ำทุกคน คนละ 1-3 ครั้ง)
    select c.code, x.start_min, public.pull_shift_of(c.code, p_date) as sh
    from (select distinct ss.shift_code as code from public.shift_schedules ss where ss.work_date = p_date) c
    left join lateral public.shift_minutes(c.code) x on true
  )
  select p.id, p.employee_code, btrim(p.first_name_th || ' ' || coalesce(p.last_name_th, '')), p.nickname, p.position,
         p.warehouse_id, w.code, s.shift_code, m.start_min,
         case
           when b.id is not null and b.shift = p_shift and b.to_warehouse_id = p_to_wh then 'booked_here'
           when b.id is not null and b.shift = p_shift then 'busy'
           when b.id is not null then 'unavailable'
           when lv.on_leave then 'unavailable'
           when s.shift_code is null or m.start_min is null or m.sh is distinct from p_shift then 'unavailable'
           else 'ready'
         end,
         case
           when b.id is not null and b.shift = p_shift and b.to_warehouse_id = p_to_wh then 'จองเข้าคลังนี้แล้ว'
           when b.id is not null and b.shift = p_shift then 'ถูกจองโดย ' || bw.code
           when b.id is not null then 'จอง' || case when b.shift = 'morning' then 'กะเช้า' else 'กะดึก' end || 'แล้ว · ' || bw.code
           when lv.on_leave then 'ลา'
           when s.shift_code is null then 'ไม่มีกะในวันนี้'
           when m.start_min is null then 'วันหยุด (' || s.shift_code || ')'
           when m.sh is distinct from p_shift then
             case when p_shift = 'morning' then 'เข้ากะดึก' else 'เข้ากะเช้า' end
         end,
         coalesce(sk.names, '{}'),
         b.id, b.to_warehouse_id, bw.code, b.skill_name
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id and w.is_active
    and w.unit_id = (select tw.unit_id from public.warehouses tw where tw.id = p_to_wh)
  left join public.shift_schedules s on s.user_id = p.id and s.work_date = p_date
  left join codes m on m.code = s.shift_code
  left join lateral (
    select exists (
      select 1 from public.leave_requests l
      where l.user_id = p.id and p_date between l.start_date and l.end_date and l.status in ('pending', 'approved', 'cancel_requested')
    ) as on_leave
  ) lv on true
  left join public.pull_bookings b on b.user_id = p.id and b.work_date = p_date and b.status = 'booked'
  left join public.warehouses bw on bw.id = b.to_warehouse_id
  left join lateral (
    select array_agg(distinct k.name order by k.name) as names
    from public.employee_skills es join public.skills k on k.id = es.skill_id
    where es.user_id = p.id
  ) sk on true
  where p.status = 'active' and p.role in ('employee', 'supervisor')
  order by w.code, m.start_min nulls last, p.employee_code;
end $function$;

-- ========== 3) งานเบื้องหลัง: ขาดงานติดต่อกัน ==========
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
  v_work text[]; -- 0068: รหัสกะที่เป็นวันทำงาน (มีเวลาเข้า)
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
    -- 0068: หารหัสกะวันทำงานครั้งเดียว (เดิมถามเวลาของรหัสกะซ้ำทุกคนทุกวันย้อนหลัง 60 วัน ทุก 15 นาที)
    select coalesce(array_agg(o.value), '{}') into v_work
    from (select distinct x.value from public.dropdown_options x where x.category = 'shift_type') o, public.shift_minutes(o.value) m
    where m.start_min is not null;
    for r in select p.id, p.warehouse_id from public.profiles p where p.status = 'active' and p.warehouse_id is not null loop
      select array_agg(d order by d desc), count(*) into v_dates, v_cnt from (
        select s.work_date as d from public.shift_schedules s
        where s.user_id = r.id and s.work_date < v_today and s.work_date >= v_today - 60 and s.shift_code = any (v_work)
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
