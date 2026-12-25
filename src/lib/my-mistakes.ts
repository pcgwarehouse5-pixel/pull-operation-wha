"use client";

// การทำงานผิดพลาดของฉัน (ข้อมูลมาจากแอป Warehouse Ops · migration 0057)
// จำไว้ในหน่วยความจำ ใช้ร่วมกันระหว่างหน้าต่างกดรับทราบกับหน้าเมนู · ฐานข้อมูลให้เห็นเฉพาะของตัวเอง
import { sb } from "./supabase";
import type { PreviewData } from "./preview";

export type Mistake = { id: string; incident_date: string; queue_no: string | null; cause: string; acked_at: string | null };
export type RankRow = { rank: number; times: number; persons: number };
export type MistakeRanking = {
  min_people: number;
  positions: { position: string; people: number; ranks: RankRow[] }[];
  me: { position: string; times: number; rank: number | null; total: number } | null;
};

export const MISTAKES_CHANGED = "wha-mistakes-changed";
type Demo = PreviewData | null;
let cache: { uid: string; rows: Promise<Mistake[]> } | null = null;

export function loadMyMistakes(uid: string, demo: Demo, fresh = false): Promise<Mistake[]> {
  if (cache?.uid === uid && (!fresh || demo)) return cache.rows;
  const rows = demo
    ? Promise.resolve(demo.PREVIEW_MISTAKES as Mistake[])
    : (async () => {
        const { data, error } = await sb()
          .from("ops_mistakes").select("id,incident_date,queue_no,cause,acked_at").eq("user_id", uid)
          .order("incident_date", { ascending: false }).order("id").limit(500);
        if (error) throw error;
        return data as Mistake[];
      })();
  cache = { uid, rows };
  rows.catch(() => {
    if (cache?.rows === rows) cache = null; // โหลดไม่สำเร็จ: ครั้งหน้าลองใหม่
  });
  return rows;
}

export async function ackMistakes(uid: string, ids: string[], demo: Demo): Promise<void> {
  const before = await loadMyMistakes(uid, demo);
  if (!demo) {
    const { error } = await sb().rpc("ack_my_mistakes", { p_ids: ids });
    if (error) throw error;
  }
  const now = new Date().toISOString();
  cache = { uid, rows: Promise.resolve(before.map((m) => (ids.includes(m.id) && !m.acked_at ? { ...m, acked_at: now } : m))) };
  window.dispatchEvent(new Event(MISTAKES_CHANGED));
}

export async function loadRanking(ym: string, demo: Demo): Promise<MistakeRanking> {
  if (demo) return demo.PREVIEW_RANKING as MistakeRanking;
  const { data, error } = await sb().rpc("mistake_ranking", { p_month: `${ym}-01` });
  if (error) throw error;
  return data as MistakeRanking;
}

export const unacked = (rows: Mistake[]) => rows.filter((m) => !m.acked_at);
