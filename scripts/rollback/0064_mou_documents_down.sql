-- ย้อนกลับ 0064 (เอกสาร MOU + สิทธิ์ HR) · วันหมดอายุที่กรอกไว้จะหาย: สำรองด้วย node scripts/backup-db.mjs ก่อนทุกครั้ง
-- ต้องถอด 0066 ก่อน (scripts/rollback/0066_hr_register_warnings_down.sql) เพราะ 0066 ใช้สิทธิ์ HR จากไฟล์นี้
create or replace function public.run_jobs() returns jsonb
language sql security definer set search_path = '' as $$
  select public.run_jobs_at(now());
$$;
drop function public.mou_doc_jobs_at(timestamptz), public.reply_my_mou_doc(text, text), public.reply_my_mou_doc_at(uuid, text, text, timestamptz),
  public.hr_for(uuid), public.my_mou_docs(boolean), public.my_mou_docs_at(uuid, boolean, timestamptz), public.save_mou_docs(uuid, jsonb),
  public.mou_doc_report(), public.mou_doc_rows_at(timestamptz), public.mou_doc_stage(text, integer, date), public.set_hr_access(uuid, boolean, boolean);
drop table public.mou_documents, public.hr_users;
drop function public.mou_doc_user_ids(), public.is_hr(), public.mou_doc_name(text), public.mou_doc_left_text(integer), public.bkk_date(timestamptz);
delete from public.notifications where kind in ('mou_doc', 'mou_doc_reply', 'mou_doc_summary');
delete from public.app_settings where key like 'mou\_docs.%';
delete from app_private.sync_state where topic = 'mou_docs';
delete from app_private.migrations where name = '0064_mou_documents.sql';
