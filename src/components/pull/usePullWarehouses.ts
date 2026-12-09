"use client";

// คลังที่ใช้ในหน้า Pull: คลังที่เลือกดูได้ / คลังที่จองคนได้ / คลังที่ใช้คนร่วมกัน (หน่วยงานเดียวกัน)
//   หัวหน้า/แอดมินคลัง ดูบอร์ดและการจองของอีกคลังในหน่วยงานเดียวกันได้ แต่จองได้เฉพาะคลังที่ตัวเองดูแล
import { useCallback, useMemo } from "react";
import { useApp } from "@/components/AuthProvider";
import { isGlobal } from "@/lib/types";
import { peerWarehouses, pullViewWarehouses } from "@/lib/pull-group";

export function usePullWarehouses() {
  const { profile, warehouses, myWarehouseIds, units } = useApp();
  const global = isGlobal(profile.role);
  const pullUnits = useMemo(() => new Set(units.filter((u) => u.modules.includes("pull")).map((u) => u.id)), [units]);
  const whs = useMemo(() => pullViewWarehouses(warehouses, myWarehouseIds, global, pullUnits), [warehouses, myWarehouseIds, global, pullUnits]);
  /** คลังที่ตัวเองดูแล (กรอกยอดงาน/จองคนได้) */
  const mine = useMemo(() => (global ? whs : whs.filter((w) => myWarehouseIds.includes(w.id))), [global, whs, myWarehouseIds]);
  const canBook = useCallback((wh: string) => global || myWarehouseIds.includes(wh), [global, myWarehouseIds]);
  const peersOf = useCallback((wh: string) => peerWarehouses(warehouses, pullUnits, wh), [warehouses, pullUnits]);
  return { whs, mine, canBook, peersOf, pullUnits };
}
