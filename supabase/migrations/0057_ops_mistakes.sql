-- =====================================================================
-- 0057 การทำงานผิดพลาดของพนักงาน (ข้อมูลจากแอป Warehouse Ops แบบเรียลไทม์)
--   ผู้ใช้ขอ 25 ธ.ค. 2569
--   Warehouse Ops ส่งรายการมาทันทีที่มีคนบันทึก/แก้/ลบ (integrations/warehouse-ops/01_push_mistakes.sql) + ส่งทวนทุก 10 นาที
--   • พนักงานเห็นเฉพาะของตัวเอง และกดรับทราบเอง
--   • ไม่รับและไม่เก็บ "ใครเป็นคนลง" และช่องรายละเอียด (อาจมีชื่อคนอื่นอยู่ในข้อความ)
--   • อันดับของแต่ละตำแหน่ง ส่งออกแค่จำนวนครั้ง ไม่มีชื่อ/รหัส · ตำแหน่งที่มีคนน้อยไม่แสดง (เดาตัวคนได้)
--   • แก้/ลบต้นทาง → ของเดิมที่นี่เปลี่ยนตาม · เนื้อหาเปลี่ยน = ต้องรับทราบใหม่
--   เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   ย้อนกลับ: drop function public.ops_push_mistakes(text,timestamptz,date,jsonb), public.ack_my_mistakes(uuid[]), public.mistake_ranking(date);
--             drop table public.ops_mistakes, app_private.sync_state; delete from public.dropdown_options where category = 'mistake_cause';
--             delete from public.notifications where kind = 'mistake'; delete from public.app_settings where key = 'mistakes.min_people';
-- =====================================================================
create table public.ops_mistakes (
  id uuid primary key,                      -- รหัสเดียวกับรายการใน Warehouse Ops
  user_id uuid references public.profiles (id) on delete cascade, -- null = ยังหาพนักงานจากรหัสไม่เจอ
  employee_code text not null,
  incident_date date not null,
  queue_no text check (char_length(queue_no) <= 50),
  cause text not null check (char_length(cause) between 1 and 200),
  received_at timestamptz not null default now(),
  acked_at timestamptz,                     -- พนักงานกดรับทราบเมื่อไร (อ่านแล้ว ไม่ใช่ยอมรับผิด)
  removed_at timestamptz                    -- ต้นทางลบแล้ว
);
comment on table public.ops_mistakes is 'การทำงานผิดพลาด (สำเนาจาก Warehouse Ops) · เจ้าของเห็นของตัวเองเท่านั้น';
create index ops_mistakes_user on public.ops_mistakes (user_id, incident_date desc) where removed_at is null;
create index ops_mistakes_date on public.ops_mistakes (incident_date) where removed_at is null;

alter table public.ops_mistakes enable row level security;
revoke all on public.ops_mistakes from public, anon, authenticated;
grant select (id, user_id, incident_date, queue_no, cause, acked_at) on public.ops_mistakes to authenticated;
create policy ops_mistakes_own on public.ops_mistakes for select to authenticated
  using (user_id = (select auth.uid()) and removed_at is null);

-- สถานะการเชื่อมต่อของแต่ละชุดข้อมูล (ใช้เช็กว่าส่งมาล่าสุดเมื่อไร)
create table app_private.sync_state (
  topic text primary key,
  last_sent_at timestamptz,
  last_received_at timestamptz,
  row_count int,
  unmatched int
);
revoke all on app_private.sync_state from public, anon, authenticated;

insert into public.app_settings (key, effective_from, value, note) values
  ('mistakes.min_people', '2000-01-01', '3', 'อันดับการทำงานผิดพลาด: แสดงเฉพาะตำแหน่งที่มีพนักงานอย่างน้อยกี่คน (คนน้อยกว่านี้จะเดาได้ว่าเป็นใคร)')
on conflict do nothing;

