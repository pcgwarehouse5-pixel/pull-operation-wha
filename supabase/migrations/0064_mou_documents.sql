-- =====================================================================
-- 0064 (ผู้ใช้ขอ 29 ธ.ค. 2569): วันหมดอายุเอกสารพนักงาน MOU + สิทธิ์ HR
--   เก็บเฉพาะ "วันหมดอายุ" ของ Passport / VISA / work permit / รายงานตัว 90 วัน (ไม่เก็บเลขเอกสารหรือรูป · PDPA)
--   HR กรอก/แก้ได้คนเดียว · หัวหน้างาน/แอดมินดูได้เฉพาะคลังที่ดูแล · ผู้จัดการขึ้นไปดูได้ทั้งหน่วยงาน · พนักงานเห็นของตัวเอง
--   พนักงาน: หน้าต่างเตือนเด้งทุกครั้งที่เปิดแอป รอบละ 3 วันนับจากวันแรกที่เห็น (เหลือ 60/30/15 วัน · 90 วัน = 30/15)
--            เหลือ 7 วันหรือหมดแล้ว = เด้งทุกวันจนกว่า HR จะแก้วันใหม่ · ตอบ "ต่อแล้ว" / "ให้ HR ต่อให้" → กระดิ่งของ HR
--   หัวหน้า + HR: สรุปวันละไม่เกิน 1 ข้อความ เฉพาะวันที่มีรายการใหม่ และทุกวันจันทร์ถ้ายังมีรายการค้าง
--   แก้วันหมดอายุ = ล้างรอบเตือนและคำตอบเดิม เริ่มนับใหม่ตามวันใหม่
-- ย้อนกลับ: scripts/rollback/0064_mou_documents_down.sql (วันหมดอายุที่กรอกไว้จะหาย ต้องสำรองก่อน)
-- =====================================================================

insert into public.app_settings (key, effective_from, value, note) values
  ('mou_docs.remind_days', '2000-01-01', '60', 'เอกสาร MOU: เริ่มเตือนก่อน Passport / VISA / work permit หมดอายุกี่วัน'),
  ('mou_docs.remind_days_report', '2000-01-01', '30', 'เอกสาร MOU: เริ่มเตือนก่อนครบกำหนดรายงานตัว 90 วัน กี่วัน'),
  ('mou_docs.repeat_days', '2000-01-01', '[30, 15]', 'เอกสาร MOU: เตือนซ้ำเมื่อเหลือกี่วัน'),
  ('mou_docs.popup_days', '2000-01-01', '3', 'เอกสาร MOU: แต่ละรอบเด้งเตือนกี่วัน นับจากวันแรกที่พนักงานเห็น'),
  ('mou_docs.daily_days', '2000-01-01', '7', 'เอกสาร MOU: เหลือไม่เกินกี่วันจึงเตือนทุกวันจนกว่า HR จะแก้วันใหม่')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 1) สิทธิ์ HR (แยกจากบทบาท ไม่กระทบลำดับอนุมัติ) · ให้/ถอนได้เฉพาะผู้ดูแลระบบสูงสุด
-- ---------------------------------------------------------------------
create table public.hr_users (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  office_only boolean not null default false, -- บัญชี HR โดยเฉพาะ: ไม่ลงเวลา ไม่อยู่ในตารางกะ
  granted_by uuid default auth.uid(),
  granted_at timestamptz not null default now()
);
create trigger hr_users_audit after insert or update or delete on public.hr_users
  for each row execute function public.audit_row();

create function public.is_hr() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hr_users h join public.profiles p on p.id = h.user_id
    where h.user_id = (select auth.uid()) and p.status = 'active')
$$;

create function public.set_hr_access(p_user uuid, p_hr boolean, p_office boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_was boolean;
begin
  if public.my_role() is distinct from 'super_admin' then
    raise exception 'ให้สิทธิ์ HR ได้เฉพาะผู้ดูแลระบบสูงสุด' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and status = 'active') then
    raise exception 'ไม่พบผู้ใช้ หรือลาออกแล้ว' using errcode = '22023';
  end if;
  select office_only into v_was from public.hr_users where user_id = p_user for update;
  if coalesce(p_hr, false) then
    insert into public.hr_users as h (user_id, office_only) values (p_user, coalesce(p_office, false))
    on conflict (user_id) do update set office_only = excluded.office_only where h.office_only is distinct from excluded.office_only;
  else
    delete from public.hr_users where user_id = p_user;
  end if;
  -- บัญชี HR โดยเฉพาะ ไม่แสดงในตารางกะ · เลิกเป็นแล้วกลับมาแสดงตามเดิม
  if coalesce(p_hr, false) and coalesce(p_office, false) and not coalesce(v_was, false) then
    update public.profiles set exclude_from_shift = true where id = p_user;
  elsif coalesce(v_was, false) and not (coalesce(p_hr, false) and coalesce(p_office, false)) then
    update public.profiles set exclude_from_shift = false where id = p_user;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2) วันหมดอายุเอกสาร
