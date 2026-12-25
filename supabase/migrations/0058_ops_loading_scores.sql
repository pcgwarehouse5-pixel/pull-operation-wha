-- =====================================================================
-- 0058 คะแนนทีมโหลด (ข้อมูลจากแอป Warehouse Ops แบบเรียลไทม์)
--   ผู้ใช้ขอ 25 ธ.ค. 2569: โชว์คะแนนการโหลดของแต่ละคน + อันดับ ทั้งหัวหน้าทีมโหลดและพนักงานทีมโหลดที่ร่วมโหลด
--   Warehouse Ops คิดคะแนนเอง (กติกาเดียวกับ Dashboard 9 และ 10) แล้วส่งยอดรายวันต่อคนมา
--     integrations/warehouse-ops/02_push_loading_scores.sql
--   • หัวหน้าทีมโหลด (lead) = โหลดร่วมกันหลายคน หารคะแนนเท่ากัน · พนักงานทีมโหลด (crew) = ทุกคนในตู้ได้คะแนนเต็ม
--   • ส่งมาเป็น "ภาพรวมของช่วงวัน" แทนที่ของเดิมในช่วงนั้นทั้งหมด (แก้/ลบงาน = คะแนนเปลี่ยนตาม)
--   • เห็นได้: พนักงานตำแหน่ง Team Load · คนที่มีคะแนน · หัวหน้าคลังขึ้นไป (คลัง 5 / คลัง 32)
--   • เป็นคะแนนผลงาน จึงแสดงชื่อได้ (ต่างจากการทำงานผิดพลาดที่ไม่แสดงชื่อ)
--   เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   ย้อนกลับ: drop function public.ops_push_loading_scores(text,timestamptz,date,date,jsonb), public.loading_ranking(date,date);
--             drop table public.ops_loading_scores; delete from app_private.sync_state where topic = 'loading_scores';
-- =====================================================================
create table public.ops_loading_scores (
  work_date date not null,                          -- วันทำงานของงานโหลด (08:00–07:59 · วันจันทร์เริ่ม 06:00)
  kind text not null check (kind in ('lead', 'crew')),
  person_key text not null,                         -- รหัสพนักงานในแอปนี้ หรือชื่อจาก Warehouse Ops ถ้าหาไม่เจอ
  user_id uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  score numeric(10, 3) not null check (score >= 0),
  units numeric(8, 3) not null check (units >= 0),  -- จำนวนตู้ (หารตามสัดส่วนถ้าหัวหน้าโหลดร่วมกัน)
  primary key (work_date, kind, person_key)
);
comment on table public.ops_loading_scores is 'คะแนนทีมโหลดรายวัน (สำเนาจาก Warehouse Ops) · อ่านผ่าน loading_ranking เท่านั้น';
create index ops_loading_scores_user on public.ops_loading_scores (user_id);

-- อ่าน/เขียนตรงไม่ได้ทุกบทบาท ต้องผ่านฟังก์ชันด้านล่าง
alter table public.ops_loading_scores enable row level security;
revoke all on public.ops_loading_scores from public, anon, authenticated;

