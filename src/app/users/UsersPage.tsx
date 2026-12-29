"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, inputCls } from "@/components/ui";
import { PageHelper } from "@/components/Puinun";
import { Icon } from "@/components/Icon";
import { api, errText, fetchAll, sb } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";
import { ROLES, ROLE_LABEL, ROLE_RANK, assignableRoles, fullName, isGlobal, type AppRole, type Profile, type Warehouse } from "@/lib/types";

type Hr = { office: boolean } | null;
type Row = Profile & { extra: string[]; hr: Hr };

const ROLE_TONE: Record<AppRole, "slate" | "blue" | "green" | "amber" | "red"> = {
  employee: "slate",
  supervisor: "blue",
  admin: "green",
  dept_manager: "amber",
  division_manager: "amber",
  deputy_gm: "amber",
  gm: "amber",
  executive: "amber",
  super_admin: "red",
};

// "HR" ในช่องบทบาท = พนักงาน + สิทธิ์ HR แบบบัญชีออฟฟิศ (set_hr_access) ไม่ใช่บทบาทใหม่ในฐานข้อมูล จึงไม่กระทบลำดับอนุมัติลา/OT
type Pick = AppRole | "hr";
const HR_LABEL = "HR (ออฟฟิศ)";
const HR_NOTE = "กรอกและแก้วันหมดอายุเอกสาร MOU และรับคำตอบจากพนักงานได้ทุกคลังในหน่วยงาน · ไม่ต้องลงเวลา ไม่แสดงในตารางกะ และไม่มีสิทธิ์อนุมัติลา/OT";
const isHrOffice = (r: Row) => r.role === "employee" && !!r.hr?.office;
const roleOf = (p: Pick): AppRole => (p === "hr" ? "employee" : p);
const RoleOptions = ({ roles, withHr }: { roles: AppRole[]; withHr: boolean }) =>
  roles.map((r) => (
    <Fragment key={r}>
      <option value={r}>{ROLE_LABEL[r]}</option>
      {r === "employee" && withHr && <option value="hr">{HR_LABEL}</option>}
    </Fragment>
  ));

