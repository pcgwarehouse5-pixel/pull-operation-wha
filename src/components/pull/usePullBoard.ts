"use client";

// โหลดข้อมูลกระดานดึงคนของคลัง/วัน/กะ: ความต้องการต่อทักษะ + คลังกลาง + การจองเข้าคลังนี้
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { errText } from "@/lib/supabase";
import { loadBookings, loadEcomPlan, loadPool, loadRequirements, volumesFor } from "@/lib/pull-data";
import { requirementRows, skillRequirements, type Booking, type PoolPerson, type PullShift, type SkillReq } from "@/lib/pull";

/** ecom = แผนงาน ECOM ของวันนั้น (user_id → งาน) · null = โหลดไม่สำเร็จ */
export type BoardData = { reqs: SkillReq[]; pool: PoolPerson[]; bookings: Booking[]; ecom: Map<string, string> | null };

export function usePullBoard(wh: string, date: string, shift: PullShift) {
  const { demo } = useApp();
  const [data, setData] = useState<BoardData | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    if (!wh) return;
    let live = true;
    (async () => {
      try {
        let d: BoardData;
        if (demo) {
          const cfg = demo.previewPullConfig();
          const reqs = skillRequirements(cfg, wh, requirementRows(cfg, wh, date, shift, volumesFor(demo.previewPullWorkloads(), date, shift)));
          d = { reqs, pool: demo.previewPullPool(wh, date, shift), bookings: demo.previewPullBookings(wh, date, shift), ecom: demo.previewPullEcom() };
        } else {
          const [reqs, pool, bookings, ecom] = await Promise.all([loadRequirements(wh, date, shift), loadPool(wh, date, shift), loadBookings(wh, date, shift), loadEcomPlan(wh, date)]);
          d = { reqs, pool, bookings, ecom };
        }
        if (live) {
          setData(d);
          setErr("");
          setAt(new Date());
        }
      } catch (e) {
        if (live) setErr(errText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, wh, date, shift, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, setData, err, reload, at };
}

/**
 * กระดานของแต่ละคลัง (ใช้ในภาพรวม "ทุกคลัง" และการใช้คนร่วมกัน) · คลังกลางโหลดครั้งเดียว เพราะทุกคลังในหน่วยงานใช้ชุดเดียวกัน
 * สถานะในคลังกลางมองจากคลังแรก (ids[0]) · มองจากคลังอื่นใช้ poolFor()
 */
export type MultiBoard = { boards: { wh: string; reqs: SkillReq[]; bookings: Booking[] }[]; pool: PoolPerson[]; ecom: Map<string, string> | null };

export function usePullBoardAll(whs: string[], date: string, shift: PullShift) {
  const { demo } = useApp();
  const [data, setData] = useState<MultiBoard | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [at, setAt] = useState<Date | null>(null);
  const key = whs.join(",");

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (!ids.length) return;
    let live = true;
    (async () => {
      try {
        let d: MultiBoard;
        if (demo) {
          const cfg = demo.previewPullConfig();
          const vols = volumesFor(demo.previewPullWorkloads(), date, shift);
          d = {
            boards: ids.map((wh) => ({ wh, reqs: skillRequirements(cfg, wh, requirementRows(cfg, wh, date, shift, vols)), bookings: demo.previewPullBookings(wh, date, shift) })),
            pool: demo.previewPullPool(ids[0], date, shift),
            ecom: demo.previewPullEcom(),
          };
        } else {
          const [boards, pool, ecom] = await Promise.all([
            Promise.all(ids.map(async (wh) => {
              const [reqs, bookings] = await Promise.all([loadRequirements(wh, date, shift), loadBookings(wh, date, shift)]);
              return { wh, reqs, bookings };
            })),
            loadPool(ids[0], date, shift),
            loadEcomPlan(ids[0], date),
          ]);
          d = { boards, pool, ecom };
        }
        if (live) {
          setData(d);
          setErr("");
          setAt(new Date());
        }
      } catch (e) {
        if (live) setErr(errText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, key, date, shift, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, err, reload, at };
}
