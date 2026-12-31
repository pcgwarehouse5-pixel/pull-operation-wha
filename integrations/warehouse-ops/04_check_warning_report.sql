-- ตรวจการส่งรายงานใบเตือน (อ่านอย่างเดียว ไม่แก้อะไร ไม่แสดงชื่อพนักงานหรือรหัสลับ)
-- วิธีใช้: Supabase ของ Warehouse Ops → SQL Editor → New query → วางทั้งไฟล์ → Run
select "รายการ", "ผล" from (
  select 1 as n, 'ฟังก์ชันส่ง' as "รายการ", case when to_regprocedure('public.push_warning_report_to_workforce()') is null then 'ไม่มี' else 'มี' end as "ผล"
  union all select 2, 'ส่งทันทีเมื่อออกใบ', case when exists (select 1 from pg_trigger where tgname = 'trg_zz_warning_report_push') then 'มี' else 'ไม่มี' end
  union all select 3, 'ส่งทวนอัตโนมัติ', coalesce((select 'มี · ' || schedule || case when active then '' else ' · ปิดอยู่' end from cron.job where jobname = 'workforce-warning-report' limit 1), 'ไม่มี')
  union all select 4, 'ช่องเชื่อม WHA Workforce', (select case when count(*) = 1 then 'มี' else 'ไม่มี' end from public.workforce_link)
  union all select 5, 'ใบเตือนที่ใช้อยู่', (select count(*)::text || ' ใบ' from public.warning_letters where status <> 'cancelled')
  union all select 6, 'รอบส่งล่าสุด', coalesce((select d.status || ' · ' || to_char(d.start_time at time zone 'Asia/Bangkok', 'DD/MM HH24:MI') || ' · ' || left(coalesce(d.return_message, ''), 200)
      from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname = 'workforce-warning-report' order by d.start_time desc limit 1), 'ยังไม่เคยรัน')
  union all select 7, 'คำตอบที่ไม่สำเร็จ', coalesce((select string_agg(t, E'\n') from (
      select to_char(created at time zone 'Asia/Bangkok', 'DD/MM HH24:MI') || ' · ' || coalesce(status_code::text, '-') || ' · ' || left(coalesce(error_msg, content, ''), 200) as t
      from net._http_response where status_code is null or status_code >= 300 order by created desc limit 3) x), 'ไม่มี')
) r order by n;
