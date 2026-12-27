-- =====================================================================
-- 0063 ใบเตือนพนักงาน (แจ้งว่ามีใบเตือนรอเซ็นรับทราบ จากแอป Warehouse Ops)
--   ผู้ใช้ขอ 26 ธ.ค. 2569 · คู่กับ 0110 ของ Warehouse Ops (รันอันไหนก่อนก็ได้)
--   • เก็บเฉพาะ "มีใบเตือนของใคร วันที่ออก รับทราบแล้วหรือยัง" เพื่อเด้งเตือนและขึ้นกระดิ่ง
--   • เนื้อหาใบเตือนและลายเซ็นอยู่ที่ Warehouse Ops ที่เดียว หน้าจอขออ่านตอนเจ้าของเปิดเท่านั้น (/api/warnings)
--   • พนักงานเห็นเฉพาะของตัวเอง หัวหน้า/แอดมินไม่เห็นของคนอื่นในแอปนี้
--   เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   ย้อนกลับ: drop function public.ops_push_warnings(text,timestamptz,jsonb); drop table public.ops_warnings;
--             delete from public.notifications where kind = 'warning'; delete from app_private.sync_state where topic = 'warnings';
-- =====================================================================
create table public.ops_warnings (
  id uuid primary key,                      -- รหัสเดียวกับใบเตือนใน Warehouse Ops
  user_id uuid references public.profiles (id) on delete cascade, -- null = ยังหาพนักงานจากรหัสไม่เจอ
  employee_code text not null,
  issued_on date not null,
  acked_at timestamptz,
  received_at timestamptz not null default now()
);
comment on table public.ops_warnings is 'ใบเตือนที่ออกแล้ว (เฉพาะสถานะ ไม่มีเนื้อหา) จาก Warehouse Ops · เจ้าของเห็นของตัวเองเท่านั้น';
create index ops_warnings_user on public.ops_warnings (user_id, issued_on desc);

alter table public.ops_warnings enable row level security;
revoke all on public.ops_warnings from public, anon, authenticated;
grant select (id, user_id, issued_on, acked_at) on public.ops_warnings to authenticated;
create policy ops_warnings_own on public.ops_warnings for select to authenticated using (user_id = (select auth.uid()));

-- ส่งมาเป็นภาพรวมทั้งหมด: ส่งซ้ำได้ · ใบที่หายไป = หัวหน้ายกเลิก
create function public.ops_push_warnings(p_token text, p_sent_at timestamptz, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_total int;
  v_unmatched int;
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops_push' and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์ส่งข้อมูล' using errcode = '42501';
  end if;
  if p_sent_at is null or p_sent_at > now() + interval '5 minutes'
     or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20000 then
    raise exception 'รูปแบบข้อมูลไม่ถูกต้อง' using errcode = '22023';
  end if;

  insert into app_private.sync_state (topic) values ('warnings') on conflict do nothing;
  select s.last_sent_at into v_last from app_private.sync_state s where s.topic = 'warnings' for update;
  if v_last is not null and p_sent_at < v_last then return jsonb_build_object('stale', true); end if;

  insert into public.ops_warnings as w (id, user_id, employee_code, issued_on, acked_at)
  select distinct on (r.id) r.id, p.id, btrim(r.code), r.issued_on, r.acked_at
  from jsonb_to_recordset(p_rows) as r(id uuid, code text, issued_on date, acked_at timestamptz)
  left join public.profiles p on ltrim(lower(p.employee_code), '0') = ltrim(lower(btrim(r.code)), '0')
  where r.id is not null and r.issued_on is not null and ltrim(btrim(coalesce(r.code, '')), '0') <> ''
  order by r.id
  on conflict (id) do update set user_id = excluded.user_id, employee_code = excluded.employee_code, issued_on = excluded.issued_on, acked_at = excluded.acked_at
  where (w.user_id, w.employee_code, w.issued_on, w.acked_at) is distinct from (excluded.user_id, excluded.employee_code, excluded.issued_on, excluded.acked_at);
  delete from public.ops_warnings w
  where not exists (select 1 from jsonb_to_recordset(p_rows) as r(id uuid) where r.id = w.id);

  -- รับทราบแล้ว / ยกเลิก / ย้ายคน: กระดิ่งไม่ค้าง
  delete from public.notifications n
  where n.kind = 'warning'
    and not exists (select 1 from public.ops_warnings w where w.id::text = split_part(n.dedup_key, ':', 2) and w.user_id = n.user_id and w.acked_at is null);
  perform public.notify(w.user_id, 'warning', 'คุณมีใบเตือน กรุณาเปิดอ่านและเซ็นรับทราบ',
                        'ออกเมื่อ ' || public.thai_day(w.issued_on) || ' / သတိပေးစာ ရှိသည်။ ဖွင့်ဖတ်ပြီး လက်မှတ်ထိုးပါ', '/mistakes', 'warning:' || w.id)
  from public.ops_warnings w
  where w.user_id is not null and w.acked_at is null
    and not exists (select 1 from public.notifications n where n.user_id = w.user_id and n.dedup_key = 'warning:' || w.id);

  select count(*), count(*) filter (where user_id is null) into v_total, v_unmatched from public.ops_warnings;
  update app_private.sync_state set last_sent_at = p_sent_at, last_received_at = now(), row_count = v_total, unmatched = v_unmatched where topic = 'warnings';
  return jsonb_build_object('rows', v_total, 'unmatched', v_unmatched);
end $$;
revoke all on function public.ops_push_warnings(text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.ops_push_warnings(text, timestamptz, jsonb) to anon; -- ต้องมีรหัสลับ (ตรวจในฟังก์ชัน)
