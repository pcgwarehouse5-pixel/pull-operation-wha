"use client";

// คะแนนทีมโหลด (ข้อมูลมาจากแอป Warehouse Ops · migration 0058)
import { sb } from "./supabase";
import type { PreviewData } from "./preview";
import type { ScoreRow } from "./loading-day";

export type LoadingBoards = { updated_at: string | null; lead: ScoreRow[]; crew: ScoreRow[] };

export async function loadLoadingScores(from: string, to: string, demo: PreviewData | null): Promise<LoadingBoards> {
  if (demo) return demo.PREVIEW_LOADING_SCORES as LoadingBoards;
  const { data, error } = await sb().rpc("loading_ranking", { p_from: from, p_to: to });
  if (error) throw error;
  return data as LoadingBoards;
}
