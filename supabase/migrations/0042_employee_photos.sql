-- =====================================================================
-- 0042 (ผู้ใช้ขอ 28 พ.ย. 2569): รูปพนักงาน แสดงแทนไอคอนการ์ตูนในผังตำแหน่ง
--   เก็บในที่เก็บแบบปิด "avatars" (ข้อมูลส่วนบุคคลตาม PDPA) · ไฟล์ = <รหัสผู้ใช้>/<สุ่ม>.webp
--   ใส่/เปลี่ยน/ลบ: เจ้าของรูป หรือแอดมินของคลังนั้นขึ้นไป
--   ดูได้: เจ้าของรูป · แอดมินของคลังนั้น · หัวหน้างานขึ้นไปในหน่วยงานเดียวกัน (ใช้จัดผังตำแหน่ง)
--   พนักงานด้วยกันไม่เห็นรูปกัน
-- ถอดกลับ: drop function public.photo_paths(uuid[]); update public.profiles set avatar_url = null;
--          ลบ policy avatars_* และ bucket avatars ใน Supabase (Storage)
-- =====================================================================

-- path รูปในที่เก็บ (เดิมคอลัมน์นี้ยังไม่ได้ใช้)
update public.profiles set avatar_url = null where avatar_url is not null and avatar_url !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$';
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_url is null or avatar_url ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$');

-- ใครดูรูปของคนนี้ได้
create function public.can_see_photo(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_owner = (select auth.uid())
    or public.can_manage_warehouse(public.profile_warehouse(p_owner))
    or (public.role_rank(public.my_role()) >= public.role_rank('supervisor') and public.shares_unit((select auth.uid()), p_owner)),
    false)
$$;

-- ใครเปลี่ยนรูปของคนนี้ได้
create function public.can_edit_photo(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_owner = (select auth.uid()) or public.can_manage_warehouse(public.profile_warehouse(p_owner)), false)
$$;

-- path รูปของหลายคน (เฉพาะคนที่ผู้เรียกดูรูปได้) → หน้าเว็บขอลิงก์ชั่วคราวไปแสดง
create function public.photo_paths(p_users uuid[]) returns table (user_id uuid, path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.avatar_url from public.profiles p
  where p.id = any (coalesce(p_users, '{}')) and p.avatar_url is not null and public.can_see_photo(p.id)
  limit 2000
$$;

revoke all on function public.can_see_photo(uuid), public.can_edit_photo(uuid), public.photo_paths(uuid[]) from public, anon;
grant execute on function public.can_see_photo(uuid), public.can_edit_photo(uuid), public.photo_paths(uuid[]) to authenticated;

-- ที่เก็บไฟล์ (ข้ามในฐานข้อมูลจำลองที่ไม่มี storage)
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute $p$
    create policy avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and public.can_see_photo(((storage.foldername(name))[1])::uuid))
  $p$;
  execute $p$
    create policy avatars_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and public.can_edit_photo(((storage.foldername(name))[1])::uuid))
  $p$;
  execute $p$
    create policy avatars_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and public.can_edit_photo(((storage.foldername(name))[1])::uuid))
  $p$;
end $$;
