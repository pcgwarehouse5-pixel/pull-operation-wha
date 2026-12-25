-- =====================================================================
-- ส่ง "ความผิดพลาดพนักงาน" จาก Warehouse Ops ไป WHA Workforce แบบเรียลไทม์
--   วิธีใช้: เปิด Supabase ของแอป Warehouse Ops → SQL Editor → New query → วางทั้งไฟล์ → Run (รันซ้ำได้)
--   • บันทึก/แก้/ลบ รายการ → ส่งทันที (ภายในไม่กี่วินาที) + ส่งทวนทุก 10 นาที เผื่อเน็ตหลุด
--   • ส่งเฉพาะ: รหัสรายการ · รหัสพนักงาน · วันที่เกิดเหตุ · เลขคิว · สาเหตุ
--   • ไม่ส่ง: คนที่บันทึก/แก้ไข · ช่องรายละเอียด · ชื่อพนักงาน
--   • ส่งไม่สำเร็จ = การบันทึกใน Warehouse Ops ยังทำงานปกติ
--   • ไม่แก้ตารางหรือฟังก์ชันเดิม (เพิ่มของใหม่อย่างเดียว)
--   ยกเลิกการเชื่อม:
--     drop trigger if exists trg_mistakes_push_workforce on public.employee_mistakes;
--     select cron.unschedule('workforce-mistakes');
--     drop function if exists public.mistakes_push_workforce_trg(), public.push_mistakes_to_workforce(), public.workforce_send(text, jsonb);
--     drop table if exists public.workforce_link;
-- =====================================================================
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ปลายทาง + รหัสลับ (ไม่มีใครอ่านผ่านแอปได้)
create table if not exists public.workforce_link (
  id int primary key default 1 check (id = 1),
  base_url text not null,
  api_key text not null,
  token text not null,
  since date not null -- ส่งตั้งแต่วันที่เกิดเหตุนี้
);
alter table public.workforce_link enable row level security;
revoke all on public.workforce_link from public, anon, authenticated;
insert into public.workforce_link (id, base_url, api_key, token, since)
values (1, '__BASE_URL__', '__API_KEY__', '__TOKEN__', '__SINCE__')
on conflict (id) do update set base_url = excluded.base_url, api_key = excluded.api_key, token = excluded.token, since = excluded.since;

-- ช่องส่งกลาง: ข้อมูลชนิดอื่นใช้ต่อได้ (ส่งหลังบันทึกเสร็จ ไม่ทำให้หน้าจอช้า)
create or replace function public.workforce_send(p_fn text, p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.workforce_link;
begin
  select * into l from public.workforce_link where id = 1;
  if not found then return; end if;
  perform net.http_post(
    url := l.base_url || '/rest/v1/rpc/' || p_fn,
    body := p_body || jsonb_build_object('p_token', l.token, 'p_sent_at', clock_timestamp()),
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', l.api_key),
    timeout_milliseconds := 15000
  );
end $$;

-- ส่งภาพรวมทั้งหมดในช่วง (ปลายทางเทียบเอง ส่งซ้ำไม่เกิดรายการซ้ำ)
create or replace function public.push_mistakes_to_workforce() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from date;
  v_rows jsonb;
begin
  perform pg_advisory_xact_lock(570057); -- สองคนบันทึกพร้อมกัน: ส่งทีละชุด ไม่ให้ชุดเก่าทับชุดใหม่
  select greatest(l.since, (now() at time zone 'Asia/Bangkok')::date - 180) into v_from from public.workforce_link l where l.id = 1;
  if v_from is null then return; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'incident_date', m.incident_date, 'queue_no', m.queue_no, 'cause', m.cause,
           'code', coalesce(
             (select nullif(btrim(o.meta ->> 'employee_code'), '') from public.dropdown_options o
               where o.category_key = 'employee_name' and o.label = m.employee_name limit 1),
             (select p.employee_code from public.profiles p where p.id = m.checker_profile_id),
             substring(m.employee_name from '^([0-9]{4,})\s'))
         )), '[]'::jsonb)
    into v_rows
  from public.employee_mistakes m
  where m.incident_date >= v_from;
  perform public.workforce_send('ops_push_mistakes', jsonb_build_object('p_from', v_from, 'p_rows', v_rows));
end $$;

create or replace function public.mistakes_push_workforce_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.push_mistakes_to_workforce();
  exception when others then
    raise warning 'ส่งความผิดพลาดไป Workforce ไม่สำเร็จ: %', sqlerrm; -- รอบทวน 10 นาทีจะส่งให้
  end;
  return null;
end $$;

revoke execute on function public.workforce_send(text, jsonb), public.push_mistakes_to_workforce(), public.mistakes_push_workforce_trg() from public, anon, authenticated;

drop trigger if exists trg_mistakes_push_workforce on public.employee_mistakes;
create trigger trg_mistakes_push_workforce after insert or update or delete on public.employee_mistakes
  for each statement execute function public.mistakes_push_workforce_trg();

select cron.schedule('workforce-mistakes', '*/10 * * * *', 'select public.push_mistakes_to_workforce()');

-- ส่งครั้งแรกทันที แล้วตรวจผล (ควรได้ true ทั้ง 3 ช่อง)
select public.push_mistakes_to_workforce();
select exists (select 1 from pg_trigger where tgname = 'trg_mistakes_push_workforce') as "ส่งทันทีเมื่อบันทึก",
       exists (select 1 from cron.job where jobname = 'workforce-mistakes') as "ส่งทวนทุก 10 นาที",
       not has_table_privilege('authenticated', 'public.workforce_link', 'select') as "รหัสลับอ่านผ่านแอปไม่ได้";
