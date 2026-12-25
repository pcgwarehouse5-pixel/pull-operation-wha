-- =====================================================================
-- ส่ง "คะแนนทีมโหลด" จาก Warehouse Ops ไป WHA Workforce แบบเรียลไทม์
--   ต้องรัน 01_push_mistakes ก่อน (ใช้ช่องส่งและรหัสลับเดียวกัน — ไฟล์นี้จึงไม่มีรหัสลับ)
--   วิธีใช้: เปิด Supabase ของแอป Warehouse Ops → SQL Editor → New query → วางทั้งไฟล์ → Run (รันซ้ำได้)
--   • กดโหลดจบ / แก้ / ลบงานที่โหลดจบแล้ว → ส่งคะแนนของวันนั้นทันที
--   • ปิด / เปิดใหม่ / แก้ผลเคส Complaint ที่เกิดจากคลัง → ส่งคะแนนของวันที่โหลดตู้นั้นใหม่ทันที
--   • แก้เกณฑ์คะแนน หรือคะแนนที่หัก → ส่งใหม่ทั้งช่วง (คะแนนมีผลย้อนหลังตามกติกาเดิม)
--   • ส่งทวน 3 วันล่าสุดทุก 10 นาที และทั้งช่วง (เดือนก่อน + เดือนนี้) วันละครั้ง เผื่อเน็ตหลุด
--   กติกาคะแนน = ของเดิมใน Dashboard 9 และ 10 (lib/loading-score.ts) ไม่ได้ตั้งใหม่
--     คะแนนต่อตู้ = ประเภทการโหลด + ประเภทรถ/ตู้ + โบนัส RDC (เฉพาะเรียงมือล้วน) · เฉพาะตู้ที่โหลดจบ
--     หัก Complaint (0099): เคสปิดแล้ว + เกิดจากคลัง + ติ๊กหักคะแนนทีมโหลด · ตู้ละครั้งเดียว · ตู้ที่โหลดตั้งแต่วันที่เริ่ม
--       ค่าที่หักและวันที่เริ่มอ่านจาก app_settings ทุกครั้ง · หัวหน้าหารกัน ลูกทีมหักคนละเต็มจำนวน · คะแนนสุทธิติดลบได้
--     หัวหน้าทีมโหลด: บัญชีบทบาทหัวหน้าทีมโหลดที่ร่วมโหลด หารคะแนนและจำนวนตู้เท่ากัน
--     พนักงานทีมโหลด: ทุกชื่อในทีม PCG ของตู้นั้น ได้คะแนนเต็ม + 1 ตู้
--   ส่งเฉพาะ: วันที่ · รหัสพนักงาน · ชื่อ · คะแนนสุทธิ · จำนวนตู้ · คะแนนที่หักและจำนวนตู้ที่โดน (ไม่ส่งเลขเคสชื่อลูกค้า ทะเบียนรถ หรือรายละเอียดงาน)
--   ส่งไม่สำเร็จ = การบันทึกงานโหลดยังทำงานปกติ · ไม่แก้ตารางหรือฟังก์ชันเดิม (เพิ่มของใหม่อย่างเดียว)
--   ยกเลิกการเชื่อม:
--     drop trigger if exists trg_zz_push_scores_ins on public.loading_jobs;
--     drop trigger if exists trg_zz_push_scores_upd on public.loading_jobs;
--     drop trigger if exists trg_zz_push_scores_del on public.loading_jobs;
--     drop trigger if exists trg_zz_push_scores_all on public.loading_scores;
--     drop trigger if exists trg_zz_push_scores_cmp_ins on public.complaints; drop trigger if exists trg_zz_push_scores_cmp_upd on public.complaints;
--     drop trigger if exists trg_zz_push_scores_cmp_del on public.complaints; drop trigger if exists trg_zz_push_scores_rule on public.app_settings;
--     select cron.unschedule('workforce-loading-recent'); select cron.unschedule('workforce-loading-full');
--     drop function if exists public.push_scores_ins_trg(), public.push_scores_upd_trg(), public.push_scores_del_trg(), public.push_scores_all_trg(), public.push_scores_cmp_trg(),
--       public.push_loading_scores_between(timestamptz, timestamptz), public.push_loading_scores_full(), public.push_loading_scores_to_workforce(date, date),
--       public.workforce_loading_scores(date, date);
-- =====================================================================
do $$ begin
  if to_regclass('public.workforce_link') is null or to_regprocedure('public.workforce_send(text, jsonb)') is null then
    raise exception 'ยังไม่ได้รันไฟล์ 01_push_mistakes ก่อน';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'complaints' and column_name = 'score_deduct') then
    raise exception 'ยังไม่ได้รัน 0099_loading_complaint_penalty ของ Warehouse Ops ก่อน';
  end if;
