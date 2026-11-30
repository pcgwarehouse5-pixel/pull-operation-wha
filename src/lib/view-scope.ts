// มุมมองของผู้ดูแลระบบสูงสุด: สลับดูทีละหน่วยงาน หรือดูเหมือนพนักงานคนหนึ่ง (อ่านอย่างเดียว)
// เป็นตัวกรองหน้าจอเท่านั้น สิทธิ์จริงยังเป็นกฎในฐานข้อมูล · ทดสอบที่ tests/view-scope.test.mjs
import type { Profile, Unit, UnitModule, Warehouse } from "./types";

/** คลังที่แสดงในมุมมองนี้ (null = ไม่กรอง) · noWarehouse = รวมคนที่ไม่มีคลังหลัก (สังกัดหน่วยงานหลัก) */
export type ViewScope = { ids: string[]; noWarehouse: boolean } | null;

/** คนที่กำลังดูในมุมมองของเขา + คลังหลักและคลังเพิ่มเติม */
export type ViewAs = { profile: Profile; warehouseIds: string[] };

export type ViewBase = { profile: Profile; warehouses: Warehouse[]; myWarehouseIds: string[]; units: Unit[]; modules: UnitModule[] };
export type Viewed = ViewBase & { viewUnit: Unit | null; viewAs: ViewAs | null; scope: ViewScope };

export function inScope(scope: ViewScope, warehouseId: string | null | undefined): boolean {
  if (!scope) return true;
  return warehouseId ? scope.ids.includes(warehouseId) : scope.noWarehouse;
}

/** คนที่เปิดดูมุมมองได้: ทำงานอยู่ และคลังหลักอยู่ในหน่วยงานที่กำลังดู ซึ่งไม่ใช่หน่วยงานหลัก (ตอนนี้คือหน้าร้าน) */
export function canViewAs(p: Pick<Profile, "warehouse_id" | "status" | "role">, unit: Unit | null, warehouses: Warehouse[]): boolean {
  if (!unit || unit.is_default || p.status !== "active" || p.role === "super_admin") return false;
  return !!p.warehouse_id && warehouses.some((w) => w.id === p.warehouse_id && w.unit_id === unit.id);
}

/** ประกอบข้อมูลของแอปตามมุมมองที่เลือก · คนที่ไม่ใช่ผู้ดูแลระบบสูงสุดได้ข้อมูลเดิมเสมอ */
export function applyView(base: ViewBase, unitId: string | null, as: ViewAs | null, isGlobalRole: (r: Profile["role"]) => boolean): Viewed {
  const { profile, warehouses: all, myWarehouseIds, units, modules } = base;
  const plain: Viewed = { profile, warehouses: all, myWarehouseIds, units, modules, viewUnit: null, viewAs: null, scope: null };
  if (profile.role !== "super_admin") return plain;
  const unit = units.find((u) => u.id === unitId) ?? null;
  if (!unit) return plain;
  const warehouses = all.filter((w) => w.unit_id === unit.id);
  const unitIds = warehouses.map((w) => w.id);
  const inUnit = { warehouses, units: [unit], modules: [...unit.modules], viewUnit: unit };
  if (as && canViewAs(as.profile, unit, all)) {
    const mine = as.warehouseIds.filter((id) => unitIds.includes(id));
    return { ...inUnit, profile: as.profile, myWarehouseIds: mine, viewAs: as, scope: { ids: isGlobalRole(as.profile.role) ? unitIds : mine, noWarehouse: false } };
  }
  return { ...inUnit, profile, myWarehouseIds, viewAs: null, scope: { ids: unitIds, noWarehouse: unit.is_default } };
}
