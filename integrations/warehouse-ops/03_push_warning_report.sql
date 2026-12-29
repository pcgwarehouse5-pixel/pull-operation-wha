-- =====================================================================
-- ส่ง "ใบเตือน" จาก Warehouse Ops ไป WHA Workforce เพื่อทำรายงานสรุปให้ HR (คลังไหน ใครโดนเรื่องอะไร กี่ใบ)
--   ต้องรัน 01_push_mistakes ก่อน (ใช้ช่องส่งและรหัสลับเดียวกัน — ไฟล์นี้จึงไม่มีรหัสลับ) และฝั่ง WHA Workforce ต้องมี 0066 แล้ว
--   วิธีใช้: เปิด Supabase ของแอป Warehouse Ops → SQL Editor → New query → วางทั้งไฟล์ → Run (รันซ้ำได้)
--   • ออกใบเตือน / เซ็นรับทราบ / ยกเลิก → ส่งทันที + ส่งทวนทุก 10 นาที เผื่อเน็ตหลุด
--   • ส่งใบที่ยังไม่ถูกยกเลิก ย้อนหลัง 2 ปี ทุกคน (ไม่ขึ้นกับว่าเปิดให้พนักงานดูใบเตือนในแอปแล้วหรือยัง)
--   • ส่งเฉพาะ: เลขที่ใบ · รหัสและชื่อพนักงาน · ระดับและครั้งที่ · เรื่อง (กฎคลังและข้อระเบียบ HR) · วันที่เกิดเหตุ/ออกใบ · เซ็นเมื่อไร
--   • ไม่ส่ง: ข้อเท็จจริงที่หัวหน้าเขียน · คนที่ออกใบ · คะแนน · ลายเซ็น
--   • ส่งไม่สำเร็จ = การออกใบเตือนยังทำงานปกติ · ไม่แก้ตารางหรือฟังก์ชันเดิม (เพิ่มของใหม่อย่างเดียว)
--   ยกเลิกการเชื่อม:
--     drop trigger if exists trg_zz_warning_report_push on public.warning_letters;
--     select cron.unschedule('workforce-warning-report');
--     drop function if exists public.warning_report_push_trg(), public.push_warning_report_to_workforce();
-- =====================================================================
do $$ begin
  if to_regclass('public.workforce_link') is null or to_regprocedure('public.workforce_send(text, jsonb)') is null then
    raise exception 'ยังไม่ได้รันไฟล์ 01_push_mistakes ก่อน';
  end if;
  if to_regclass('public.warning_letters') is null then
    raise exception 'ยังไม่ได้รัน 0110_warehouse_rules_warning_letters ของ Warehouse Ops ก่อน';
  end if;
end $$;

create or replace function public.push_warning_report_to_workforce() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rows jsonb;
begin
  perform pg_advisory_xact_lock(570066); -- สองคนกดพร้อมกัน: ส่งทีละชุด ไม่ให้ชุดเก่าทับชุดใหม่
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'code', l.employee_code, 'name', l.employee_name, 'letter_no', l.letter_no, 'level', l.level, 'level_no', l.level_no,
           'topic', l.rule_label, 'hr_code', l.hr_code, 'hr_detail', l.hr_detail,
           'incident_date', l.incident_date, 'issued_on', l.issued_on, 'acked_at', l.acked_at)), '[]'::jsonb)
    into v_rows
  from public.warning_letters l
  where l.status <> 'cancelled' and l.issued_on >= (now() at time zone 'Asia/Bangkok')::date - 731;
  perform public.workforce_send('ops_push_warning_report', jsonb_build_object('p_rows', v_rows));
end $$;

create or replace function public.warning_report_push_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.push_warning_report_to_workforce();
  exception when others then
    raise warning 'ส่งรายงานใบเตือนไป WHA Workforce ไม่สำเร็จ: %', sqlerrm; -- ห้ามขวางการออกใบเตือน
  end;
  return null;
end $$;
revoke execute on function public.push_warning_report_to_workforce(), public.warning_report_push_trg() from public, anon, authenticated;

drop trigger if exists trg_zz_warning_report_push on public.warning_letters;
create trigger trg_zz_warning_report_push after insert or update or delete on public.warning_letters
  for each statement execute function public.warning_report_push_trg();

select cron.schedule('workforce-warning-report', '3-59/10 * * * *', 'select public.push_warning_report_to_workforce()');

-- ส่งครั้งแรกทันที แล้วตรวจผล (สองช่องแรกควรเป็น true)
select public.push_warning_report_to_workforce();
select exists (select 1 from pg_trigger where tgname = 'trg_zz_warning_report_push') as "ส่งทันทีเมื่อออกใบเตือน",
       exists (select 1 from cron.job where jobname = 'workforce-warning-report') as "ส่งทวนอัตโนมัติ",
       (select count(*) from public.warning_letters l where l.status <> 'cancelled') as "ใบเตือนที่ใช้อยู่ (ใบ)";
