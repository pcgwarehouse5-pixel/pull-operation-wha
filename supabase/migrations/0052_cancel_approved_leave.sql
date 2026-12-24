-- =====================================================================
-- 0052: ผู้อนุมัติยกเลิกใบลาที่อนุมัติแล้วได้โดยตรง (ผู้ใช้ขอ 19 ธ.ค. 2569)
--   เดิมมีทางเดียว: พนักงานกด "ขอยกเลิก" แล้วผู้อนุมัติกดยืนยัน (ยังใช้ได้เหมือนเดิม)
--   ใหม่: cancel_approved_leave(ใบลา, เหตุผล)
--     - ผู้กดต้องมีสิทธิ์อนุมัติใบลาของคนนั้น (can_approve_user) · ยกเลิกใบของตัวเองไม่ได้ · ต้องใส่เหตุผล
--     - เฉพาะใบสถานะ "อนุมัติแล้ว" · ใบที่พนักงานขอยกเลิกไว้ให้ใช้ decide_leave ตามเดิม
--     - เก็บชื่อผู้กด บทบาท เวลา เหตุผล ใน leave_approvals (action = 'cancel') และ audit_logs
--     - แจ้งเตือนพนักงานเจ้าของใบลา
--   ไม่ลบข้อมูลเดิม · ย้อนกลับ: drop function cancel_approved_leave (แถวประวัติเดิมเก็บไว้)
-- =====================================================================

alter table public.leave_approvals drop constraint leave_approvals_action_check;
alter table public.leave_approvals add constraint leave_approvals_action_check
  check (action in ('approve', 'reject', 'cancel_request', 'cancel_approve', 'cancel_reject', 'cancel'));

create or replace function public.cancel_approved_leave(p_id uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_r public.leave_requests%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_r from public.leave_requests where id = p_id for update;
  if not found then
    raise exception 'ไม่พบใบลา';
  end if;
  if v_r.user_id = v_me then
    raise exception 'ยกเลิกใบลาของตัวเองที่หน้านี้ไม่ได้ ให้กดขอยกเลิกที่หน้าใบลาของฉัน';
  end if;
  if not public.can_approve_user(v_r.user_id) then
    raise exception 'ไม่มีสิทธิ์ยกเลิกใบลาของคนนี้ (ต้องเป็นระดับที่สูงกว่า)';
  end if;
  if v_r.status <> 'approved' then
    raise exception 'ยกเลิกได้เฉพาะใบลาที่อนุมัติแล้ว ใบนี้มีการเปลี่ยนสถานะไปแล้ว กรุณาโหลดหน้าใหม่';
  end if;
  if v_reason is null then
    raise exception 'กรุณาระบุเหตุผลที่ยกเลิก';
  end if;

  update public.leave_requests set status = 'cancelled', updated_at = now() where id = p_id;
  insert into public.leave_approvals (request_id, step, action, actor_id, actor_name, actor_role, note)
  values (p_id, 0, 'cancel', v_me, public.leave_actor_name(), public.my_role()::text, v_reason);
  insert into public.audit_logs (actor_id, action, table_name, record_id, warehouse_id, old_data, new_data)
  values (v_me, 'leave_cancel_by_approver', 'leave_requests', p_id::text, public.profile_warehouse(v_r.user_id),
          jsonb_build_object('status', v_r.status), jsonb_build_object('status', 'cancelled', 'reason', v_reason));
  return 'cancelled';
end $$;

revoke all on function public.cancel_approved_leave(uuid, text) from public, anon;
grant execute on function public.cancel_approved_leave(uuid, text) to authenticated;

-- แจ้งเตือนใบลา (เหมือน 0039 · เพิ่มกรณีผู้อนุมัติยกเลิกใบที่อนุมัติแล้ว)
create or replace function public.leave_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := public.short_name(new.user_id);
  v_type text := coalesce((select label from public.dropdown_options where category = 'leave_type' and value = new.leave_type), new.leave_type);
  v_what text := 'ลา' || v_type || ' ' ||
                 case when new.period = 'hours'
                   then trim(to_char(new.hours, 'FM990.##')) || ' ชม. (' || public.thai_day(new.start_date) || ' '
                        || to_char(new.start_time, 'HH24:MI') || '–'
                        || to_char(new.start_time + make_interval(mins => round(new.hours * 60)::integer), 'HH24:MI') || ')'
                   else trim(to_char(new.days, 'FM990.0')) || ' วัน (' || public.thai_day(new.start_date)
                        || case when new.end_date > new.start_date then ' – ' || public.thai_day(new.end_date) else '' end || ')'
                 end;
  a uuid;
begin
  if tg_op = 'INSERT' then
    for a in select public.approvers_for(new.user_id) loop
      perform public.notify(a, 'leave_pending', 'ใบลารออนุมัติ: ' || v_name, v_what, '/leave/approvals', 'leave:' || new.id || ':new:' || a);
    end loop;
    return new;
  end if;
  if new.status = 'pending' and new.steps_done > old.steps_done then
    for a in select public.approvers_for(new.user_id, 4) loop
      perform public.notify(a, 'leave_pending', 'ใบลารอผู้จัดการอนุมัติ: ' || v_name, v_what, '/leave/approvals', 'leave:' || new.id || ':step2:' || a);
    end loop;
  elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
    perform public.notify(new.user_id, 'leave_result',
      case when new.status = 'approved' then 'ใบลาได้รับการอนุมัติแล้ว' else 'ใบลาไม่ได้รับการอนุมัติ' end, v_what, '/leave',
      'leave:' || new.id || ':' || new.status);
  elsif new.status = 'cancel_requested' and old.status <> 'cancel_requested' then
    for a in select public.approvers_for(new.user_id) loop
      perform public.notify(a, 'leave_pending', 'ขอยกเลิกใบลา: ' || v_name, v_what, '/leave/approvals', 'leave:' || new.id || ':cancelreq:' || a || ':' || extract(epoch from now())::bigint);
    end loop;
  elsif old.status = 'cancel_requested' and new.status in ('cancelled', 'approved') then
    perform public.notify(new.user_id, 'leave_result',
      case when new.status = 'cancelled' then 'อนุมัติการยกเลิกใบลาแล้ว' else 'ไม่อนุมัติการยกเลิกใบลา' end, v_what, '/leave',
      'leave:' || new.id || ':cancel:' || new.status || ':' || extract(epoch from now())::bigint);
  elsif old.status = 'approved' and new.status = 'cancelled' then
    -- 0052: ผู้อนุมัติยกเลิกใบลาที่อนุมัติแล้ว
    perform public.notify(new.user_id, 'leave_result', 'ใบลาที่อนุมัติแล้วถูกยกเลิก',
      v_what || coalesce(' · โดย ' || public.leave_actor_name(), ''), '/leave',
      'leave:' || new.id || ':cancelled_by_approver');
  end if;
  return new;
end $$;
