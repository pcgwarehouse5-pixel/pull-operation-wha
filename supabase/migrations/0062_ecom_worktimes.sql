-- =====================================================================
-- 0062 (ผู้ใช้ขอ 26 ธ.ค. 2569): พนักงานคุมรับ-คุมจ่าย บันทึกช่วงเวลาที่ไปทำงาน Ecommerce ตอนลงเวลาออก
--   Warehouse Ops อ่านไปหักออกจากชั่วโมงทำงานก่อนคิด Performance (ท่อ ops_ecom_feed · รหัสลับเดิมของ 0038)
--   ใครบันทึกได้: คลังและตำแหน่งในค่าตั้งค่า shifts.ecom ช่อง "check" (0043) = คลัง 5 Checker Receive / Checker Dispatch
--   เจ้าตัวแก้ได้ของวันนี้และเมื่อวาน · หัวหน้าแก้แทนได้ตามจำนวนวันย้อนหลังของการขอแก้เวลา · มีประวัติทุกครั้ง
--   ไม่กระทบเวลาเข้า-ออก สาย OT ค่าแรง หรือการมอบหมายงาน ECOM ในตารางกะ (shift_ecom)
-- ย้อนกลับ: drop function public.ops_ecom_feed(text, text[], date, date), public.set_ecom_worktimes(date, jsonb, uuid),
--             public.can_log_ecom(uuid); drop table public.ecom_worktimes;
-- =====================================================================

create table public.ecom_worktimes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  recorded_by uuid default auth.uid(),
  recorded_at timestamptz not null default now(),
  check (end_at > start_at and end_at - start_at <= interval '24 hours'),
  unique (user_id, work_date, start_at)
);
create index ecom_worktimes_date_idx on public.ecom_worktimes (work_date);
create trigger ecom_worktimes_audit after insert or update or delete on public.ecom_worktimes
  for each row execute function public.audit_row();

alter table public.ecom_worktimes enable row level security;
revoke all on public.ecom_worktimes from anon;
revoke insert, update, delete, truncate on public.ecom_worktimes from authenticated;
create policy ecom_worktimes_read on public.ecom_worktimes for select to authenticated using (
  user_id = (select auth.uid())
  or (select public.is_global_role())
  or user_id in (select public.supervised_user_ids())
);
create policy unit_fence on public.ecom_worktimes as restrictive for all to authenticated
  using (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()))
  with check (user_id = (select auth.uid()) or (select public.unit_unfenced()) or user_id in (select public.unit_user_ids()));

-- คนนี้อยู่ในคลัง/ตำแหน่งคุมรับ-คุมจ่ายที่ไปทำงาน Ecom ได้ไหม
create function public.can_log_ecom(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.warehouses w on w.id = p.warehouse_id
    cross join (select public.setting('shifts.ecom') as v) s
    where p.id = p_user and p.status = 'active'
      and public.csv_has(s.v ->> 'warehouses', w.code) and public.csv_has(s.v ->> 'check', p.position))
$$;

