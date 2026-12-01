-- =====================================================================
-- 0043 (ผู้ใช้ขอ 1 ธ.ค. 2569): มอบหมายงาน ECOM ในตารางกะคลัง 5
--   หัวหน้ากดปุ่ม "มอบหมายงาน ECOM" แล้วแตะช่องกะ → ช่องเปลี่ยนสี + หมายเหตุ เช่น "เติมงาน ECOM"
--   RT และ OP = เติมงาน ECOM · Checker Receive / Checker Dispatch (คุมรับคุมจ่าย) = เช็คงาน ECOM
--   พนักงานเห็นของตัวเองเมื่อเดือนนั้นประกาศแล้ว และได้กระดิ่งแจ้งเมื่อมอบหมาย/ยกเลิก
--   ไม่กระทบการคิดชั่วโมง/OT (แยกจาก shift_schedules) · เปลี่ยนช่องเป็นวันหยุดหรือลบกะ = ยกเลิก ECOM ของช่องนั้นเอง
-- ถอดกลับ: drop trigger schedule_months_ecom on public.schedule_months; drop trigger shift_schedules_ecom on public.shift_schedules;
--          drop function public.set_shift_ecom(uuid, jsonb); drop function public.shift_ecom_cleanup(); drop function public.shift_ecom_published();
--          drop function public.ecom_task(uuid); drop function public.csv_has(text, text); drop table public.shift_ecom;
--          delete from public.app_settings where key = 'shifts.ecom';
-- =====================================================================

insert into public.app_settings (key, effective_from, value, note) values
  ('shifts.ecom', '2000-01-01',
   '{"warehouses": "WH5", "fill": "RT, OP", "fill_text": "เติมงาน ECOM", "check": "Checker Receive, Checker Dispatch", "check_text": "เช็คงาน ECOM"}',
   'มอบหมายงาน ECOM ในตารางกะ (คลัง ตำแหน่ง และข้อความ)')
on conflict do nothing;

create table public.shift_ecom (
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  task text not null check (char_length(task) between 1 and 60),
  assigned_by uuid default auth.uid(),
  assigned_at timestamptz not null default now(),
  primary key (user_id, work_date)
);
create index shift_ecom_date_idx on public.shift_ecom (work_date);
create trigger shift_ecom_audit after insert or update or delete on public.shift_ecom
  for each row execute function public.audit_row();

alter table public.shift_ecom enable row level security;
revoke all on public.shift_ecom from anon;
revoke insert, update, delete, truncate on public.shift_ecom from authenticated;
-- เห็น: ผู้จัดการ / หัวหน้างาน-แอดมินของคลัง / เจ้าตัวในเดือนที่ประกาศแล้ว (เหมือนตารางกะ)
create policy shift_ecom_read on public.shift_ecom for select to authenticated using (
  (select public.is_global_role())
  or user_id in (select public.supervised_user_ids())
  or (user_id, date_trunc('month', work_date)::date) in (select v.user_id, v.month from public.schedule_visible_months() v)
);
create policy unit_fence on public.shift_ecom as restrictive for all to authenticated
  using (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()))
  with check (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()));

-- ค่าอยู่ในรายการคั่นด้วยจุลภาคไหม
create function public.csv_has(p_list text, p_value text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(string_to_array(coalesce(p_list, ''), ',')) x where btrim(x) <> '' and btrim(x) = btrim(p_value))
$$;

