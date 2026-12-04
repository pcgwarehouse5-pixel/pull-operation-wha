-- =====================================================================
-- 0045: ลำดับอนุมัติตามตำแหน่ง (หน้าร้านคลัง 5) + รหัสกะที่ใช้เฉพาะบางหน่วยงาน (ผู้ใช้กำหนด 3 ธ.ค. 2569)
--
-- ปัญหาเดิม: ผู้จัดการหน้าร้านทุกคนมีบทบาท "หัวหน้างาน" เท่ากัน ระบบเดิมอนุมัติตามระดับบทบาท
--   จึงอนุมัติกันเองไม่ได้ (คำขอของหัวหน้างานต้องรอผู้จัดการแผนกขึ้นไป ซึ่งหน้าร้านไม่มี)
--
-- กติกาใหม่ (เฉพาะหน่วยงานที่ตั้งค่า approval.position_levels ไว้ · หน่วยงานอื่นใช้ระดับบทบาทเหมือนเดิม):
--   ระดับตามตำแหน่ง (ตำแหน่งที่ไม่อยู่ในรายการ = 0 คือพนักงานทั่วไป)
--     หน้าร้าน: รองผู้จัดการฝ่าย / ผู้จัดการฝ่าย / รองผู้จัดการทั่วไป = 1 · ผู้จัดการทั่วไป = 2
--   อนุมัติได้เมื่อระดับตำแหน่งของผู้อนุมัติสูงกว่าผู้ยื่น และอยู่หน่วยงานเดียวกัน
--     → พนักงานทั่วไป: ระดับ 1 อนุมัติ (ผู้จัดการทั่วไปอนุมัติแทนได้) · ระดับ 1: ผู้จัดการทั่วไปอนุมัติ
--   แอดมินหน้าร้าน (ตำแหน่งพนักงาน) ไม่อนุมัติ · ผู้จัดการแผนกขึ้นไป/ผู้ดูแลระบบสูงสุดยังอนุมัติได้ตามเดิม
--   ใบลาอนุมัติขั้นเดียวจบ ไม่ว่าจะลากี่วัน · แจ้งเตือนส่งถึงระดับที่อนุมัติได้ต่ำสุดที่มีคน
--   ไม่มีใครในหน่วยงานสูงกว่า (เช่น ผู้จัดการทั่วไปยื่นเอง) → ผู้จัดการแผนกขึ้นไป / ผู้ดูแลระบบสูงสุด
--
-- รหัสกะ: extra.units = ["SHOP5"] → แสดงให้เลือกเฉพาะคลังของหน่วยงานนั้น (ไม่ใส่ = ทุกหน่วยงาน)
-- รันซ้ำได้
-- =====================================================================

insert into public.app_settings (key, effective_from, value, note)
values ('approval.position_levels', '2000-01-01',
        '{"SHOP5": {"รองผู้จัดการฝ่าย": "1", "ผู้จัดการฝ่าย": "1", "รองผู้จัดการทั่วไป": "1", "ผู้จัดการทั่วไป": "2"}}',
        'ลำดับอนุมัติตามตำแหน่งรายหน่วยงาน (ตำแหน่งที่ไม่ระบุ = 0) · หน่วยงานที่ไม่ระบุใช้ระดับบทบาท')
on conflict (key, effective_from) do nothing;

