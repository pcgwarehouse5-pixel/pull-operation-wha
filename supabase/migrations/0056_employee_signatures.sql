-- =====================================================================
-- 0056 ลายเซ็นพนักงาน (ใส่ในช่อง "ลายเซ็นพนักงาน" ของใบลงเวลา เฉพาะวันที่มี OT ที่อนุมัติแล้ว)
--   ผู้ใช้ขอ 24 ธ.ค. 2569
--   เก็บเป็นลายเส้น (SVG path) ไม่ใช่ไฟล์รูป: พิมพ์คมทุกขนาด ประมาณ 1-5 KB ต่อคน
--   ข้อมูลส่วนบุคคล (PDPA): เจ้าของอ่านของตัวเอง · หัวหน้า/แอดมินของคลังนั้นอ่านได้เพื่อพิมพ์ใบลงเวลาเท่านั้น
--   บันทึก/ลบได้เฉพาะเจ้าของ ผ่านฟังก์ชัน (ไม่มีใครเซ็นแทนได้) · ประวัติเก็บแค่ว่าใครบันทึกเมื่อไร ไม่เก็บลายเส้น
--   เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   ย้อนกลับ: drop function public.save_my_signature(text,int,int), public.remove_my_signature(), public.warehouse_signatures(uuid);
--             drop table public.employee_signatures;   (ลายเซ็นที่เก็บไว้จะหาย ต้องสำรองก่อน)
-- =====================================================================
create table public.employee_signatures (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  path text not null check (length(path) between 20 and 16000 and path ~ '^M[0-9MLQ ]+$'),
  width int not null check (width between 1 and 1000),
  height int not null check (height between 1 and 1000),
  consent_version smallint not null default 1, -- ข้อความยินยอมรุ่นที่เห็นตอนกดบันทึก (src/i18n: sg.consent)
  signed_at timestamptz not null default now()
);
comment on table public.employee_signatures is 'ลายเซ็นพนักงาน (ลายเส้น) สำหรับใบลงเวลา · เจ้าของบันทึกเองเท่านั้น';

alter table public.employee_signatures enable row level security;
revoke all on public.employee_signatures from public, anon, authenticated;
grant select on public.employee_signatures to authenticated;
create policy employee_signatures_own on public.employee_signatures for select to authenticated
  using (user_id = (select auth.uid()));

-- บันทึกลายเซ็นของตัวเอง (เซ็นใหม่ = แทนของเดิม)
create function public.save_my_signature(p_path text, p_width int, p_height int) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_old timestamptz;
  v_now timestamptz := now();
begin
  if v_me is null or public.my_role() is null then
    raise exception 'บัญชีนี้บันทึกลายเซ็นไม่ได้';
  end if;
  select signed_at into v_old from public.employee_signatures where user_id = v_me;
  insert into public.employee_signatures (user_id, path, width, height, signed_at)
  values (v_me, p_path, p_width, p_height, v_now)
  on conflict (user_id) do update set path = excluded.path, width = excluded.width, height = excluded.height,
    consent_version = excluded.consent_version, signed_at = excluded.signed_at;
  insert into public.audit_logs (actor_id, action, table_name, record_id, warehouse_id, old_data, new_data)
  values (v_me, case when v_old is null then 'insert' else 'update' end, 'employee_signatures', v_me::text, public.profile_warehouse(v_me),
          case when v_old is null then null else jsonb_build_object('signed_at', v_old) end, jsonb_build_object('signed_at', v_now));
  return v_now;
end $$;

-- ลบลายเซ็นของตัวเอง (ถอนความยินยอม)
create function public.remove_my_signature() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_old timestamptz;
begin
  delete from public.employee_signatures where user_id = v_me returning signed_at into v_old;
  if v_old is null then return; end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, warehouse_id, old_data)
  values (v_me, 'delete', 'employee_signatures', v_me::text, public.profile_warehouse(v_me), jsonb_build_object('signed_at', v_old));
end $$;

-- ลายเซ็นของคนในคลัง สำหรับพิมพ์ใบลงเวลา (สิทธิ์เดียวกับรายงาน OT ของคลัง)
create function public.warehouse_signatures(p_wh uuid)
returns table (user_id uuid, path text, width int, height int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_supervise_warehouse(p_wh) then
    raise exception 'ไม่มีสิทธิ์ดูลายเซ็นของคลังนี้';
  end if;
  return query
  select s.user_id, s.path, s.width, s.height
  from public.employee_signatures s join public.profiles p on p.id = s.user_id
  where p.warehouse_id = p_wh
  order by s.user_id;
end $$;

revoke all on function public.save_my_signature(text, int, int), public.remove_my_signature(), public.warehouse_signatures(uuid) from public, anon;
grant execute on function public.save_my_signature(text, int, int), public.remove_my_signature(), public.warehouse_signatures(uuid) to authenticated;