-- งาน ECOM ของพนักงานคนนี้ตามคลังและตำแหน่ง (null = มอบหมายไม่ได้)
create function public.ecom_task(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not public.csv_has(s.v ->> 'warehouses', w.code) then null
    when public.csv_has(s.v ->> 'fill', p.position) then left(nullif(btrim(s.v ->> 'fill_text'), ''), 60)
    when public.csv_has(s.v ->> 'check', p.position) then left(nullif(btrim(s.v ->> 'check_text'), ''), 60)
  end
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id
  cross join (select public.setting('shifts.ecom') as v) s
  where p.id = p_user and p.status = 'active'
$$;

-- มอบหมาย/ยกเลิกหลายช่องพร้อมกัน · p_rows = [{user_id, work_date, on}] · คืนจำนวนช่องที่เปลี่ยนจริง
create function public.set_shift_ecom(p_wh uuid, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_task text;
  v_changed jsonb := '[]';
  v_old text;
begin
  if (select auth.uid()) is null or not public.can_supervise_warehouse(p_wh) then
    raise exception 'ไม่มีสิทธิ์มอบหมายงานในคลังนี้';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'ข้อมูลไม่ถูกต้อง (ครั้งละไม่เกิน 1,000 ช่อง)';
  end if;
  for r in
    select distinct on (x.user_id, x.work_date) x.user_id, x.work_date, coalesce(x."on", false) as is_on, p.first_name_th, p.warehouse_id
    from jsonb_to_recordset(p_rows) as x(user_id uuid, work_date date, "on" boolean)
    left join public.profiles p on p.id = x.user_id
    order by x.user_id, x.work_date
  loop
    if r.first_name_th is null or r.work_date is null or r.warehouse_id is distinct from p_wh then
      raise exception 'มีพนักงานที่ไม่ได้อยู่ในคลังนี้ หรือวันที่ไม่ถูกต้อง';
    end if;
    if not public.can_edit_schedule(r.user_id) then
      raise exception 'ไม่มีสิทธิ์มอบหมายงานของ %', r.first_name_th;
    end if;
    if r.work_date < public.pull_today() then
      raise exception 'วันที่ผ่านไปแล้ว แก้งาน ECOM ไม่ได้';
    end if;
    select e.task into v_old from public.shift_ecom e where e.user_id = r.user_id and e.work_date = r.work_date;
    if r.is_on then
      v_task := public.ecom_task(r.user_id);
      if v_task is null then
        raise exception '% ไม่ได้อยู่ในคลัง/ตำแหน่งที่มอบหมายงาน ECOM ได้', r.first_name_th;
      end if;
      if not exists (
        select 1 from public.shift_schedules s, public.shift_minutes(s.shift_code) m
        where s.user_id = r.user_id and s.work_date = r.work_date and m.start_min is not null
      ) then
        raise exception '% วันที่ % ไม่มีกะทำงาน มอบหมายงาน ECOM ไม่ได้', r.first_name_th, public.thai_day(r.work_date);
      end if;
      continue when v_old is not distinct from v_task;
      insert into public.shift_ecom (user_id, work_date, task) values (r.user_id, r.work_date, v_task)
      on conflict (user_id, work_date) do update set task = excluded.task, assigned_by = auth.uid(), assigned_at = now();
      v_changed := v_changed || jsonb_build_array(jsonb_build_object('u', r.user_id, 'd', r.work_date, 't', v_task));
    else
      continue when v_old is null;
      delete from public.shift_ecom where user_id = r.user_id and work_date = r.work_date;
      v_changed := v_changed || jsonb_build_array(jsonb_build_object('u', r.user_id, 'd', r.work_date));
    end if;
  end loop;

  -- กระดิ่งแจ้งพนักงาน: รวมเป็นข้อความเดียวต่อการบันทึก เฉพาะเดือนที่ประกาศแล้ว
  for r in
    select c.u, c.t, string_agg(public.thai_day(c.d), ', ' order by c.d) as days
    from jsonb_to_recordset(v_changed) as c(u uuid, d date, t text)
    where public.is_published_for(c.u, c.d)
    group by c.u, c.t
  loop
    perform public.notify(r.u, case when r.t is null then 'ecom_off' else 'ecom' end,
      case when r.t is null then 'ยกเลิกงาน ECOM' else 'หัวหน้ามอบหมาย: ' || r.t end,
      'วันที่ ' || r.days, '/my-shifts');
  end loop;
  return jsonb_array_length(v_changed);
end $$;

-- เปลี่ยนกะเป็นวันหยุด หรือลบกะ → ยกเลิกงาน ECOM ของช่องนั้น (วันที่ยังไม่ผ่าน) และแจ้งพนักงาน
create function public.shift_ecom_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and exists (select 1 from public.shift_minutes(new.shift_code) m where m.start_min is not null) then
    return null;
  end if;
  if old.work_date >= public.pull_today() then
    delete from public.shift_ecom where user_id = old.user_id and work_date = old.work_date;
    if found and public.is_published_for(old.user_id, old.work_date) then
      perform public.notify(old.user_id, 'ecom_off', 'ยกเลิกงาน ECOM', 'วันที่ ' || public.thai_day(old.work_date) || ' (ตารางกะเปลี่ยน)', '/my-shifts');
    end if;
  end if;
  return null;
end $$;
create trigger shift_schedules_ecom after update of shift_code or delete on public.shift_schedules
  for each row execute function public.shift_ecom_cleanup();

-- ประกาศตารางกะ → แจ้งคนที่มีงาน ECOM ในเดือนนั้น (มอบหมายไว้ตั้งแต่ตอนเป็นร่าง)
create function public.shift_ecom_published() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    for r in
      select e.user_id, e.task, string_agg(public.thai_day(e.work_date), ', ' order by e.work_date) as days
      from public.shift_ecom e
      join public.profiles p on p.id = e.user_id
      where p.warehouse_id = new.warehouse_id and public.schedule_scope(e.user_id) = new.scope
        and date_trunc('month', e.work_date)::date = new.month and e.work_date >= public.pull_today()
      group by e.user_id, e.task
    loop
      perform public.notify(r.user_id, 'ecom', 'หัวหน้ามอบหมาย: ' || r.task, 'วันที่ ' || r.days, '/my-shifts');
    end loop;
  end if;
  return null;
end $$;
create trigger schedule_months_ecom after insert or update of status on public.schedule_months
  for each row execute function public.shift_ecom_published();

revoke execute on function public.csv_has(text, text), public.ecom_task(uuid), public.set_shift_ecom(uuid, jsonb),
  public.shift_ecom_cleanup(), public.shift_ecom_published() from public, anon, authenticated;
grant execute on function public.set_shift_ecom(uuid, jsonb) to authenticated;