export default function UsersPage() {
  const { profile: me, warehouses, allWarehouses, myWarehouseIds, scope, preview, demo } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [wh, setWh] = useState("");
  const [role, setRole] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [resetting, setResetting] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");

  // คลังที่ฉันจัดการได้ (ตรงกับ can_manage_warehouse ในฐานข้อมูล)
  const manageable = useMemo(
    // ใช้ทุกคลังเสมอ: ฟอร์มสิทธิ์บันทึก "คลังเพิ่มเติม" ทั้งชุด ถ้ากรองตามมุมมอง คลังของอีกหน่วยงานจะหาย
    () => (isGlobal(me.role) ? allWarehouses : allWarehouses.filter((w) => myWarehouseIds.includes(w.id))),
    [me.role, allWarehouses, myWarehouseIds],
  );
  const canManage = useCallback(
    (t: Row) =>
      t.id !== me.id &&
      (isGlobal(me.role) || (!!t.warehouse_id && myWarehouseIds.includes(t.warehouse_id))) &&
      (me.role === "super_admin" || ROLE_RANK[t.role] < ROLE_RANK[me.role]),
    [me, myWarehouseIds],
  );

  const load = useCallback(async () => {
    if (demo) {
      setRows(demo.PREVIEW_USERS.filter((p) => inScope(scope, p.warehouse_id)).map((p, i) => ({ ...p, extra: [], hr: i === 2 ? { office: false } : null })));
      return;
    }
    try {
      const [ps, uw, hr] = await Promise.all([
        fetchAll<Profile>((from, to) => sb().from("profiles").select("*").order("employee_code").range(from, to)),
        fetchAll<{ user_id: string; warehouse_id: string }>((from, to) => sb().from("user_warehouses").select("user_id, warehouse_id").range(from, to)),
        sb().from("hr_users").select("user_id, office_only"), // เห็นครบเฉพาะผู้ดูแลระบบสูงสุด (คนอื่นเห็นของตัวเอง)
      ]);
      const hrOf = new Map((hr.data ?? []).map((h: { user_id: string; office_only: boolean }) => [h.user_id, { office: h.office_only }]));
      const all = ps.map((p) => ({ ...p, extra: uw.filter((x) => x.user_id === p.id).map((x) => x.warehouse_id), hr: hrOf.get(p.id) ?? null }));
      setRows(all.filter((r) => inScope(scope, r.warehouse_id) || r.extra.some((x) => inScope(scope, x))));
    } catch (e) {
      setErr(errText(e));
    }
  }, [demo, scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า
    load();
  }, [load]);

  const whCode = (id: string | null) => allWarehouses.find((w) => w.id === id)?.code ?? "-";
  const shown = (rows ?? []).filter((r) => {
    const s = q.trim().toLowerCase();
    if (s && !`${r.employee_code} ${r.first_name_th} ${r.last_name_th ?? ""} ${r.nickname ?? ""}`.toLowerCase().includes(s)) return false;
    if (wh && r.warehouse_id !== wh && !r.extra.includes(wh)) return false;
    if (role === "hr" ? !r.hr : role && (r.role !== role || isHrOffice(r))) return false;
    if (pendingOnly && !r.must_change_password) return false;
    return true;
  });
  const pending = (rows ?? []).filter((r) => r.must_change_password && r.status === "active").length;

  return (
    <AppShell title="ผู้ใช้และสิทธิ์" wide minRole="supervisor">
      <PageHelper pose="hello"
        title="ผู้ใช้และสิทธิ์"
        action={
          <Button onClick={() => setCreating(true)}>
            <Icon name="plus" size={20} /> เพิ่มผู้ใช้
          </Button>
        }
      >
        กำหนดบทบาท คลังที่ดูแล และรีเซ็ตรหัสผ่าน
      </PageHelper>

      {notice && <div className="mb-3"><Alert tone="success">{notice}</Alert></div>}
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}

      <Card className="mb-3">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <label className="relative block">
            <span className="sr-only">ค้นหา</span>
            <Icon name="search" size={20} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input className={`${inputCls} pl-10`} placeholder="ค้นหารหัส ชื่อ หรือชื่อเล่น" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
            <option value="">ทุกคลัง</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.code} {w.name}</option>
            ))}
          </select>
          <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} aria-label="บทบาท">
            <option value="">ทุกบทบาท</option>
            <RoleOptions roles={ROLES} withHr={me.role === "super_admin"} />
          </select>
        </div>
        <label className="mt-3 flex min-h-11 items-center gap-2 text-[15px]">
          <input type="checkbox" className="h-5 w-5" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />
          เฉพาะคนที่ยังไม่ได้ตั้งรหัสผ่านใหม่ ({pending.toLocaleString("th-TH")} คน)
        </label>
      </Card>

      {!rows ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Empty>ไม่พบผู้ใช้ตามเงื่อนไข</Empty>
      ) : (
        <>
          <p className="mb-2 px-1 text-[14px] text-muted">แสดง {shown.length.toLocaleString("th-TH")} จาก {rows.length.toLocaleString("th-TH")} คน</p>
          <ul className="grid gap-2 xl:grid-cols-2">
            {shown.map((r) => (
              <li key={r.id}>
                <Card className="!p-3.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="truncate font-semibold">
                        {fullName(r)} {r.nickname && <span className="font-normal text-muted">({r.nickname})</span>}
                      </p>
                      <p className="text-[14px] text-muted">
                        {r.employee_code} · {r.position ?? "ไม่ระบุตำแหน่ง"} · {whCode(r.warehouse_id)}
                        {r.extra.length > 0 && ` + ${r.extra.map(whCode).join(", ")}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isHrOffice(r) ? <Badge tone="blue">{HR_LABEL}</Badge> : <Badge tone={ROLE_TONE[r.role]}>{ROLE_LABEL[r.role]}</Badge>}
                      {r.hr && !isHrOffice(r) && <Badge tone="blue">+ สิทธิ์ HR</Badge>}
                      {r.status !== "active" && <Badge tone="red">ลาออก</Badge>}
                      {r.must_change_password && r.status === "active" && <Badge tone="amber">ยังไม่ตั้งรหัสใหม่</Badge>}
                    </div>
                    {canManage(r) && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>สิทธิ์</Button>
                        <Button size="sm" variant="secondary" onClick={() => setResetting(r)}>รีเซ็ตรหัส</Button>
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && (
        <AccessForm
          target={editing}
          myRole={me.role}
          manageable={manageable}
          preview={preview}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setNotice(`บันทึกสิทธิ์ของ ${editing.first_name_th} แล้ว`);
            await load();
          }}
        />
      )}
      {resetting && (
        <ResetPassword
          target={resetting}
          preview={preview}
          onClose={() => setResetting(null)}
          onDone={async () => {
            setNotice(`รีเซ็ตรหัสผ่านของ ${resetting.first_name_th} เป็นรหัสเริ่มต้นแล้ว เจ้าของบัญชีต้องตั้งรหัสใหม่ตอนเข้าครั้งถัดไป`);
            await load();
          }}
        />
      )}
      {creating && (
        <CreateUser
          myRole={me.role}
          manageable={manageable}
          preview={preview}
          onClose={() => setCreating(false)}
          onDone={async (code, hrError) => {
            setNotice(`เพิ่มผู้ใช้ ${code} แล้ว เข้าครั้งแรกด้วยรหัสผ่านเริ่มต้น และต้องตั้งรหัสใหม่`);
            setErr(hrError ? `เพิ่มบัญชี ${code} แล้ว แต่ยังไม่ได้สิทธิ์ HR (${hrError}) ให้กดปุ่ม "สิทธิ์" ของคนนี้ แล้วเลือกบทบาท ${HR_LABEL}` : "");
            await load();
          }}
        />
      )}
    </AppShell>
  );
}

function AccessForm({ target, myRole, manageable, preview, onClose, onSaved }: { target: Row; myRole: AppRole; manageable: Warehouse[]; preview: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [pick, setPick] = useState<Pick>(isHrOffice(target) ? "hr" : target.role);
  const role = roleOf(pick);
  const [home, setHome] = useState(target.warehouse_id ?? "");
  const [extra, setExtra] = useState<string[]>(target.extra.filter((x) => manageable.some((w) => w.id === x)));
  const [hrToo, setHrToo] = useState(!!target.hr && !isHrOffice(target)); // ทำงานคลังตามปกติ และช่วยงาน HR ด้วย
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const roles = assignableRoles(myRole);
  const multi = role === "supervisor" || role === "admin";
  const canHr = myRole === "super_admin" && target.status === "active"; // ฐานข้อมูลตรวจซ้ำใน set_hr_access

  async function save() {
    if (!home && !isGlobal(role)) return setErr("กรุณาเลือกคลังหลัก");
    setBusy(true);
    setErr("");
    try {
      if (!preview) {
        const { error } = await sb().rpc("set_user_access", {
          p_user: target.id,
          p_role: role,
          p_home: home || null,
          p_extra: multi ? extra.filter((x) => x !== home) : [],
        });
        if (error) throw error;
        const wantOffice = pick === "hr";
        const hr = wantOffice || hrToo;
        if (canHr && (hr !== !!target.hr || wantOffice !== !!target.hr?.office)) {
          const { error: he } = await sb().rpc("set_hr_access", { p_user: target.id, p_hr: hr, p_office: wantOffice });
          if (he) throw he;
        }
      }
      await onSaved();
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={`สิทธิ์ของ ${target.first_name_th} (${target.employee_code})`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="บทบาท">
          <select className={inputCls} value={pick} onChange={(e) => setPick(e.target.value as Pick)}>
            <RoleOptions roles={roles} withHr={canHr} />
          </select>
        </Field>
        {pick === "hr" && <Alert tone="info">{HR_NOTE}</Alert>}
        {isGlobal(role) && <Alert tone="info">{ROLE_LABEL[role]} เห็นและจัดการได้ทุกคลัง</Alert>}
        <Field label="คลังหลัก">
          <select className={inputCls} value={home} onChange={(e) => setHome(e.target.value)}>
            <option value="">{isGlobal(role) ? "ไม่ระบุ (ส่วนกลาง)" : "เลือกคลัง"}</option>
            {manageable.map((w) => (
              <option key={w.id} value={w.id}>{w.code} {w.name}</option>
            ))}
          </select>
        </Field>
        {multi && manageable.length > 1 && (
          <fieldset>
            <legend className="mb-1.5 text-[15px] font-semibold">ดูแลคลังเพิ่มเติม</legend>
            <div className="grid grid-cols-2 gap-2">
              {manageable
                .filter((w) => w.id !== home)
                .map((w) => (
                  <label key={w.id} className="flex min-h-11 items-center gap-2 rounded-xl px-3 ring-1 ring-line">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={extra.includes(w.id)}
                      onChange={(e) => setExtra((x) => (e.target.checked ? [...x, w.id] : x.filter((y) => y !== w.id)))}
                    />
                    {w.code}
                  </label>
                ))}
            </div>
          </fieldset>
        )}
        {canHr && pick !== "hr" && (
          <fieldset className="rounded-2xl p-3.5 ring-1 ring-line">
            <legend className="px-1 text-[15px] font-semibold">ช่วยงาน HR ด้วย</legend>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={hrToo} onChange={(e) => setHrToo(e.target.checked)} />
              <span>กรอกและแก้วันหมดอายุเอกสาร MOU และรับคำตอบจากพนักงานได้ โดยยังทำงานตามบทบาทข้างบน <span className="text-muted">(คนที่ทำ HR อย่างเดียว ให้เลือกบทบาท {HR_LABEL})</span></span>
            </label>
          </fieldset>
        )}
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "กำลังบันทึก..." : "บันทึก"}</Button>
        </div>
      </div>
    </Modal>
  );
}

function ResetPassword({ target, preview, onClose, onDone }: { target: Row; preview: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title="รีเซ็ตรหัสผ่าน" onClose={onClose}>
      <div className="space-y-4">
        <p>
          รีเซ็ตรหัสผ่านของ <b>{fullName(target)}</b> ({target.employee_code}) กลับเป็น<b>รหัสผ่านเริ่มต้น</b>
          ใช้เมื่อเจ้าของบัญชีลืมรหัส หรือมีคนอื่นเข้าบัญชีแทน
        </p>
        <Alert tone="warning">แจ้งเจ้าของบัญชีโดยตรง และให้เข้าระบบเพื่อตั้งรหัสใหม่ทันที</Alert>
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button
            variant="danger"
            className="flex-1"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr("");
              try {
                if (!preview) await api("/api/users", "POST", { action: "reset_password", user_id: target.id });
                await onDone();
                onClose();
              } catch (e) {
                setErr((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {busy ? "กำลังรีเซ็ต..." : "รีเซ็ตรหัสผ่าน"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function CreateUser({ myRole, manageable, preview, onClose, onDone }: { myRole: AppRole; manageable: Warehouse[]; preview: boolean; onClose: () => void; onDone: (code: string, hrError: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [wh, setWh] = useState(manageable.length === 1 ? manageable[0].id : "");
  const [pick, setPick] = useState<Pick>("employee");
  const role = roleOf(pick);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    if (!/^[A-Za-z0-9._-]{1,30}$/.test(code.trim())) return setErr("รหัสพนักงานใช้ได้เฉพาะ A-Z a-z 0-9 . _ -");
    if (!first.trim()) return setErr("กรุณาใส่ชื่อ");
    if (!wh && !isGlobal(role)) return setErr("กรุณาเลือกคลัง");
    setBusy(true);
    setErr("");
    try {
      let hrError = "";
      if (!preview) {
        const { id } = await api<{ id: string }>("/api/users", "POST", { action: "create", employee_code: code.trim(), first_name_th: first.trim(), last_name_th: last.trim(), warehouse_id: wh || null, role });
        if (pick === "hr") {
          const { error } = await sb().rpc("set_hr_access", { p_user: id, p_hr: true, p_office: true });
          if (error) hrError = errText(error);
        }
      }
      await onDone(code.trim(), hrError);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="เพิ่มผู้ใช้" onClose={onClose}>
      <div className="space-y-4">
        <Field label="รหัสพนักงาน" hint="ใช้เป็นชื่อเข้าระบบ">
          <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" maxLength={30} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ชื่อ">
            <input className={inputCls} value={first} onChange={(e) => setFirst(e.target.value)} />
          </Field>
          <Field label="นามสกุล">
            <input className={inputCls} value={last} onChange={(e) => setLast(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="คลัง">
            <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)}>
              <option value="">{isGlobal(role) ? "ส่วนกลาง" : "เลือกคลัง"}</option>
              {manageable.map((w) => (
                <option key={w.id} value={w.id}>{w.code}</option>
              ))}
            </select>
          </Field>
          <Field label="บทบาท">
            <select className={inputCls} value={pick} onChange={(e) => setPick(e.target.value as Pick)}>
              <RoleOptions roles={assignableRoles(myRole)} withHr={myRole === "super_admin"} />
            </select>
          </Field>
        </div>
        {pick === "hr" && <Alert tone="info">{HR_NOTE}</Alert>}
        <p className="text-[13px] text-muted">ข้อมูลพนักงานอื่นๆ (ตำแหน่ง ประเภทพนักงาน ทักษะ) จะแก้ได้ในหน้าทะเบียนพนักงาน (โมดูล 1)</p>
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "กำลังเพิ่ม..." : "เพิ่มผู้ใช้"}</Button>
        </div>
      </div>
    </Modal>
  );
}
