"use client";

import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { errText, sb } from "@/lib/supabase";
import { isGlobal, noTimekeeping, type AppRole, type Profile, type Unit, type UnitModule, type Warehouse } from "@/lib/types";
import { setViewOnly } from "@/lib/view-only";
import { applyView, canViewAs, type ViewAs, type ViewScope } from "@/lib/view-scope";
import { seesLoadingScores, seesRtPerformance, type HrAccess } from "@/lib/nav";
import { loadPreviewData, previewAs, previewRole, previewUnit, type PreviewData } from "@/lib/preview";
import { Alert, Button, Loading } from "./ui";

type AppCtx = {
  session: Session;
  profile: Profile;
  warehouses: Warehouse[]; // ทุกคลัง (รวมที่ปิดใช้งาน)
  myWarehouseIds: string[]; // คลังหลัก + คลังเพิ่มเติมของฉัน
  units: Unit[]; // หน่วยงานที่ฉันเห็น (ผู้ดูแลระบบสูงสุดเห็นทุกหน่วยงาน)
  modules: UnitModule[]; // เมนูเสริมที่หน่วยงานของฉันใช้ได้ เช่น "pull"
  loadingTeam: boolean; // เห็นเมนูคะแนนทีมโหลด (มีคะแนนแล้ว หรือเป็น Team Load ของคลัง 5)
  rtTeam: boolean; // เห็นเมนูผลงาน (ตำแหน่ง RT และ OP คลัง 5 และ 32)
  hr: HrAccess; // สิทธิ์ HR: กรอกวันหมดอายุเอกสาร MOU (null = ไม่มีสิทธิ์)
  timekeeping: boolean; // ลงเวลา/อยู่ในตารางกะ (ไม่ใช่: ผู้จัดการฝ่ายขึ้นไป และบัญชี HR โดยเฉพาะ)
  // มุมมองของผู้ดูแลระบบสูงสุด (คนอื่นไม่มีผล)
  canSwitchView: boolean;
  allUnits: Unit[]; // ทุกหน่วยงาน ไม่กรองตามมุมมอง
  allWarehouses: Warehouse[]; // ทุกคลัง ไม่กรองตามมุมมอง (ใช้กับฟอร์มที่บันทึกทั้งชุด กันค่าของอีกหน่วยงานหาย)
  viewUnit: Unit | null; // หน่วยงานที่เลือกดู (null = ทุกหน่วยงาน)
  viewAs: ViewAs | null; // กำลังดูในมุมมองของพนักงานคนนี้ (อ่านอย่างเดียว)
  scope: ViewScope; // คลังที่แสดงในรายการรวม (null = ไม่กรอง)
  setViewUnit: (id: string | null) => void;
  setViewAs: (userId: string | null) => Promise<void>;
  preview: boolean;
  demo: PreviewData | null; // ข้อมูลสมมติ (มีเฉพาะโหมดดูดีไซน์ตอนพัฒนา)
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp ต้องใช้ภายใน AuthProvider");
  return v;
}

const PUBLIC_PATHS = ["/login", "/logout"];

/** ล้างการล็อกอินที่เก็บไว้ในเครื่องนี้ (คีย์ของ Supabase ขึ้นต้นด้วย sb-) */
export function clearAuthStorage() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("sb-")) localStorage.removeItem(k);
  } catch {}
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith("sb-")) sessionStorage.removeItem(k);
  } catch {}
}
const CHANGE_PASSWORD = "/change-password";

// มุมมองที่เลือกไว้ (เฉพาะบัญชีนี้) · หน่วยงานจำในเครื่องนี้ / มุมมองพนักงานจำเฉพาะแท็บนี้ ปิดแท็บแล้วหาย
const UNIT_KEY = "wha-view-unit";
const AS_KEY = "wha-view-as";
const local = () => localStorage;
const perTab = () => sessionStorage;
function readView(store: () => Storage, key: string, uid: string): string | null {
  try {
    const v = JSON.parse(store().getItem(key) ?? "null") as { uid?: string; id?: string } | null;
    return v?.uid === uid && typeof v.id === "string" ? v.id : null;
  } catch {
    return null;
  }
}
function saveView(store: () => Storage, key: string, uid: string, id: string | null) {
  try {
    if (id) store().setItem(key, JSON.stringify({ uid, id }));
    else store().removeItem(key);
  } catch {}
}