-- สาเหตุ (ไทย = ค่าจาก Warehouse Ops · พม่าอยู่ใน extra.my แก้ได้ที่ ตั้งค่าตัวเลือก)
insert into public.dropdown_options (category, value, label, sort_order, extra)
select 'mistake_cause', v.th, v.th, v.ord, jsonb_build_object('my', v.my)
from (values
  (1, 'หยิบสินค้าผิด SKU', 'ကုန်ပစ္စည်း SKU မှားယူခြင်း'),
  (2, 'จำนวนผิด', 'အရေအတွက် မှားခြင်း'),
  (3, 'MFG / Lot ผิด', 'MFG / Lot မှားခြင်း'),
  (4, 'วาง Location ผิด', 'Location နေရာ မှားထားခြင်း'),
  (5, 'คีย์ข้อมูลในระบบผิด', 'စနစ်ထဲတွင် အချက်အလက် မှားထည့်ခြင်း'),
  (6, 'ลืมสแกน / ไม่ยืนยันในระบบ', 'စကင်ဖတ်ရန် မေ့ခြင်း / စနစ်တွင် အတည်မပြုခြင်း'),
  (7, 'โหลดสินค้าผิดคัน / ผิดปลายทาง', 'ကားမှား / ပို့ရမည့်နေရာ မှား၍ ကုန်တင်ခြင်း'),
  (8, 'อื่นๆ', 'အခြား')
) as v(ord, th, my)
on conflict (category, value) do nothing;