-- ---------------------------------------------------------------------
create table public.mou_documents (
  user_id uuid not null references public.profiles (id) on delete cascade,
  doc_type text not null check (doc_type in ('passport', 'visa', 'work_permit', 'report90')),
  expires_on date not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  -- รอบเตือนปัจจุบัน (ล้างเมื่อ HR แก้วันหมดอายุ)
  seen_stage integer,          -- รอบที่พนักงานเห็นล่าสุด (60/30/15 · 0 = เตือนทุกวัน)
  seen_from date,              -- วันแรกที่เห็นในรอบนั้น
  reply text check (reply in ('renewed', 'ask_hr')),
  reply_stage integer,
  replied_at timestamptz,
  reported_on date,            -- วันที่อยู่ในสรุปครั้งแรก
  primary key (user_id, doc_type)
);
comment on table public.mou_documents is 'วันหมดอายุเอกสารพนักงาน MOU (เก็บเฉพาะวันที่ ไม่เก็บเลขเอกสารหรือรูป)';

-- พนักงาน MOU ที่ผู้ใช้คนนี้ดูเอกสารได้ (ไม่รวมสิทธิ์ดูของตัวเอง)
create function public.mou_doc_user_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.employment_type = 'mou'
    and (((select public.is_hr()) or (select public.is_global_role())) and p.id in (select public.unit_user_ids())
         or p.id in (select public.supervised_user_ids()))
$$;

alter table public.hr_users enable row level security;
revoke all on public.hr_users from anon;
revoke insert, update, delete, truncate on public.hr_users from authenticated;
create policy hr_users_read on public.hr_users for select to authenticated
  using (user_id = (select auth.uid()) or (select public.my_role()) = 'super_admin');

alter table public.mou_documents enable row level security;
revoke all on public.mou_documents from anon;
revoke insert, update, delete, truncate on public.mou_documents from authenticated;
create policy mou_documents_read on public.mou_documents for select to authenticated
  using (user_id = (select auth.uid()) or user_id in (select public.mou_doc_user_ids()));
create policy unit_fence on public.mou_documents as restrictive for all to authenticated
  using (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()))
  with check (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()));

-- ---------------------------------------------------------------------
-- 3) กฎการเตือน (ที่เดียว ใช้ทั้งหน้าต่างเตือน รายงาน และสรุป)
-- ---------------------------------------------------------------------
create function public.mou_doc_name(p_type text) returns text
language sql immutable set search_path = '' as $$
  select case p_type when 'passport' then 'Passport' when 'visa' then 'VISA' when 'work_permit' then 'Work permit' when 'report90' then 'รายงานตัว 90 วัน' end
$$;

-- รอบเตือนของวันที่เหลือ: null = ยังไม่ถึงเวลา · 0 = เตือนทุกวัน · อื่น ๆ = รอบ 60/30/15 ที่กำลังอยู่
create function public.mou_doc_stage(p_type text, p_left integer, p_on date) returns integer
language sql stable security definer set search_path = '' as $$
  with s as (
    select case when p_type = 'report90' then public.setting_num('mou_docs.remind_days_report', p_on, 30)
                else public.setting_num('mou_docs.remind_days', p_on, 60) end::integer as lead,
           public.setting_num('mou_docs.daily_days', p_on, 7)::integer as daily,
           public.setting('mou_docs.repeat_days', p_on) as rep
  )
  select case
    when p_left > s.lead then null
    when p_left <= s.daily then 0
    else (select min(t.n) from (
            select s.lead as n
            union all
            select x::integer from jsonb_array_elements_text(case when jsonb_typeof(s.rep) = 'array' then s.rep else '[]' end) x
          ) t where t.n >= p_left and t.n <= s.lead)
  end
  from s