/** ข้อมูลของพนักงานที่จะดูในมุมมองของเขา (null = ไม่พบ หรือไม่อยู่ในหน่วยงานที่ดูได้) */
async function fetchViewAs(id: string, unit: Unit | null, warehouses: Warehouse[]): Promise<ViewAs | null> {
  const c = sb();
  const [p, uw] = await Promise.all([
    c.from("profiles").select("*").eq("id", id).maybeSingle(),
    c.from("user_warehouses").select("warehouse_id").eq("user_id", id),
  ]);
  if (p.error || uw.error) throw p.error ?? uw.error;
  const profile = p.data as Profile | null;
  if (!profile || !canViewAs(profile, unit, warehouses)) return null;
  const extra = (uw.data ?? []).map((r: { warehouse_id: string }) => r.warehouse_id);
  return { profile, warehouseIds: [...new Set([profile.warehouse_id, ...extra].filter(Boolean) as string[])] };
}

const codeOf = (list: Warehouse[], p: Profile) => list.find((w) => w.id === p.warehouse_id)?.code;

const viewKey = (v: { viewUnit: Unit | null; viewAs: ViewAs | null }) => `${v.viewUnit?.id ?? "all"}|${v.viewAs?.profile.id ?? ""}`;

type Loaded = { uid: string; profile: Profile | null; warehouses: Warehouse[]; myWarehouseIds: string[]; units: Unit[]; modules: UnitModule[]; hasLoadingScore: boolean; hr: HrAccess; viewUnitId: string | null; viewAs: ViewAs | null };