end $$;

-- ---------- คะแนนรายวันต่อคน ----------
drop function if exists public.workforce_loading_scores(date, date); -- รุ่นก่อนไม่มีช่องหักคะแนน
create function public.workforce_loading_scores(p_from date, p_to date)
returns table (work_date date, kind text, code text, name text, score numeric, units numeric, penalty numeric, penalty_units int)
language sql stable security definer set search_path = '' as $$
  with rule as ( -- ค่าไม่ครบหรือผิดรูปแบบ = ไม่หัก (เหมือน parsePenalty)
    select max(case when s.key = 'loading_complaint_penalty' and s.value ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' then s.value::numeric end) as points,
           max(case when s.key = 'loading_complaint_penalty_from' and s.value ~ '^\d{4}-\d{2}-\d{2}$' then s.value end) as from_day
    from public.app_settings s where s.key in ('loading_complaint_penalty', 'loading_complaint_penalty_from')
  ), opt as (
    select distinct on (o.category_key, lower(btrim(o.label))) o.category_key, lower(btrim(o.label)) as label, o.score
    from public.loading_score_options_v o
    order by o.category_key, lower(btrim(o.label)), o.sort_order desc, o.label desc
  ), rdc as (
    select distinct on (lower(btrim(b.label))) lower(btrim(b.label)) as label, b.bonus
    from public.loading_rdc_bonus_v b
    order by lower(btrim(b.label)), b.sort_order desc
  ), job as (
    select j.id, j.job_name, j.load_type, j.vehicle_type, j.load_company, j.team_members,
           (select s.work_date from public.loading_work_shift(j.load_start_at) s) as work_date
    from public.loading_jobs j
    where j.load_end_at is not null
      and j.load_start_at >= p_from::timestamp at time zone 'Asia/Bangkok'
      and j.load_start_at < (p_to + 2)::timestamp at time zone 'Asia/Bangkok'
  ), pts as (
    select j.id, j.work_date, j.load_company, j.team_members,
           coalesce(t.score, 0) + coalesce(v.score, 0)
           + case when j.load_type ~ 'เรียงมือ' and j.load_type !~ '(สายรัด|รัดสาย|เครื่องพัน|พันฟิล์ม)' then coalesce(
               (select r.bonus from public.dropdown_options d join rdc r on r.label = lower(btrim(d.label)) where d.id = public.job_rdc_id(j.job_name)), 0) else 0 end as pts,
           case when j.work_date::text >= rule.from_day and exists (
               select 1 from public.complaints c where c.job_id = j.id and c.status = 'closed' and c.warehouse_fault and c.score_deduct)
             then coalesce(rule.points, 0) else 0 end as cut
    from job j cross join rule
    left join opt t on t.category_key = 'loading_type' and t.label = lower(btrim(j.load_type))
    left join opt v on v.category_key = 'lr_vehicle_type' and v.label = lower(btrim(j.vehicle_type))
    where j.work_date between p_from and p_to
  ), lead as (
    select x.work_date, x.pts, x.cut, p.employee_code, p.full_name, count(*) over (partition by x.id) as n
    from pts x
    join public.loading_job_leads l on l.job_id = x.id
    join public.profiles p on p.id = l.lead_id
    join public.roles r on r.id = p.role_id and r.code = 'loading_lead'
  ), crew as (
    select distinct x.id, x.work_date, x.pts, x.cut, btrim(m.label) as label
    from pts x cross join lateral unnest(x.team_members) as m(label)
    where btrim(coalesce(x.load_company, '')) ~* '^PCG' and btrim(coalesce(m.label, '')) <> ''
  )
  select l.work_date, 'lead', coalesce(l.employee_code, ''), coalesce(l.full_name, ''), round(sum((l.pts - l.cut) / l.n), 3), round(sum(1.0 / l.n), 3),
         round(sum(l.cut / l.n), 3), (count(*) filter (where l.cut > 0))::int
  from lead l group by 1, 3, 4
  union all
  select c.work_date, 'crew', coalesce(substring(c.label from '^([0-9]{4,})\s'), ''), btrim(regexp_replace(c.label, '^[0-9]{4,}\s+', '')), round(sum(c.pts - c.cut), 3), count(*)::numeric,
         round(sum(c.cut), 3), (count(*) filter (where c.cut > 0))::int
  from crew c group by 1, 3, 4;
$$;

-- ---------- ส่ง (ปลายทางแทนที่ทั้งช่วงวัน ส่งซ้ำไม่เกิดรายการซ้ำ) ----------
create or replace function public.push_loading_scores_to_workforce(p_from date, p_to date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from date;
  v_rows jsonb;
begin
  perform pg_advisory_xact_lock(570058); -- สองคนกดพร้อมกัน: ส่งทีละชุด ไม่ให้ชุดเก่าทับชุดใหม่
  select greatest(p_from, l.since) into v_from from public.workforce_link l where l.id = 1;
  if v_from is null or p_to < v_from then return; end if;
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into v_rows from public.workforce_loading_scores(v_from, p_to) s;
  perform public.workforce_send('ops_push_loading_scores', jsonb_build_object('p_from', v_from, 'p_to', p_to, 'p_rows', v_rows));
end $$;

-- ทั้งช่วง = ตั้งแต่ต้นเดือนก่อนถึงวันนี้
create or replace function public.push_loading_scores_full() returns void
language sql security definer set search_path = '' as $$
  select public.push_loading_scores_to_workforce(
    (date_trunc('month', now() at time zone 'Asia/Bangkok') - interval '1 month')::date, (now() at time zone 'Asia/Bangkok')::date);
$$;

-- ส่งเฉพาะวันที่ถูกกระทบ · ผิดพลาดแค่ไหนก็ไม่ขวางการบันทึกงานโหลด
create or replace function public.push_loading_scores_between(p_min timestamptz, p_max timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_min is null then return; end if;
  perform public.push_loading_scores_to_workforce(
    (select s.work_date from public.loading_work_shift(p_min) s), (select s.work_date from public.loading_work_shift(p_max) s));
exception when others then
  raise warning 'ส่งคะแนนทีมโหลดไป Workforce ไม่สำเร็จ: %', sqlerrm; -- รอบทวนจะส่งให้
end $$;

create or replace function public.push_scores_ins_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_loading_scores_between(min(n.load_start_at), max(n.load_start_at)) from new_rows n where n.load_end_at is not null;
  return null;
end $$;
create or replace function public.push_scores_upd_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_loading_scores_between(min(x.at), max(x.at)) from (
    select n.load_start_at as at from new_rows n where n.load_end_at is not null
    union all
    select o.load_start_at from old_rows o where o.load_end_at is not null) x;
  return null;
end $$;
create or replace function public.push_scores_del_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_loading_scores_between(min(o.load_start_at), max(o.load_start_at)) from old_rows o where o.load_end_at is not null;
  return null;
end $$;
create or replace function public.push_scores_all_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.push_loading_scores_full();
  exception when others then
    raise warning 'ส่งคะแนนทีมโหลดไป Workforce ไม่สำเร็จ: %', sqlerrm;
  end;
  return null;
end $$;

-- เคส Complaint: ส่งเฉพาะวันที่โหลดของตู้นั้น (ผูกตู้ใหม่ = ส่งทั้งตู้เดิมและตู้ใหม่)
create or replace function public.push_scores_cmp_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  begin
    for r in select distinct j.load_start_at as at from public.loading_jobs j
             where j.load_end_at is not null and j.id in (case when tg_op <> 'INSERT' then old.job_id end, case when tg_op <> 'DELETE' then new.job_id end)
    loop
      perform public.push_loading_scores_between(r.at, r.at);
    end loop;
  exception when others then
    raise warning 'ส่งคะแนนทีมโหลดไป Workforce ไม่สำเร็จ: %', sqlerrm; -- ห้ามขวางการปิดเคส
  end;
  return null;
end $$;

revoke execute on function public.workforce_loading_scores(date, date), public.push_loading_scores_to_workforce(date, date), public.push_loading_scores_full(),
  public.push_loading_scores_between(timestamptz, timestamptz), public.push_scores_ins_trg(), public.push_scores_upd_trg(), public.push_scores_del_trg(), public.push_scores_all_trg(), public.push_scores_cmp_trg()
  from public, anon, authenticated;

-- ทำงานหลังระบบบันทึกผู้ได้คะแนนเสร็จแล้ว (trigger ระดับคำสั่ง ทำงานหลังระดับแถวเสมอ)
drop trigger if exists trg_zz_push_scores_ins on public.loading_jobs;
create trigger trg_zz_push_scores_ins after insert on public.loading_jobs
  referencing new table as new_rows for each statement execute function public.push_scores_ins_trg();
drop trigger if exists trg_zz_push_scores_upd on public.loading_jobs;
create trigger trg_zz_push_scores_upd after update on public.loading_jobs
  referencing old table as old_rows new table as new_rows for each statement execute function public.push_scores_upd_trg();
drop trigger if exists trg_zz_push_scores_del on public.loading_jobs;
create trigger trg_zz_push_scores_del after delete on public.loading_jobs
  referencing old table as old_rows for each statement execute function public.push_scores_del_trg();
drop trigger if exists trg_zz_push_scores_all on public.loading_scores;
create trigger trg_zz_push_scores_all after insert or update or delete on public.loading_scores
  for each statement execute function public.push_scores_all_trg();

drop trigger if exists trg_zz_push_scores_cmp_ins on public.complaints;
create trigger trg_zz_push_scores_cmp_ins after insert on public.complaints
  for each row when (new.status = 'closed' and new.warehouse_fault) execute function public.push_scores_cmp_trg();
drop trigger if exists trg_zz_push_scores_cmp_upd on public.complaints;
create trigger trg_zz_push_scores_cmp_upd after update on public.complaints
  for each row when ((old.status = 'closed' or new.status = 'closed')
    and (old.status, old.warehouse_fault, old.score_deduct, old.job_id) is distinct from (new.status, new.warehouse_fault, new.score_deduct, new.job_id))
  execute function public.push_scores_cmp_trg();
drop trigger if exists trg_zz_push_scores_cmp_del on public.complaints;
create trigger trg_zz_push_scores_cmp_del after delete on public.complaints
  for each row when (old.status = 'closed' and old.warehouse_fault) execute function public.push_scores_cmp_trg();
drop trigger if exists trg_zz_push_scores_rule on public.app_settings;
create trigger trg_zz_push_scores_rule after update on public.app_settings
  for each row when (new.key in ('loading_complaint_penalty', 'loading_complaint_penalty_from') and old.value is distinct from new.value)
  execute function public.push_scores_all_trg();

select cron.schedule('workforce-loading-recent', '5-59/10 * * * *',
  $c$select public.push_loading_scores_to_workforce((now() at time zone 'Asia/Bangkok')::date - 2, (now() at time zone 'Asia/Bangkok')::date)$c$);
select cron.schedule('workforce-loading-full', '40 19 * * *', 'select public.push_loading_scores_full()'); -- 02:40 น. เวลาไทย

-- ส่งครั้งแรกทันที แล้วตรวจผล (ช่องแรกและช่องที่สองควรเป็น true)
select public.push_loading_scores_full();
select (select count(*) = 8 from pg_trigger where tgname like 'trg_zz_push_scores_%') as "ส่งทันทีเมื่อโหลดจบหรือปิดเคส",
       (select count(*) = 2 from cron.job where jobname like 'workforce-loading-%') as "ส่งทวนอัตโนมัติ",
       (select count(distinct (kind, code, name)) filter (where kind = 'lead') from public.workforce_loading_scores(date_trunc('month', now() at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date)) as "หัวหน้าทีมโหลดเดือนนี้ (คน)",
       (select count(distinct (kind, code, name)) filter (where kind = 'crew') from public.workforce_loading_scores(date_trunc('month', now() at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date)) as "พนักงานทีมโหลดเดือนนี้ (คน)";
