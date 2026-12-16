-- =====================================================================
-- 0050 อัตราชั่วโมงปกติของการทำงานวันหยุด แยก "วันนักขัตฤกษ์" กับ "วันหยุดประจำสัปดาห์"
--   ผู้ใช้ขอ 16 ธ.ค. 2569: คนงานรายวัน ทำงานวันนักขัตฤกษ์ 8 ชม.แรก = 1 แรง · วันหยุดประจำสัปดาห์ (OFF) 8 ชม.แรก = 2 แรง
--   (สอดคล้อง พ.ร.บ.คุ้มครองแรงงาน ม.56 และ ม.62: ลูกจ้างรายวันได้ค่าจ้างวันนักขัตฤกษ์ แต่ไม่ได้ค่าจ้างวันหยุดประจำสัปดาห์
--    · ควรตรวจกับกรมสวัสดิการและคุ้มครองแรงงานอีกครั้ง)
--   1) ot_rows_core: วัน HOL ใช้ ot.rates -> <ประเภท>.holiday_normal_hol ถ้ามี (ไม่มี = holiday_normal เดิม ทุกประเภทเหมือนเดิม)
--      เนื้อฟังก์ชันคัดลอกจากฐานข้อมูลจริง (ตรงกับ 0039) เปลี่ยนเฉพาะบรรทัดอัตรา v_nr
--   2) ค่าตั้งค่า ot.rates แถวใหม่ เริ่มใช้ 1 ธ.ค. 2569: คนงานรายวัน holiday_normal_hol = 1 (ค่าอื่นเหมือนแถวล่าสุด)
--      แก้ได้ที่ ตั้งค่า → กฎและอัตรา → อัตรา OT (ช่อง "ทำงานวันนักขัตฤกษ์")
--   ผลกับข้อมูลเดิม: OT วันนักขัตฤกษ์ของคนงานรายวันตั้งแต่ 1 ธ.ค. ที่อนุมัติไว้ที่ 2 เท่า จะขึ้น "มีการเปลี่ยนแปลง" ให้อนุมัติใหม่
--   ย้อนกลับ: ลบแถว ot.rates วันที่ 2026-12-01 (หรือแก้ holiday_normal_hol เป็น 2) · ฟังก์ชันไม่ต้องย้อน (ไม่ตั้งค่า = เหมือนเดิม)
-- =====================================================================

create or replace function public.ot_rows_core(p_users uuid[], p_from date, p_to date, p_now timestamp with time zone)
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
    v_min := public.ot_min_minutes(v_type, r.work_date);
    v_step := public.setting_num('ot.round_minutes', r.work_date, 30);
    v_cap := public.setting_num('ot.max_hours_per_day', r.work_date, 16);
    v_nh := 0; v_oh := 0; v_nr := null; v_or := null;

    if v_day = 'normal' then
      v_oh := public.ot_round(extract(epoch from r.last_out - r.shift_end) / 60, v_min, v_step, v_cap);
      v_or := public.ot_rate(v_type, r.work_date, 'workday');
    else
      v_brk := public.setting_num('ot.break_minutes', r.work_date, 60);
      v_brk_after := public.setting_num('ot.break_after_minutes', r.work_date, 480);
      v_hol_h := public.setting_num('ot.holiday_normal_hours', r.work_date, 8);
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
        case when v_day = 'HOL' then public.ot_rate(v_type, r.work_date, 'holiday_normal_hol') end,
        public.ot_rate(v_type, r.work_date, 'holiday_normal'));
      v_or := public.ot_rate(v_type, r.work_date, 'holiday_ot');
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


revoke execute on function public.ot_rows_core(uuid[], date, date, timestamptz) from public, anon, authenticated;

insert into public.app_settings (key, effective_from, value, note)
select 'ot.rates', date '2026-12-01',
       jsonb_set(s.value, '{daily_worker,holiday_normal_hol}', '1'::jsonb, true),
       'คนงานรายวัน: ทำงานวันนักขัตฤกษ์ 8 ชม.แรก 1 เท่า · วันหยุดประจำสัปดาห์ 2 เท่า (ม.56, ม.62 · ตรวจกับกฎหมายล่าสุดก่อนใช้)'
from public.app_settings s
where s.key = 'ot.rates' and s.effective_from <= date '2026-12-01'
order by s.effective_from desc
limit 1
on conflict do nothing;
