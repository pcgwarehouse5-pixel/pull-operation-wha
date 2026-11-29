"use client";

// บันทึกลาออก (ใช้ทั้งหน้าข้อมูลพนักงาน และปุ่ม "ลาออก" ในรายการทะเบียนพนักงาน)
import { useState } from "react";
import { Alert, Button, Field, Modal, inputCls } from "./ui";
import { api } from "@/lib/supabase";
const todayBangkok = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
import type { Employee } from "@/lib/types";

export function ResignDialog({ emp, demo, onClose, onDone }: { emp: Employee; demo: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [date, setDate] = useState(todayBangkok());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title={`บันทึกลาออก: ${emp.first_name_th}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="วันที่ลาออก (วันสุดท้ายที่ทำงาน)">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="เหตุผล" hint="เช่น ลาออกเอง, หมดสัญญา, ย้ายบริษัทรับเหมา">
          <textarea className={`${inputCls} min-h-24 py-2.5`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
        <Alert tone="warning">พนักงานจะล็อกอินไม่ได้ทันที ข้อมูลและประวัติยังอยู่ครบ คืนสภาพได้ภายหลัง</Alert>
        <p className="text-[13px] text-muted">หมายเหตุ: หน้านี้บันทึกสถานะในแอปเท่านั้น เรื่องเอกสารการเลิกจ้าง ค่าชดเชย และการแจ้งประกันสังคม ให้ดำเนินการตามขั้นตอนของฝ่ายบุคคล</p>
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button
            variant="danger"
            className="flex-1"
            disabled={busy || !date || !reason.trim()}
            onClick={async () => {
              setBusy(true);
              setErr("");
              try {
                if (!demo) await api("/api/employees", "POST", { action: "status", user_id: emp.id, status: "resigned", date, reason: reason.trim() });
                await onDone();
                onClose();
              } catch (e) {
                setErr((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {busy ? "กำลังบันทึก..." : "ยืนยันลาออก"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