// ค่าที่ขึ้นต้นด้วย NEXT_PUBLIC_ ถูกฝังตอน build จึงรู้ได้ทันทีว่าตั้งค่าครบไหม
const CONFIG_ERROR =
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? ""
    : "ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY";

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ role: AppRole; data: PreviewData } | null>(null);
  const [demoView, setDemoView] = useState<{ unitId: string | null; as: ViewAs | null }>({ unitId: null, as: null });

  // อ่านโหมดดูดีไซน์จาก URL/เบราว์เซอร์ (มีเฉพาะฝั่งเบราว์เซอร์ จึงต้องอ่านหลังหน้าโหลด)
  useEffect(() => {
    const role = previewRole();
    const pending = role ? loadPreviewData() : null;
    if (!role || !pending) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- ค่าจาก URL และ sessionStorage
      setPreview(null);
      return;
    }
    let live = true;
    pending.then((data) => live && setPreview({ role, data }));
    return () => {
      live = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (CONFIG_ERROR) return;
    const client = sb();
    client.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = client.auth.onAuthStateChange((_ev, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const load = useCallback(async (uid: string) => {
    const c = sb();
    const [p, w, uw, un, md, ls, hr] = await Promise.all([
      c.from("profiles").select("*").eq("id", uid).maybeSingle(),
      c.from("warehouses").select("*").order("code"),
      c.from("user_warehouses").select("warehouse_id").eq("user_id", uid),
      c.from("units").select("id, code, name, modules, is_default").order("code"),
      c.rpc("my_modules"),
      c.rpc("has_loading_score"), // ใช้แค่เลือกว่าจะโชว์เมนู ผิดพลาดก็ยังเข้าแอปได้
      c.from("hr_users").select("office_only").eq("user_id", uid).maybeSingle(), // เหมือนกัน: ฐานข้อมูลตรวจสิทธิ์ซ้ำทุกครั้ง
    ]);
    const err = p.error || w.error || uw.error || un.error || md.error;
    if (err) throw err;
    const profile = p.data as Profile | null;
    const extra = (uw.data ?? []).map((r: { warehouse_id: string }) => r.warehouse_id);
    const warehouses = (w.data ?? []) as Warehouse[];
    const units = (un.data ?? []) as Unit[];
    // มุมมองที่เลือกค้างไว้ (เฉพาะผู้ดูแลระบบสูงสุด)
    const isSuper = profile?.role === "super_admin" && profile.status === "active";
    const viewUnit = isSuper ? (units.find((u) => u.id === readView(local, UNIT_KEY, uid)) ?? null) : null;
    const asId = viewUnit ? readView(perTab, AS_KEY, uid) : null;
    const viewAs = asId ? await fetchViewAs(asId, viewUnit, warehouses).catch(() => null) : null;
    if (!viewAs) saveView(perTab, AS_KEY, uid, null);
    setViewOnly(!!viewAs); // ต้องตั้งก่อนแสดงหน้า
    setLoaded({
      uid,
      viewUnitId: viewUnit?.id ?? null,
      viewAs,
      profile,
      warehouses,
      myWarehouseIds: [...new Set([profile?.warehouse_id, ...extra].filter(Boolean) as string[])],
      units,
      modules: (md.data ?? []) as UnitModule[],
      hasLoadingScore: ls.data === true,
      hr: hr.data ? { office: hr.data.office_only === true } : null,
    });
  }, []);

  // ยังไม่ล็อกอิน → ไปหน้าล็อกอิน
  useEffect(() => {
    if (session === null && !previewRole() && !PUBLIC_PATHS.includes(pathname)) router.replace("/login");
  }, [session, pathname, router]);

  const userKey = session === undefined ? "checking" : session ? session.user.id : "signed-out";
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลผู้ใช้จาก Supabase หลังล็อกอิน
    load(session.user.id).catch((e) => !cancelled && setError(errText(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey]);

  // ใช้ข้อมูลเฉพาะของผู้ใช้ที่ล็อกอินอยู่ตอนนี้ (ออกจากระบบ/สลับบัญชีแล้วไม่ค้างของเก่า)
  const data = session && loaded?.uid === session.user.id ? loaded : null;

  // ออกจากระบบต้องสำเร็จเสมอ แม้เน็ตในคลังช้า/หลุด:
  // ลองยกเลิกการล็อกอินที่เซิร์ฟเวอร์ก่อน (รอไม่เกิน 3 วินาที) แล้วล้างการล็อกอินในเครื่องนี้ทุกครั้ง
  // จากนั้นโหลดหน้าล็อกอินใหม่ทั้งหน้า (ไม่ค้างข้อมูลของบัญชีเดิมในหน่วยความจำ)
  const signOut = useCallback(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const c = sb();
    await Promise.race([c.auth.signOut().catch(() => null), wait(3000)]);
    await Promise.race([c.auth.signOut({ scope: "local" }).catch(() => null), wait(1000)]);
    clearAuthStorage(); // ล้างเองอีกชั้น เผื่อไลบรารีค้าง
    try {
      sessionStorage.removeItem(AS_KEY);
    } catch {}
    window.location.replace("/login");
  }, []);

  // ---------- มุมมองของผู้ดูแลระบบสูงสุด ----------
  const setViewUnit = useCallback(
    (id: string | null) => {
      if (process.env.NODE_ENV === "development" && preview) {
        setViewOnly(false);
        return setDemoView({ unitId: id, as: null });
      }
      if (!data || data.profile?.role !== "super_admin") return;
      saveView(local, UNIT_KEY, data.uid, id);
      saveView(perTab, AS_KEY, data.uid, null);
      setViewOnly(false);
      setLoaded({ ...data, viewUnitId: id, viewAs: null });
    },
    [data, preview],
  );

  const setViewAs = useCallback(
    async (userId: string | null) => {
      if (process.env.NODE_ENV === "development" && preview) {
        const p = preview.data.PREVIEW_USERS.find((u) => u.id === userId);
        setViewOnly(!!p);
        setDemoView((v) => ({ ...v, as: p ? { profile: p, warehouseIds: p.warehouse_id ? [p.warehouse_id] : [] } : null }));
        router.push("/");
        return;
      }
      if (!data || data.profile?.role !== "super_admin") return;
      const unit = data.units.find((u) => u.id === data.viewUnitId) ?? null;
      const viewAs = userId ? await fetchViewAs(userId, unit, data.warehouses) : null;
      if (userId && !viewAs) throw new Error("ดูในมุมมองของคนนี้ไม่ได้");
      saveView(perTab, AS_KEY, data.uid, userId);
      setViewOnly(!!viewAs);
      setLoaded({ ...data, viewAs });
      router.push("/");
    },
    [data, preview, router],
  );

  const viewed = useMemo(() => (data?.profile ? applyView({ ...data, profile: data.profile }, data.viewUnitId, data.viewAs, isGlobal) : null), [data]);

  // ยังใช้รหัสผ่านเริ่มต้นอยู่ → ต้องตั้งรหัสใหม่ก่อนใช้งานทุกหน้า
  const mustChange = !!data?.profile?.must_change_password;
  useEffect(() => {
    if (mustChange && pathname !== CHANGE_PASSWORD) router.replace(CHANGE_PASSWORD);
  }, [mustChange, pathname, router]);

  if (process.env.NODE_ENV === "development" && preview && !PUBLIC_PATHS.includes(pathname)) {
    const as = previewAs();
    const me = { ...preview.data.previewProfile(preview.role), ...(as === "mou" ? { employment_type: "mou" } : {}) };
    const demoHr = as === "hr" || as === "hr_office" ? { office: as === "hr_office" } : null;
    // จำลองหน่วยงาน: ?unit=shop = คนหน้าร้าน (ไม่มี Pull) · ผู้ดูแลระบบสูงสุดเห็นทุกหน่วยงาน
    const unitId = previewUnit() === "shop" ? "preview-unit-shop" : "preview-unit-wha";
    const all = preview.role === "super_admin";
    const units = preview.data.PREVIEW_UNITS.filter((u) => all || u.id === unitId);
    const whs = preview.data.PREVIEW_WAREHOUSES.filter((w) => all || w.unit_id === unitId);
    const home = whs.some((w) => w.id === me.warehouse_id) ? me.warehouse_id : (whs[0]?.id ?? null);
    const meInUnit = { ...me, warehouse_id: me.warehouse_id ? home : null };
    const v = applyView(
      { profile: meInUnit, warehouses: whs, myWarehouseIds: meInUnit.warehouse_id ? [meInUnit.warehouse_id] : [], units, modules: [...new Set(units.flatMap((u) => u.modules))] },
      demoView.unitId,
      demoView.as,
      isGlobal,
    );
    return (
      <Ctx.Provider
        value={{
          session: {} as Session,
          profile: v.profile,
          warehouses: v.warehouses,
          myWarehouseIds: v.myWarehouseIds,
          units: v.units,
          modules: v.modules,
          loadingTeam: seesLoadingScores(v.profile.position, codeOf(whs, v.profile), false),
          rtTeam: seesRtPerformance(v.profile.position, codeOf(whs, v.profile)),
          hr: v.viewAs ? null : demoHr,
          timekeeping: !noTimekeeping(v.profile.role) && !demoHr?.office,
          canSwitchView: all && units.length > 1,
          allUnits: units,
          allWarehouses: whs,
          viewUnit: v.viewUnit,
          viewAs: v.viewAs,
          scope: v.scope,
          setViewUnit,
          setViewAs,
          preview: true,
          demo: preview.data,
          reload: async () => {},
          signOut: async () => {},
        }}
      >
        <Fragment key={viewKey(v)}>{children}</Fragment>
      </Ctx.Provider>
    );
  }

  if (PUBLIC_PATHS.includes(pathname)) return <>{children}</>;
  if (CONFIG_ERROR) return <Centered><Alert tone="error">{CONFIG_ERROR}</Alert></Centered>;
  if (error)
    return (
      <Centered>
        <Alert tone="error">{error}</Alert>
        <Button className="mt-4 w-full" onClick={() => location.reload()}>ลองใหม่</Button>
      </Centered>
    );
  if (!session || !data) return <Loading />;
  if (!data.profile)
    return (
      <Centered>
        <Alert tone="warning">บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน กรุณาติดต่อแอดมินคลัง</Alert>
        <Button className="mt-4 w-full" variant="secondary" onClick={signOut}>ออกจากระบบ</Button>
      </Centered>
    );
  if (data.profile.status !== "active")
    return (
      <Centered>
        <Alert tone="warning">บัญชีนี้ถูกปิดใช้งานแล้ว กรุณาติดต่อแอดมินคลัง</Alert>
        <Button className="mt-4 w-full" variant="secondary" onClick={signOut}>ออกจากระบบ</Button>
      </Centered>
    );
  if (mustChange && pathname !== CHANGE_PASSWORD) return <Loading />;
  if (!viewed) return <Loading />;

  return (
    <Ctx.Provider
      value={{
        session,
        profile: viewed.profile,
        warehouses: viewed.warehouses,
        myWarehouseIds: viewed.myWarehouseIds,
        units: viewed.units,
        modules: viewed.modules,
        loadingTeam: seesLoadingScores(viewed.profile.position, codeOf(data.warehouses, viewed.profile), data.hasLoadingScore && !viewed.viewAs),
        rtTeam: seesRtPerformance(viewed.profile.position, codeOf(data.warehouses, viewed.profile)),
        hr: viewed.viewAs ? null : data.hr,
        timekeeping: !noTimekeeping(viewed.profile.role) && !(data.hr?.office && !viewed.viewAs),
        canSwitchView: data.profile.role === "super_admin" && data.units.length > 1,
        allUnits: data.units,
        allWarehouses: data.warehouses,
        viewUnit: viewed.viewUnit,
        viewAs: viewed.viewAs,
        scope: viewed.scope,
        setViewUnit,
        setViewAs,
        preview: false,
        demo: null,
        reload: () => load(session.user.id),
        signOut,
      }}
    >
      {/* เปลี่ยนมุมมอง = เริ่มหน้าใหม่ทั้งหน้า (ไม่ค้างคลัง/รายการของมุมมองเดิม) */}
      <Fragment key={viewKey(viewed)}>{children}</Fragment>
    </Ctx.Provider>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto mt-20 max-w-md px-4">{children}</div>;
}