-- ---------- รับข้อมูลจาก Warehouse Ops ----------
create function public.ops_push_loading_scores(p_token text, p_sent_at timestamptz, p_from date, p_to date, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_rows int;
  v_unmatched int;
begin
  if p_token is null or length(p_token) < 32 or not exists (
    select 1 from app_private.integration_tokens t
    where t.name = 'warehouse_ops_push' and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'ไม่มีสิทธิ์ส่งข้อมูล' using errcode = '42501';
  end if;
  if p_sent_at is null or p_sent_at > now() + interval '5 minutes' or p_from is null or p_to is null or p_to < p_from
     or p_to - p_from > 400 or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 30000 then
    raise exception 'รูปแบบข้อมูลไม่ถูกต้อง' using errcode = '22023';
  end if;

  -- ทำทีละชุด และไม่ให้ชุดเก่าที่มาช้าทับชุดใหม่ (ช่วงที่ตกหล่น รอบทวนจะส่งให้เอง)
  insert into app_private.sync_state (topic) values ('loading_scores') on conflict do nothing;
  select s.last_sent_at into v_last from app_private.sync_state s where s.topic = 'loading_scores' for update;
  if v_last is not null and p_sent_at < v_last then
    return jsonb_build_object('stale', true);
  end if;

  delete from public.ops_loading_scores s where s.work_date between p_from and p_to;
  with src as (
    select r.work_date, r.kind, btrim(coalesce(r.code, '')) as code,
           left(regexp_replace(btrim(coalesce(r.name, '')), '\s+', ' ', 'g'), 200) as name, r.score, r.units
    from jsonb_to_recordset(p_rows) as r(work_date date, kind text, code text, name text, score numeric, units numeric)
    where r.work_date between p_from and p_to and r.kind in ('lead', 'crew') and r.score >= 0 and r.units >= 0
  ), people as (
    select p.id, ltrim(lower(p.employee_code), '0') as code,
           regexp_replace(btrim(concat_ws(' ', btrim(p.first_name_th), nullif(btrim(p.last_name_th), ''))), '\s+', ' ', 'g') as name
    from public.profiles p join public.warehouses w on w.id = p.warehouse_id
    where w.code in ('WH5', 'WH32')
  ), one_name as ( -- จับคู่ด้วยชื่อได้เฉพาะชื่อ-นามสกุลที่มีคนเดียว
    select n.name, (array_agg(n.id))[1] as id from people n where n.name like '% %' group by n.name having count(*) = 1
  ), matched as (
    select s.*, coalesce(c.id, case when s.code = '' then n.id end) as user_id
    from src s
    left join people c on s.code <> '' and c.code = ltrim(lower(s.code), '0')
    left join one_name n on n.name = s.name
    where s.code <> '' or s.name <> ''
  )
  insert into public.ops_loading_scores (work_date, kind, person_key, user_id, name, score, units)
  select m.work_date, m.kind, coalesce(m.user_id::text, 'ops:' || coalesce(nullif(m.code, ''), m.name)), m.user_id,
         coalesce(max(nullif(m.name, '')), max(m.code)), sum(m.score), sum(m.units)
  from matched m
  group by 1, 2, 3, 4;
  get diagnostics v_rows = row_count;

  select count(distinct s.person_key)::int into v_unmatched from public.ops_loading_scores s where s.user_id is null;
  update app_private.sync_state set last_sent_at = p_sent_at, last_received_at = now(), row_count = v_rows, unmatched = v_unmatched
  where topic = 'loading_scores';
  return jsonb_build_object('rows', v_rows, 'unmatched', v_unmatched);
end $$;

-- ---------- อันดับในช่วงวันที่เลือก ----------
-- คะแนนเท่ากัน = อันดับเดียวกัน (1, 2, 2, 4) · ส่งออกเฉพาะชื่อ คะแนน จำนวนตู้ และ "แถวนี้คือฉัน"
create function public.loading_ranking(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_out jsonb;
begin
  if v_me is null or public.my_role() is null or not (
    (public.role_rank(public.my_role()) >= 2 and (public.is_global_role() or public.user_has_module(v_me, 'pull')))
    or exists (select 1 from public.profiles p join public.warehouses w on w.id = p.warehouse_id
               where p.id = v_me and w.code in ('WH5', 'WH32') and btrim(p.position) = 'Team Load')
    or exists (select 1 from public.ops_loading_scores s where s.user_id = v_me)
  ) then
    raise exception 'ไม่มีสิทธิ์ดูคะแนนทีมโหลด' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = '22023';
  end if;
  with total as (
    select s.kind, s.person_key, s.user_id, max(s.name) as ops_name, sum(s.score) as score, sum(s.units) as units
    from public.ops_loading_scores s
    where s.work_date between p_from and p_to
    group by s.kind, s.person_key, s.user_id
  ), ranked as (
    select t.kind, t.user_id, round(t.score, 2) as score, round(t.units, 2) as units,
           coalesce(nullif(btrim(concat_ws(' ', btrim(p.first_name_th), nullif(btrim(p.last_name_th), ''))), ''), t.ops_name) as name,
           rank() over (partition by t.kind order by round(t.score, 2) desc)::int as r
    from total t left join public.profiles p on p.id = t.user_id
  ), board as (
    select k.kind, jsonb_agg(jsonb_build_object('rank', k.r, 'name', k.name, 'score', k.score, 'units', k.units,
                                                'me', coalesce(k.user_id = v_me, false)) order by k.r, k.units desc, k.name) as list
    from ranked k group by k.kind
  )
  select jsonb_build_object(
    'updated_at', (select s.last_received_at from app_private.sync_state s where s.topic = 'loading_scores'),
    'lead', coalesce((select b.list from board b where b.kind = 'lead'), '[]'::jsonb),
    'crew', coalesce((select b.list from board b where b.kind = 'crew'), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.ops_push_loading_scores(text, timestamptz, date, date, jsonb), public.loading_ranking(date, date) from public, anon, authenticated;
grant execute on function public.ops_push_loading_scores(text, timestamptz, date, date, jsonb) to anon; -- ต้องมีรหัสลับ (ตรวจในฟังก์ชัน)
grant execute on function public.loading_ranking(date, date) to authenticated;