-- บันทึกช่วงเวลา Ecom ของวันทำงาน (แทนที่ของเดิมทั้งวัน · [] = ไม่ได้ไป) · p_ranges = [{"from":"13:00","to":"15:00"}]
--   เวลาก่อนเวลาเข้างาน = หลังเที่ยงคืนของกะดึก · ต้องอยู่ระหว่างเวลาเข้า-ออกจริง และไม่ทับกัน
create function public.set_ecom_worktimes(p_date date, p_ranges jsonb, p_user uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_user uuid := coalesce(p_user, v_me);
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_in timestamptz;
  v_out timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_new jsonb := '[]';
  r record;
begin
  if v_me is null or public.my_role() is null then
    raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501';
  end if;
  if v_user <> v_me and not coalesce(public.can_supervise_warehouse(public.profile_warehouse(v_user)), false) then
    raise exception 'ไม่มีสิทธิ์บันทึกเวลา Ecom แทนพนักงานคนนี้' using errcode = '42501';
  end if;
  if not public.can_log_ecom(v_user) then
    raise exception 'ตำแหน่งนี้ไม่ต้องบันทึกเวลา Ecom' using errcode = '42501';
  end if;
  if p_date is null or p_date > v_today
     or p_date < v_today - (case when v_user = v_me then 1 else public.setting_num('attendance.correction_max_days', v_today, 31)::integer end) then
    raise exception 'แก้เวลา Ecom ของวันนี้ไม่ได้แล้ว แจ้งหัวหน้าให้แก้แทน' using errcode = '22023';
  end if;
  if jsonb_typeof(p_ranges) is distinct from 'array' or jsonb_array_length(p_ranges) > 4 then
    raise exception 'ใส่เวลา Ecom ได้ไม่เกิน 4 ช่วง' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ecom:' || v_user || p_date, 0)); -- กดซ้ำพร้อมกัน

  if jsonb_array_length(p_ranges) > 0 then
    select date_trunc('minute', a.first_in), coalesce(a.last_out, now()) into v_in, v_out
    from public.attendance_rows_core(array[v_user], p_date, p_date, now()) a;
    if v_in is null then
      raise exception 'ยังไม่มีเวลาเข้างานของวันนี้ ใส่เวลา Ecom ไม่ได้' using errcode = '22023';
    end if;
    for r in select x."from" as f, x."to" as t from jsonb_to_recordset(p_ranges) as x("from" text, "to" text) loop
      if r.f is null or r.t is null or r.f !~ '^([01]\d|2[0-3]):[0-5]\d$' or r.t !~ '^([01]\d|2[0-3]):[0-5]\d$' or r.f = r.t then
        raise exception 'ใส่เวลา Ecom ให้ครบทั้งเริ่มและจบ' using errcode = '22023';
      end if;
      v_start := (p_date + r.f::time) at time zone 'Asia/Bangkok';
      if v_start < v_in then v_start := v_start + interval '1 day'; end if;
      v_end := ((v_start at time zone 'Asia/Bangkok')::date + r.t::time) at time zone 'Asia/Bangkok';
      if v_end <= v_start then v_end := v_end + interval '1 day'; end if;
      if v_end > v_out then
        raise exception 'เวลา Ecom ต้องอยู่ระหว่างเวลาเข้างาน % ถึงเวลาออกงาน %',
          to_char(v_in at time zone 'Asia/Bangkok', 'HH24:MI'), to_char(v_out at time zone 'Asia/Bangkok', 'HH24:MI') using errcode = '22023';
      end if;
      if exists (select 1 from jsonb_to_recordset(v_new) as n(s timestamptz, e timestamptz) where v_start < n.e and n.s < v_end) then
        raise exception 'เวลา Ecom แต่ละช่วงทับกัน' using errcode = '22023';
      end if;
      v_new := v_new || jsonb_build_array(jsonb_build_object('s', v_start, 'e', v_end));
    end loop;
  end if;

  -- แก้เฉพาะช่วงที่เปลี่ยนจริง (กดบันทึกซ้ำไม่สร้างประวัติ)
  delete from public.ecom_worktimes w where w.user_id = v_user and w.work_date = p_date
    and not exists (select 1 from jsonb_to_recordset(v_new) as n(s timestamptz, e timestamptz) where n.s = w.start_at and n.e = w.end_at);
  insert into public.ecom_worktimes (user_id, work_date, start_at, end_at)
  select v_user, p_date, n.s, n.e from jsonb_to_recordset(v_new) as n(s timestamptz, e timestamptz)
  on conflict (user_id, work_date, start_at) do nothing;
  return jsonb_array_length(v_new);
end $$;

-- ท่ออ่านอย่างเดียวให้ Warehouse Ops: เฉพาะรหัสพนักงาน วันทำงาน และช่วงเวลา (ไม่ส่งชื่อหรือผู้บันทึก)
create function public.ops_ecom_feed(p_token text, p_codes text[], p_from date, p_to date)
returns table (employee_code text, work_date date, start_at timestamptz, end_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops' and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์อ่านเวลา Ecom' using errcode = '42501';
  end if;
  if p_codes is null or cardinality(p_codes) = 0 or cardinality(p_codes) > 30 then
    raise exception 'ระบุรหัสพนักงาน 1–30 คน' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'ช่วงวันที่ไม่ถูกต้อง (ไม่เกิน 62 วัน)' using errcode = '22023';
  end if;
  return query
  select p.employee_code, e.work_date, e.start_at, e.end_at
  from public.ecom_worktimes e
  join public.profiles p on p.id = e.user_id
  join public.warehouses w on w.id = p.warehouse_id and w.code in ('WH5', 'WH32')
  where p.employee_code = any (p_codes) and e.work_date between p_from and p_to
  order by e.work_date, p.employee_code, e.start_at;
end $$;

revoke all on function public.can_log_ecom(uuid), public.set_ecom_worktimes(date, jsonb, uuid),
  public.ops_ecom_feed(text, text[], date, date) from public, anon, authenticated;
grant execute on function public.set_ecom_worktimes(date, jsonb, uuid) to authenticated;
grant execute on function public.ops_ecom_feed(text, text[], date, date) to anon;