-- ระดับอนุมัติตามตำแหน่งของคนนี้ · null = หน่วยงานของเขาไม่ได้ตั้งค่า (ใช้ระดับบทบาทเดิม)
create or replace function public.pos_level(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  -- ค่าจากหน้าตั้งค่าเก็บเป็นข้อความ เช่น {"ผู้จัดการฝ่าย": "1"} · ว่าง = ไม่ใช้ลำดับตามตำแหน่ง
  select case when c.cfg is null or jsonb_typeof(c.cfg) <> 'object' or c.cfg = '{}'::jsonb then null
              else coalesce(case when (c.cfg ->> btrim(coalesce(p.position, ''))) ~ '^\d{1,3}$'
                                 then (c.cfg ->> btrim(coalesce(p.position, '')))::integer end, 0) end
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id
  join public.units u on u.id = w.unit_id
  cross join lateral (select public.setting('approval.position_levels') -> u.code as cfg) c
  where p.id = p_user
$$;

-- ผู้ใช้ที่ล็อกอินอยู่อนุมัติคำขอของคนนี้ได้ไหม
create or replace function public.can_approve_user(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles t
    where t.id = p_user and t.id <> (select auth.uid())
      and (
        -- ระดับบทบาทเดิม (หน่วยงานที่ตั้งลำดับตามตำแหน่ง: เฉพาะผู้จัดการแผนกขึ้นไป)
        (public.role_rank(public.my_role()) >= public.approval_min_rank(t.role)
         and public.role_rank(public.my_role()) > public.role_rank(t.role)
         and ((public.is_global_role() and public.in_my_units(t.id)) or t.warehouse_id in (select public.my_warehouse_ids()))
         and (public.pos_level(t.id) is null or public.role_rank(public.my_role()) >= 4))
        -- ลำดับตามตำแหน่ง: ตำแหน่งสูงกว่า และอยู่หน่วยงานเดียวกัน
        or (public.pos_level(t.id) is not null
            and coalesce(public.pos_level((select auth.uid())) > public.pos_level(t.id), false)
            and exists (select 1 from public.profiles m where m.id = (select auth.uid()) and m.status = 'active')
            and public.shares_unit((select auth.uid()), t.id))
      )
  )
$$;

-- ผู้อนุมัติตามระดับบทบาท (เนื้อหาเดิมของ approvers_for จาก 0034)
create or replace function public.approvers_by_role(p_user uuid, p_min integer default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select * from public.profiles where id = p_user),
  e as (
    select p.id, public.role_rank(p.role) as rk, p.role
    from public.profiles p, t
    where p.status = 'active' and p.id <> t.id
      and public.role_rank(p.role) >= greatest(public.approval_min_rank(t.role), coalesce(p_min, 0))
      and public.role_rank(p.role) > public.role_rank(t.role)
      and ((public.role_rank(p.role) >= 4 and (p.role = 'super_admin' or public.shares_unit(p.id, t.id))) or p.warehouse_id = t.warehouse_id
           or exists (select 1 from public.user_warehouses uw where uw.user_id = p.id and uw.warehouse_id = t.warehouse_id))
  ),
  pick as (
    select (p_min is null and (select role from t) = 'employee' and exists (select 1 from e where rk in (2, 3))) as local,
           coalesce((select min(rk) from e where role <> 'super_admin'), (select min(rk) from e)) as top
  )
  select e.id from e, pick
  where (pick.local and e.rk in (2, 3)) or (not pick.local and e.rk = pick.top)
$$;

-- ใครควรได้แจ้งเตือนเมื่อคนนี้ยื่นคำขอ
create or replace function public.approvers_for(p_user uuid, p_min integer default null) returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_lv integer := public.pos_level(p_user);
  v_top integer;
begin
  if v_lv is null then
    return query select x from public.approvers_by_role(p_user, p_min) x;
    return;
  end if;
  -- ระดับตำแหน่งที่สูงกว่าผู้ยื่นและต่ำที่สุดที่มีคน (ในหน่วยงานเดียวกัน)
  select min(public.pos_level(p.id)) into v_top
  from public.profiles p
  where p.status = 'active' and p.id <> p_user and public.shares_unit(p.id, p_user)
    and public.pos_level(p.id) > v_lv;
  if v_top is not null then
    return query
      select p.id from public.profiles p
      where p.status = 'active' and p.id <> p_user and public.shares_unit(p.id, p_user)
        and public.pos_level(p.id) = v_top;
    return;
  end if;
  -- ไม่มีใครในหน่วยงานสูงกว่า → ผู้จัดการแผนกขึ้นไป / ผู้ดูแลระบบสูงสุด
  return query select x from public.approvers_by_role(p_user, 4) x;
end $$;

-- สิทธิ์อนุมัติรายคนสำหรับหน้าเว็บ (ตรงกับที่ฐานข้อมูลตรวจตอนกดจริง)
--   can = อนุมัติได้ · final = อนุมัติครั้งเดียวจบทุกขั้น (ผู้จัดการแผนกขึ้นไป หรือหน่วยงานที่ใช้ลำดับตามตำแหน่ง)
create or replace function public.approval_rights(p_users uuid[])
returns table (user_id uuid, can boolean, final boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if coalesce(array_length(p_users, 1), 0) > 5000 then
    raise exception 'ข้อมูลไม่ถูกต้อง';
  end if;
  return query
    select u.id, public.can_approve_user(u.id),
           coalesce(public.role_rank(public.my_role()) >= 4, false) or public.pos_level(u.id) is not null
    from (select distinct x as id from unnest(p_users) x where x is not null) u;
end $$;

-- อนุมัติ / ตีกลับใบลา (เหมือน 0015 · หน่วยงานที่ใช้ลำดับตามตำแหน่งอนุมัติขั้นเดียวจบ)
create or replace function public.decide_leave(p_id uuid, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_r public.leave_requests%rowtype;
  v_status text;
  v_done integer;
  v_action text;
  v_mgr boolean := coalesce(public.role_rank(public.my_role()) >= 4, false);
begin
  select * into v_r from public.leave_requests where id = p_id for update;
  if not found then
    raise exception 'ไม่พบใบลา';
  end if;
  if v_r.user_id = v_me then
    raise exception 'อนุมัติใบลาของตัวเองไม่ได้';
  end if;
  if not public.can_approve_user(v_r.user_id) then
    raise exception 'ไม่มีสิทธิ์อนุมัติใบลาของคนนี้ (ต้องเป็นระดับที่สูงกว่า)';
  end if;
  if not p_approve and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'กรุณาระบุเหตุผล';
  end if;
  if public.pos_level(v_r.user_id) is not null then
    v_mgr := true;
  end if;

  if v_r.status = 'pending' then
    if v_r.steps_done >= 1 and not v_mgr then
      raise exception 'ขั้นนี้ต้องให้ผู้จัดการแผนกขึ้นไปอนุมัติ';
    end if;
    if p_approve then
      v_done := case when v_mgr then v_r.steps_required else v_r.steps_done + 1 end;
      v_status := case when v_done >= v_r.steps_required then 'approved' else 'pending' end;
      v_action := 'approve';
    else
      v_done := v_r.steps_done;
      v_status := 'rejected';
      v_action := 'reject';
    end if;
  elsif v_r.status = 'cancel_requested' then
    v_done := v_r.steps_done;
    v_status := case when p_approve then 'cancelled' else 'approved' end;
    v_action := case when p_approve then 'cancel_approve' else 'cancel_reject' end;
  else
    raise exception 'ใบลานี้ดำเนินการไปแล้ว';
  end if;

  update public.leave_requests set status = v_status, steps_done = v_done, updated_at = now() where id = p_id;
  insert into public.leave_approvals (request_id, step, action, actor_id, actor_name, actor_role, note)
  values (p_id, v_r.steps_done + 1, v_action, v_me, public.leave_actor_name(), public.my_role()::text, nullif(trim(coalesce(p_note, '')), ''));
  insert into public.audit_logs (actor_id, action, table_name, record_id, warehouse_id, old_data, new_data)
  values (v_me, 'leave_' || v_action, 'leave_requests', p_id::text, public.profile_warehouse(v_r.user_id),
          jsonb_build_object('status', v_r.status), jsonb_build_object('status', v_status, 'note', p_note));
  return v_status;
end $$;

revoke all on function public.pos_level(uuid) from public, anon;
revoke all on function public.approvers_by_role(uuid, integer) from public, anon, authenticated;
revoke all on function public.approval_rights(uuid[]) from public, anon;
grant execute on function public.pos_level(uuid) to authenticated;
grant execute on function public.approval_rights(uuid[]) to authenticated;

-- ---------- กะใหม่ของหน้าร้าน (ใช้เฉพาะหน่วยงาน SHOP5) ----------
insert into public.dropdown_options (category, value, label, sort_order, extra, is_active)
select 'shift_type', v.code, v.label, coalesce((select max(sort_order) from public.dropdown_options where category = 'shift_type'), 0) + v.n,
       jsonb_build_object('start_time', v.s, 'end_time', v.e, 'bg', v.bg, 'text', '#fff', 'units', jsonb_build_array('SHOP5')), true
from (values (1, 'SH11', '11:00-20:00', '11:00', '20:00', '#0ea5e9'),
             (2, 'SH16', '16:00-24:00', '16:00', '00:00', '#db2777'),
             (3, 'SH17', '17:00-01:00', '17:00', '01:00', '#9333ea')) as v(n, code, label, s, e, bg)
on conflict (category, value) do nothing;