-- ---------- รับข้อมูลจาก Warehouse Ops ----------
-- ส่งมาเป็น "ภาพรวมทั้งหมดตั้งแต่ p_from": ส่งซ้ำได้ ไม่เกิดรายการซ้ำ · รายการที่หายไป = ถูกลบที่ต้นทาง
create function public.ops_push_mistakes(p_token text, p_sent_at timestamptz, p_from date, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_changed uuid[];
  v_removed uuid[];
  v_total int;
  v_unmatched int;
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops_push' and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์ส่งข้อมูล' using errcode = '42501';
  end if;
  if p_sent_at is null or p_sent_at > now() + interval '5 minutes' or p_from is null
     or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20000 then
    raise exception 'รูปแบบข้อมูลไม่ถูกต้อง' using errcode = '22023';
  end if;

  -- ทำทีละชุด และไม่ให้ชุดเก่าที่มาช้าทับชุดใหม่
  insert into app_private.sync_state (topic) values ('mistakes') on conflict do nothing;
  select s.last_sent_at into v_last from app_private.sync_state s where s.topic = 'mistakes' for update;
  if v_last is not null and p_sent_at < v_last then
    return jsonb_build_object('stale', true);
  end if;

  with src as (
    select distinct on (r.id) r.id, btrim(coalesce(r.code, '')) as code, r.incident_date,
           left(nullif(btrim(coalesce(r.queue_no, '')), ''), 50) as queue_no, left(btrim(r.cause), 200) as cause
    from jsonb_to_recordset(p_rows) as r(id uuid, code text, incident_date date, queue_no text, cause text)
    where r.id is not null and r.incident_date >= p_from and btrim(coalesce(r.cause, '')) <> ''
    order by r.id
  ), matched as (
    select s.*, p.id as user_id
    from src s
    left join public.profiles p on s.code <> '' and ltrim(lower(p.employee_code), '0') = ltrim(lower(s.code), '0')
  ), up as (
    insert into public.ops_mistakes as m (id, user_id, employee_code, incident_date, queue_no, cause)
    select x.id, x.user_id, x.code, x.incident_date, x.queue_no, x.cause from matched x
    on conflict (id) do update set
      user_id = excluded.user_id, employee_code = excluded.employee_code, incident_date = excluded.incident_date,
      queue_no = excluded.queue_no, cause = excluded.cause, removed_at = null,
      acked_at = case when (m.user_id, m.incident_date, m.queue_no, m.cause)
                           is distinct from (excluded.user_id, excluded.incident_date, excluded.queue_no, excluded.cause)
                      then null else m.acked_at end
    where (m.user_id, m.employee_code, m.incident_date, m.queue_no, m.cause, m.removed_at)
          is distinct from (excluded.user_id, excluded.employee_code, excluded.incident_date, excluded.queue_no, excluded.cause, null::timestamptz)
    returning m.id
  )
  select coalesce((select array_agg(up.id) from up), '{}'), (select count(*) from matched), (select count(*) from matched where user_id is null)
  into v_changed, v_total, v_unmatched;

  with gone as (
    update public.ops_mistakes m set removed_at = now()
    where m.removed_at is null and m.incident_date >= p_from
      and not exists (select 1 from jsonb_to_recordset(p_rows) as r(id uuid) where r.id = m.id)
    returning m.id
  )
  select coalesce(array_agg(gone.id), '{}') into v_removed from gone;

  -- สาเหตุใหม่ที่ยังไม่มีคำแปล: เพิ่มเข้าตัวเลือก รอหัวหน้าใส่ภาษาพม่า
  insert into public.dropdown_options (category, value, label, sort_order)
  select distinct 'mistake_cause', m.cause, m.cause, 900 from public.ops_mistakes m where m.id = any (v_changed)
  on conflict (category, value) do nothing;

  -- แจ้งเตือนเดิมของรายการที่ถูกแก้/ลบ/ย้ายคน ไม่ให้ค้าง
  if cardinality(v_changed) + cardinality(v_removed) > 0 then
    delete from public.notifications n
    where n.kind = 'mistake' and split_part(n.dedup_key, ':', 2) = any ((v_changed || v_removed)::text[]);
    perform public.notify(
      m.user_id, 'mistake', 'มีบันทึกการทำงานผิดพลาด กรุณากดรับทราบ',
      m.cause || coalesce(' / ' || (o.extra ->> 'my'), '') || ' · ' || public.thai_day(m.incident_date),
      '/mistakes', 'mistake:' || m.id)
    from public.ops_mistakes m
    left join public.dropdown_options o on o.category = 'mistake_cause' and o.value = m.cause
    where m.id = any (v_changed) and m.user_id is not null and m.acked_at is null;
  end if;

  update app_private.sync_state set last_sent_at = p_sent_at, last_received_at = now(), row_count = v_total, unmatched = v_unmatched
  where topic = 'mistakes';
  return jsonb_build_object('rows', v_total, 'changed', cardinality(v_changed), 'removed', cardinality(v_removed), 'unmatched', v_unmatched);
end $$;

-- ---------- พนักงานกดรับทราบของตัวเอง ----------
create function public.ack_my_mistakes(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  n int;
begin
  if v_me is null or public.my_role() is null then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้';
  end if;
  update public.ops_mistakes set acked_at = now()
  where user_id = v_me and id = any (p_ids) and acked_at is null and removed_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- อันดับของแต่ละตำแหน่ง (ไม่มีชื่อ) + อันดับของตัวเอง ----------
-- ครั้งเท่ากัน = อันดับเดียวกัน · นับเฉพาะพนักงานที่ทำงานอยู่ คลัง 5 และคลัง 32 รวมกัน
create function public.mistake_ranking(p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_from date := date_trunc('month', p_month)::date;
  v_min int := coalesce((public.setting('mistakes.min_people', v_from) #>> '{}')::int, 3);
  v_out jsonb;
begin
  if v_me is null or public.my_role() is null then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้';
  end if;
  with people as (
    select p.id, btrim(p.position) as pos
    from public.profiles p join public.warehouses w on w.id = p.warehouse_id
    where p.status = 'active' and w.code in ('WH5', 'WH32') and btrim(coalesce(p.position, '')) <> ''
  ), cnt as (
    select e.id, e.pos, count(*)::int as n
    from people e join public.ops_mistakes m on m.user_id = e.id
    where m.removed_at is null and m.incident_date >= v_from and m.incident_date < (v_from + interval '1 month')::date
    group by e.id, e.pos
  ), rk as (
    select c.*, dense_rank() over (partition by c.pos order by c.n desc)::int as r from cnt c
  ), top as (
    select x.pos, jsonb_agg(jsonb_build_object('rank', x.r, 'times', x.n, 'persons', x.persons) order by x.r) as ranks
    from (select rk.pos, rk.r, rk.n, count(*)::int as persons from rk where rk.r <= 3 group by rk.pos, rk.r, rk.n) x
    group by x.pos
  ), pos as (
    select e.pos, count(*)::int as people from people e group by e.pos having count(*) >= v_min
  )
  select jsonb_build_object(
    'min_people', v_min,
    'positions', coalesce((select jsonb_agg(jsonb_build_object('position', pos.pos, 'people', pos.people, 'ranks', coalesce(top.ranks, '[]'::jsonb)) order by pos.people desc, pos.pos)
                           from pos left join top on top.pos = pos.pos), '[]'::jsonb),
    'me', (select jsonb_build_object('position', e.pos, 'times', coalesce(rk.n, 0), 'rank', rk.r,
                                     'total', coalesce((select max(z.r) from rk z where z.pos = e.pos), 0))
           from people e left join rk on rk.id = e.id where e.id = v_me)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.ops_push_mistakes(text, timestamptz, date, jsonb), public.ack_my_mistakes(uuid[]), public.mistake_ranking(date) from public, anon, authenticated;
grant execute on function public.ops_push_mistakes(text, timestamptz, date, jsonb) to anon; -- ต้องมีรหัสลับ (ตรวจในฟังก์ชัน)
grant execute on function public.ack_my_mistakes(uuid[]), public.mistake_ranking(date) to authenticated;
