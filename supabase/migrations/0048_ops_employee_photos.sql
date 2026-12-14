-- =====================================================================
-- 0048: ส่งรูปพนักงานให้แอป Warehouse Ops (ผู้ใช้ขอ 13/12/2026 — ใช้แสดงในบอร์ดคะแนนทีมโหลด Dashboard 10)
--   ใช้รหัสลับเดิมของ Warehouse Ops (0038) · เฉพาะพนักงานที่ยังทำงานอยู่ของคลัง WH5 และ WH32 ที่มีรูป
--   ส่งออกได้เฉพาะ: รหัสพนักงาน + ที่อยู่ไฟล์รูป (ไม่มีข้อมูลอื่น)
--   ฟังก์ชันนี้เรียกได้เฉพาะฝั่งเซิร์ฟเวอร์ของแอปนี้ (/api/ops/employee-photos ใช้สิทธิ์ระบบ) — ผู้ใช้/คนนอกเรียกตรงไม่ได้
--   เซิร์ฟเวอร์จะสร้างลิงก์ชั่วคราว (5 นาที) ให้ Warehouse Ops ดาวน์โหลดรูปไปเก็บเอง · ที่เก็บ avatars ยังปิดเหมือนเดิม
-- ถอดกลับ: drop function public.ops_employee_photos(text);
-- รันซ้ำได้
-- =====================================================================

drop function if exists public.ops_employee_photos(text);
create function public.ops_employee_photos(p_token text)
returns table (employee_code text, path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops'
      and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์อ่านรูปพนักงาน' using errcode = '42501';
  end if;

  return query
  select p.employee_code, p.avatar_url
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id
  where w.code in ('WH5', 'WH32')
    and p.status = 'active'
    and p.employee_code is not null
    and p.avatar_url is not null
  order by p.employee_code;
end;
$$;
revoke all on function public.ops_employee_photos(text) from public, anon, authenticated;
grant execute on function public.ops_employee_photos(text) to service_role;

-- ---------- ตรวจผล (ควรได้ true ทุกบรรทัด) ----------
select 'มีฟังก์ชันส่งรูป (ตรวจรหัสลับในฟังก์ชัน)' as check_name,
       exists (select 1 from pg_proc where proname = 'ops_employee_photos' and prosecdef) as ok
union all
select 'ผู้ใช้ทั่วไป/คนนอกเรียกฟังก์ชันส่งรูปไม่ได้',
       not has_function_privilege('anon', 'public.ops_employee_photos(text)', 'execute')
       and not has_function_privilege('authenticated', 'public.ops_employee_photos(text)', 'execute')
union all
select 'ที่เก็บรูป avatars ยังเป็นแบบปิด',
       coalesce((select not public from storage.buckets where id = 'avatars'), true);