$$;

create function public.bkk_date(p_at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (p_at at time zone 'Asia/Bangkok')::date
$$;

-- เอกสารของพนักงาน MOU ที่ยังทำงานอยู่ พร้อมจำนวนวันที่เหลือและรอบเตือน
create function public.mou_doc_rows_at(p_now timestamptz)
returns table (user_id uuid, warehouse_id uuid, doc_type text, expires_on date, days_left integer, stage integer,
               seen_stage integer, seen_from date, reply text, reply_stage integer, replied_at timestamptz, reported_on date)
language sql stable security definer set search_path = '' as $$
  select d.user_id, p.warehouse_id, d.doc_type, d.expires_on, d.expires_on - t.today,
         public.mou_doc_stage(d.doc_type, d.expires_on - t.today, t.today),
         d.seen_stage, d.seen_from, d.reply, d.reply_stage, d.replied_at, d.reported_on
  from public.mou_documents d
  join public.profiles p on p.id = d.user_id and p.status = 'active' and p.employment_type = 'mou'
  cross join (select public.bkk_date(p_now) as today) t
$$;

-- ---------------------------------------------------------------------
-- 4) รายงาน (HR / หัวหน้า / ผู้จัดการ): คนละ 1 แถว รวมคนที่ยังไม่กรอก
-- ---------------------------------------------------------------------
create function public.mou_doc_report()
returns table (user_id uuid, employee_code text, first_name_th text, last_name_th text, nickname text, "position" text, warehouse_id uuid, docs jsonb)
language sql stable security definer set search_path = '' as $$
  with r as (select * from public.mou_doc_rows_at(now()))
  select p.id, p.employee_code, p.first_name_th, p.last_name_th, p.nickname, p.position, p.warehouse_id,
         coalesce((select jsonb_agg(jsonb_build_object('type', r.doc_type, 'expires_on', r.expires_on, 'left', r.days_left, 'due', r.stage is not null,
                                                       'reply', r.reply, 'replied_at', r.replied_at) order by r.expires_on, r.doc_type)
                   from r where r.user_id = p.id), '[]')
  from public.profiles p
  where p.status = 'active' and p.id in (select public.mou_doc_user_ids())
  order by p.employee_code
$$;

-- ---------------------------------------------------------------------
-- 5) HR กรอก/แก้วันหมดอายุ · p_docs = {"passport": "2027-05-01", "visa": null} (ส่งเฉพาะช่องที่เปลี่ยน · null = ลบวัน)
-- ---------------------------------------------------------------------
create function public.save_mou_docs(p_user uuid, p_docs jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := public.bkk_date(now());
  v_p public.profiles%rowtype;
  v_old date;
  v_new date;
  v_was jsonb := '{}';
  v_now jsonb := '{}';
  v_n integer := 0;
  r record;
begin
  if not public.is_hr() then
    raise exception 'กรอกและแก้วันหมดอายุเอกสารได้เฉพาะผู้ใช้สิทธิ์ HR' using errcode = '42501';
  end if;
  select * into v_p from public.profiles where id = p_user and id in (select public.unit_user_ids());
  if not found or v_p.status <> 'active' or v_p.employment_type is distinct from 'mou' then
    raise exception 'ไม่พบพนักงาน MOU คนนี้ หรือลาออกแล้ว' using errcode = '22023';
  end if;
  if jsonb_typeof(p_docs) is distinct from 'object' then
    raise exception 'รูปแบบข้อมูลไม่ถูกต้อง' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mou_docs:' || p_user, 0)); -- HR สองคนบันทึกพร้อมกัน

  for r in select key, value from jsonb_each_text(p_docs) loop
    if public.mou_doc_name(r.key) is null then
      raise exception 'ไม่รู้จักเอกสาร %', r.key using errcode = '22023';
    end if;
    if r.value is not null and r.value !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'วันหมดอายุ % ไม่ถูกต้อง', public.mou_doc_name(r.key) using errcode = '22023';
    end if;
    begin
      v_new := r.value::date;
    exception when others then
      raise exception 'วันหมดอายุ % ไม่ถูกต้อง', public.mou_doc_name(r.key) using errcode = '22023';
    end;
    -- กันใส่ปี พ.ศ. ในช่อง ค.ศ. หรือปีผิด
    if v_new < date '2015-01-01' or v_new > v_today + 5500 then
      raise exception 'วันหมดอายุ % อยู่นอกช่วงที่เป็นไปได้ ตรวจว่าใส่ปีเป็น ค.ศ.', public.mou_doc_name(r.key) using errcode = '22023';
    end if;
    select d.expires_on into v_old from public.mou_documents d where d.user_id = p_user and d.doc_type = r.key;
    if not found then v_old := null; end if;
    continue when v_old is not distinct from v_new;

    delete from public.mou_documents d where d.user_id = p_user and d.doc_type = r.key; -- ล้างรอบเตือนและคำตอบเดิม
    if v_new is not null then
      insert into public.mou_documents (user_id, doc_type, expires_on) values (p_user, r.key, v_new);
    end if;
    -- กระดิ่งของเอกสารเดิมไม่ค้าง (ของพนักงาน และคำตอบที่ส่งถึง HR)
    delete from public.notifications n
    where n.kind in ('mou_doc', 'mou_doc_reply') and starts_with(n.dedup_key, 'mdoc:' || p_user || ':' || r.key || ':');
    v_was := v_was || jsonb_build_object(r.key, v_old);
    v_now := v_now || jsonb_build_object(r.key, v_new);
    v_n := v_n + 1;
  end loop;

  if v_n > 0 then
    insert into public.audit_logs (actor_id, action, table_name, record_id, warehouse_id, old_data, new_data)
    values (v_me, 'update', 'mou_documents', p_user::text, v_p.warehouse_id,
            v_was || jsonb_build_object('employee_code', v_p.employee_code), v_now || jsonb_build_object('employee_code', v_p.employee_code));
  end if;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- 6) พนักงาน: เอกสารของฉัน · p_open = หน้าต่างเตือนกำลังเปิด (เริ่มนับวันแรกที่เห็นของรอบนั้น)
