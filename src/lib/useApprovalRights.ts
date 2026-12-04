"use client";

// สิทธิ์อนุมัติคำขอรายคน (ใบลา / ขอแก้เวลา / OT) ถามจากฐานข้อมูล (approval_rights) ให้ตรงกับที่ตรวจตอนกดจริง
// หน่วยงานที่ตั้งลำดับอนุมัติตามตำแหน่ง (หน้าร้าน) ใช้ตำแหน่ง · หน่วยงานอื่นใช้ระดับบทบาทเหมือนเดิม
// ระหว่างรอผล (และโหมดดูดีไซน์) ใช้ระดับบทบาทไปก่อน
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { sb } from "./supabase";
import { ROLE_RANK, canApproveRole, type AppRole } from "./types";

export type ApprovalRight = { can: boolean; final: boolean };
type Row = { user_id: string; can: boolean; final: boolean };

export function useApprovalRights(userIds: string[]) {
  const { profile: me, demo } = useApp();
  const key = [...new Set(userIds)].sort().join(",");
  const [got, setGot] = useState<Map<string, ApprovalRight>>(() => new Map());

  useEffect(() => {
    if (demo || !key) return;
    let live = true;
    sb()
      .rpc("approval_rights", { p_users: key.split(",") })
      .then(({ data, error }) => {
        if (!live || error) return;
        setGot(new Map(((data ?? []) as Row[]).map((r) => [r.user_id, { can: r.can, final: r.final }])));
      });
    return () => {
      live = false;
    };
  }, [key, demo]);

  return useCallback(
    (userId: string, role: AppRole | null | undefined, sameWarehouse = true): ApprovalRight =>
      got.get(userId) ?? { can: userId !== me.id && canApproveRole(me.role, role ?? "employee", sameWarehouse), final: ROLE_RANK[me.role] >= 4 },
    [got, me.id, me.role],
  );
}
