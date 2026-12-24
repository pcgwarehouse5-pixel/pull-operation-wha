"use client";

// ป๊อปอัปยืนยันก่อนผู้อนุมัติยกเลิกใบลาที่อนุมัติแล้ว (ต้องใส่เหตุผล · เก็บชื่อผู้กดในฐานข้อมูล)
import { useState } from "react";
import { Alert, Button, Field, Modal, inputCls } from "../ui";

export function CancelLeaveModal({ name, what, when, started, busy, error, onClose, onOk }: {
  name: string;
  what: string;
  when: string;
  /** วันลาเริ่มไปแล้วหรือเป็นวันนี้ → เตือนเรื่องขาดงาน */
  started: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onOk: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal title="ยืนยันยกเลิกใบลา?" onClose={busy ? () => {} : onClose}>
      <div className="mb-3 rounded-xl bg-paper p-3 text-[15px]">
        <p className="font-bold text-brand">{name}</p>
        <p>{what}</p>
        <p className="num text-muted">{when}</p>
      </div>
      <ul className="mb-3 list-disc space-y-1 pl-5 text-[14px] text-muted">
        <li>วันลาคืนให้พนักงาน และพนักงานได้รับแจ้งเตือน</li>
        <li>ระบบบันทึกชื่อคุณ เวลา และเหตุผลไว้</li>
        <li>ยกเลิกแล้วย้อนกลับไม่ได้ ถ้าจะลาอีกต้องยื่นใบใหม่</li>
      </ul>
      {started && <div className="mb-3"><Alert tone="warning">วันลานี้ถึงกำหนดหรือผ่านมาแล้ว เมื่อยกเลิกจะกลับเป็นวันทำงานตามกะ ถ้าไม่มีเวลาเข้า-ออกจะขึ้น &quot;ขาดงาน&quot;</Alert></div>}
      <Field label="เหตุผลที่ยกเลิก (แจ้งให้พนักงานทราบ)">
        <textarea className={`${inputCls} min-h-20 py-2`} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" disabled={busy} onClick={onClose}>เก็บใบลาไว้</Button>
        <Button variant="danger" className="flex-1" disabled={busy || !reason.trim()} onClick={() => onOk(reason.trim())}>ยืนยันยกเลิกใบลา</Button>
      </div>
    </Modal>
  );
}