-- ---------------------------------------------------------------------
create function public.my_mou_docs_at(p_user uuid, p_open boolean, p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.bkk_date(p_now);
  v_days integer := public.setting_num('mou_docs.popup_days', v_today, 3)::integer;
  v_out jsonb;
begin
  with x as (
    select r.*, case
        when r.stage is null then false
        when r.stage = 0 then r.reply is null or r.reply_stage is distinct from 0 or public.bkk_date(r.replied_at) < v_today
        else r.reply is null and (r.seen_stage is distinct from r.stage or v_today < r.seen_from + v_days)
      end as popup
    from public.mou_doc_rows_at(p_now) r where r.user_id = p_user
  )
  select coalesce(jsonb_agg(jsonb_build_object('type', doc_type, 'expires_on', expires_on, 'left', days_left, 'due', stage is not null,
                                               'popup', popup, 'reply', reply, 'replied_at', replied_at) order by expires_on, doc_type), '[]')
  into v_out from x;

  if p_open then
    update public.mou_documents d set seen_stage = r.stage, seen_from = v_today
    from public.mou_doc_rows_at(p_now) r
    where r.user_id = p_user and d.user_id = r.user_id and d.doc_type = r.doc_type
      and r.stage is not null and r.seen_stage is distinct from r.stage;
  end if;
  return v_out;
end $$;

create function public.my_mou_docs(p_open boolean default false) returns jsonb
language sql security definer set search_path = '' as $$
  select case when (select auth.uid()) is null then '[]'::jsonb else public.my_mou_docs_at((select auth.uid()), coalesce(p_open, false), now()) end
$$;

-- ผู้รับคำตอบ: ผู้ใช้สิทธิ์ HR ในหน่วยงานเดียวกัน (ยังไม่มีเลย = ผู้ดูแลระบบสูงสุด คำตอบจะได้ไม่หาย)
create function public.hr_for(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with h as (
    select p.id from public.hr_users u join public.profiles p on p.id = u.user_id and p.status = 'active'
    where p.id <> p_user and (p.role = 'super_admin' or public.shares_unit(p.id, p_user))
  )
  select id from h
  union
  select p.id from public.profiles p where p.role = 'super_admin' and p.status = 'active' and not exists (select 1 from h)
$$;

create function public.reply_my_mou_doc_at(p_user uuid, p_type text, p_reply text, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  a uuid;
begin
  if p_reply is null or p_reply not in ('renewed', 'ask_hr') then
    raise exception 'คำตอบไม่ถูกต้อง' using errcode = '22023';
  end if;
  perform 1 from public.mou_documents d where d.user_id = p_user and d.doc_type = p_type for update;
  select x.*, p.first_name_th, p.employee_code, w.code as wh into r
  from public.mou_doc_rows_at(p_now) x join public.profiles p on p.id = x.user_id left join public.warehouses w on w.id = p.warehouse_id
  where x.user_id = p_user and x.doc_type = p_type;
  if not found or r.stage is null then
    raise exception 'เอกสารนี้ยังไม่ถึงกำหนดเตือน หรือ HR แก้วันใหม่แล้ว' using errcode = '22023';
  end if;
  update public.mou_documents d set reply = p_reply, reply_stage = r.stage, replied_at = p_now
  where d.user_id = p_user and d.doc_type = p_type;
  -- แจ้ง HR เมื่อคำตอบเปลี่ยน หรือเข้ารอบใหม่ (กดซ้ำวันถัดไปในช่วงเตือนทุกวัน ไม่รบกวน HR ซ้ำ)
  if r.reply is distinct from p_reply or r.reply_stage is distinct from r.stage then
    for a in select public.hr_for(p_user) loop
      perform public.notify(a, 'mou_doc_reply',
        case p_reply when 'ask_hr' then 'ขอให้ HR ต่อให้ที่ออฟฟิศ HR: ' else 'แจ้งว่าต่อแล้ว: ' end || public.short_name(p_user),
        public.mou_doc_name(p_type) || ' ' || public.mou_doc_left_text(r.days_left) || ' (' || public.thai_day(r.expires_on) || ' ' || (extract(year from r.expires_on)::integer + 543)
          || ') · รหัส ' || r.employee_code || coalesce(' · ' || r.wh, '')
          || case p_reply when 'renewed' then ' · ตรวจเอกสารแล้วแก้วันหมดอายุใหม่' else '' end,
        '/mou-docs', 'mdoc:' || p_user || ':' || p_type || ':r' || extract(epoch from p_now)::bigint || ':' || p_reply || ':' || a);
    end loop;
  end if;
end $$;

create function public.mou_doc_left_text(p_left integer) returns text
language sql immutable set search_path = '' as $$
  select case when p_left < 0 then 'หมดแล้ว ' || -p_left || ' วัน' when p_left = 0 then 'หมดวันนี้' else 'เหลือ ' || p_left || ' วัน' end
$$;

create function public.reply_my_mou_doc(p_type text, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or public.my_role() is null then
    raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501';
  end if;
  perform public.reply_my_mou_doc_at((select auth.uid()), p_type, p_reply, now());
end $$;

-- ---------------------------------------------------------------------
-- 7) งานประจำวัน (วันละครั้ง หลัง notify.daily_hour): กระดิ่งพนักงาน + สรุปหัวหน้า/HR
-- ---------------------------------------------------------------------
create function public.mou_doc_jobs_at(p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.bkk_date(p_now);
  v_monday boolean := extract(isodow from v_today) = 1;
  v_last timestamptz;
  v_sent integer := 0;
  v_text text;
  r record;
  s record;
begin
  if extract(hour from p_now at time zone 'Asia/Bangkok') < public.setting_num('notify.daily_hour', v_today, 9) then
    return jsonb_build_object('skipped', 'ยังไม่ถึงเวลาสรุปประจำวัน');
  end if;
  insert into app_private.sync_state (topic) values ('mou_docs') on conflict do nothing;
  select x.last_sent_at into v_last from app_private.sync_state x where x.topic = 'mou_docs' for update;
  if v_last is not null and public.bkk_date(v_last) >= v_today then
    return jsonb_build_object('skipped', 'วันนี้ส่งแล้ว');
  end if;

  -- พนักงาน: กระดิ่ง 1 ข้อความต่อรอบ (หน้าต่างเตือนทำงานแยก ไม่ต้องรอรอบนี้)
  perform public.notify(d.user_id, 'mou_doc', 'เอกสารใกล้หมดอายุ: ' || public.mou_doc_name(d.doc_type),
    public.thai_day(d.expires_on) || ' ' || (extract(year from d.expires_on)::integer + 543) || ' / '
      || case d.doc_type when 'report90' then '90 days' else public.mou_doc_name(d.doc_type) end || ' သက်တမ်းကုန်ခါနီးပြီ ' || to_char(d.expires_on, 'DD/MM/YYYY'),
    '/profile', 'mdoc:' || d.user_id || ':' || d.doc_type || ':s' || d.stage || ':' || d.expires_on)
  from public.mou_doc_rows_at(p_now) d where d.stage is not null and d.reply is null;

  -- ผู้รับสรุป: HR (ทั้งหน่วยงาน) และหัวหน้างาน/แอดมินของคลัง · คนเดียวกันได้ข้อความเดียว
  for r in
    select h.user_id as uid, true as hr from public.hr_users h join public.profiles p on p.id = h.user_id and p.status = 'active'
    union all
    select p.id, false from public.profiles p
    where p.status = 'active' and p.role in ('supervisor', 'admin') and not exists (select 1 from public.hr_users h where h.user_id = p.id)
  loop
    with d as (
      select x.*, public.short_name(x.user_id) as who from public.mou_doc_rows_at(p_now) x
      where x.stage is not null and case
        when r.hr then (select role from public.profiles where id = r.uid) = 'super_admin' or public.shares_unit(r.uid, x.user_id)
        else r.uid in (select public.warehouse_approvers(x.warehouse_id)) end
    ), top as (select * from d order by d.days_left, d.who limit 5)
    select count(*) as n, count(distinct d.user_id) as people, count(*) filter (where d.days_left < 0) as gone,
           count(*) filter (where d.reported_on is null) as fresh,
           (select string_agg(top.who || ' ' || public.mou_doc_name(top.doc_type) || ' ' || public.mou_doc_left_text(top.days_left), ' · ' order by top.days_left, top.who) from top) as list
    into s from d;
    continue when s.n = 0 or (s.fresh = 0 and not v_monday);
    v_text := s.list || case when s.n > 5 then ' · และอีก ' || (s.n - 5) || ' รายการ' else '' end;
    perform public.notify(r.uid, 'mou_doc_summary',
      'เอกสาร MOU ใกล้หมดอายุ ' || s.n || ' รายการ (' || s.people || ' คน)' || case when s.gone > 0 then ' · หมดแล้ว ' || s.gone else '' end,
      v_text, '/mou-docs', 'mdocs:' || r.uid || ':' || v_today);
    v_sent := v_sent + 1;
  end loop;

  update public.mou_documents m set reported_on = v_today
  from public.mou_doc_rows_at(p_now) d
  where m.user_id = d.user_id and m.doc_type = d.doc_type and d.stage is not null and d.reported_on is null;
  update app_private.sync_state set last_sent_at = p_now, last_received_at = now(), row_count = v_sent where topic = 'mou_docs';
  return jsonb_build_object('summaries', v_sent);
end $$;

-- งานทุก 15 นาทีเดิม + งานเอกสาร MOU (ผิดพลาดแล้วไม่ดึงงานลงเวลาล้มไปด้วย)
create or replace function public.run_jobs() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_out jsonb := public.run_jobs_at(now());
begin
  begin
    v_out := v_out || jsonb_build_object('mou_docs', public.mou_doc_jobs_at(now()));
  exception when others then
    raise warning 'งานเอกสาร MOU ไม่สำเร็จ: %', sqlerrm;
  end;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- 8) สิทธิ์เรียกฟังก์ชัน
-- ---------------------------------------------------------------------
revoke all on function
  public.is_hr(), public.set_hr_access(uuid, boolean, boolean), public.mou_doc_user_ids(), public.mou_doc_name(text),
  public.mou_doc_stage(text, integer, date), public.bkk_date(timestamptz), public.mou_doc_rows_at(timestamptz), public.mou_doc_report(),
  public.save_mou_docs(uuid, jsonb), public.my_mou_docs_at(uuid, boolean, timestamptz), public.my_mou_docs(boolean), public.hr_for(uuid),
  public.reply_my_mou_doc_at(uuid, text, text, timestamptz), public.mou_doc_left_text(integer), public.reply_my_mou_doc(text, text),
  public.mou_doc_jobs_at(timestamptz), public.run_jobs()
from public, anon, authenticated;
grant execute on function
  public.is_hr(), public.set_hr_access(uuid, boolean, boolean), public.mou_doc_user_ids(), public.mou_doc_report(),
  public.save_mou_docs(uuid, jsonb), public.my_mou_docs(boolean), public.reply_my_mou_doc(text, text)
to authenticated;
