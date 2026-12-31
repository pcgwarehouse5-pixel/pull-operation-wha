"use client";

// กฎลงเวลา / ลา / OT / เบี้ยขยัน / ค่าเดินทาง / แจ้งเตือน (หน้าตั้งค่า)
// ทุกค่ามีวันที่เริ่มใช้: เปลี่ยนค่า = เพิ่มค่าใหม่ ค่าเก่ายังใช้กับวันก่อนหน้า
// ผู้บริหาร/ผู้ดูแลระบบสูงสุดแก้กฎได้ · แอดมินคลังขึ้นไปตั้งโควตาวันลารายคนได้
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "./AuthProvider";
import { Alert, Badge, Button, Card, Field, Loading, Modal, inputCls } from "./ui";
import { EMP_COLS, empName, type Emp } from "./shifts/common";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";
import { useOptions } from "@/lib/useOptions";
import { thaiDate } from "@/lib/format";
import { isGlobal, isManager } from "@/lib/types";
import { DEFAULT_LIMITS } from "@/lib/ot-dashboard";
import { todayIso } from "@/lib/shifts";
import { parseForm, type TimesheetForm } from "@/lib/timesheet";
import { TimesheetFormFields } from "./TimesheetFormFields";

type Setting = { key: string; effective_from: string; value: unknown; note: string | null; created_at: string };
type Kind = "number" | "quota" | "types" | "rates" | "steps" | "dilrules" | "date" | "time" | "tsform" | "permin" | "fields" | "days";
type FieldDef = { k: string; label: string; max: number; codes?: boolean; tag?: string };
type Opt = { value: string; label: string };
type Meta = { key: string; label: string; unit?: string; hint: string; kind: Kind; min?: number; max?: number; source?: "leave" | "employment" | "position" | "warehouse"; group: string; fields?: FieldDef[] };
// holiday_normal = ชั่วโมงปกติวันหยุดประจำสัปดาห์ (OFF) · holiday_normal_hol = วันนักขัตฤกษ์ (ว่าง = ใช้ holiday_normal) · 0050
type Rates = Record<string, { workday?: number; holiday_normal?: number; holiday_normal_hol?: number; holiday_ot?: number }>;
type DilRules = { absent?: boolean; late?: boolean; no_punch?: boolean; leave_types?: string[] };

const LAW = "ตรวจกับ พ.ร.บ.คุ้มครองแรงงานฉบับล่าสุด (กรมสวัสดิการและคุ้มครองแรงงาน) ก่อนใช้";
const META: Meta[] = [
  { group: "ลงเวลา", key: "attendance.go_live_date", label: "วันเริ่มใช้ลงเวลาในแอป", hint: "ก่อนวันนี้ วันที่ไม่มีเวลาเข้า-ออกจะไม่นับเป็นขาดงาน ไม่แจ้งเตือน และไม่คิดเบี้ยขยัน (ตั้งเมื่อพร้อมให้พนักงานเริ่มกดลงเวลาจริง)", kind: "date" },
  { group: "ลงเวลา", key: "attendance.late_grace_minutes", label: "เวลาผ่อนผันก่อนนับว่าสาย", unit: "นาที", hint: "เข้างานช้ากว่าเวลาเริ่มกะไม่เกินค่านี้ ยังนับว่าปกติ", kind: "number", min: 0, max: 120 },
  { group: "ลงเวลา", key: "attendance.early_leave_grace_minutes", label: "เวลาผ่อนผันก่อนนับว่าออกก่อน", unit: "นาที", hint: "", kind: "number", min: 0, max: 120 },
  { group: "ลงเวลา", key: "attendance.no_out_after_hours", label: "เลยเวลาเลิกกะกี่ชั่วโมงจึงนับว่าลืมออก", unit: "ชั่วโมง", hint: "", kind: "number", min: 1, max: 12 },
  { group: "ลงเวลา", key: "attendance.max_gps_accuracy_m", label: "ความคลาดเคลื่อน GPS สูงสุดที่ยอมรับ", unit: "เมตร", hint: "รัศมีของแต่ละคลังตั้งในหน้า \"คลัง\"", kind: "number", min: 20, max: 1000 },
  { group: "ลงเวลา", key: "attendance.correction_max_days", label: "ขอแก้เวลาย้อนหลังได้ไม่เกิน", unit: "วัน", hint: "", kind: "number", min: 1, max: 90 },
  { group: "ลา", key: "leave.exec_approval_min_days", label: "ลาตั้งแต่กี่วันต้องให้ผู้จัดการแผนกขึ้นไปอนุมัติต่อ", unit: "วัน", hint: "ต่ำกว่านี้ หัวหน้างาน/แอดมินคลังอนุมัติจบได้เลย", kind: "number", min: 1, max: 60 },
  { group: "ลา", key: "leave.quota", label: "โควตาวันลาต่อปี (ค่ามาตรฐาน)", hint: `เว้นว่าง = ไม่จำกัด · ${LAW}`, kind: "quota", source: "leave" },
  { group: "ลา", key: "leave.hours_per_day", label: "ลาเป็นชั่วโมง: กี่ชั่วโมงนับเป็น 1 วันลา", unit: "ชั่วโมง", hint: "ใช้กับหน่วยงานที่เปิดเมนูลาเป็นชั่วโมง (หน้าร้าน) · ลาเป็นชั่วโมงได้ไม่ถึงค่านี้ ถ้าครบให้ลาเต็มวัน", kind: "number", min: 1, max: 12 },
  { group: "ลา", key: "leave.hour_step_minutes", label: "ลาเป็นชั่วโมง: ลาได้ทีละ", unit: "นาที", hint: "60 = ทีละ 1 ชั่วโมง · 30 = ทีละครึ่งชั่วโมง", kind: "number", min: 15, max: 240 },
  { group: "ลา", key: "leave.hourly_types", label: "ลาเป็นชั่วโมง: ประเภทลาที่ลาเป็นชั่วโมงได้", hint: "ตามแบบฟอร์มลางานหน้าร้าน: ป่วย / กิจ / พักผ่อน", kind: "types", source: "leave" },
  { group: "ลา", key: "leave.attachment_types", label: "ประเภทลาที่แนบเอกสารได้", hint: "ใบรับรองแพทย์เป็นข้อมูลสุขภาพ (ข้อมูลอ่อนไหวตาม PDPA) เปิดเฉพาะที่จำเป็น", kind: "types", source: "leave" },
  { group: "OT", key: "ot.rates", label: "อัตรา OT แยกประเภทพนักงาน (เท่าของค่าจ้างต่อชั่วโมง)", hint: `"ค่าเริ่มต้น" ใช้กับประเภทที่ไม่ได้ตั้งเฉพาะ · ${LAW}`, kind: "rates", source: "employment" },
  { group: "OT", key: "ot.min_minutes", label: "ไม่นับ OT ถ้าเกินเวลาเลิกกะไม่ถึง (แยกประเภทพนักงานได้)", unit: "นาที", hint: "ตามที่บริษัทเลือก (เกณฑ์นี้อาจถูกโต้แย้งได้ถ้าพนักงานทำงานจริงตามคำสั่ง และการตั้งต่างกันระหว่างลูกจ้างไทยกับต่างด้าวมีความเสี่ยง ปรึกษานักกฎหมายแรงงาน)", kind: "permin", source: "employment", min: 0, max: 240 },
  { group: "OT", key: "ot.round_minutes", label: "ปัดชั่วโมง OT ลงทีละ", unit: "นาที", hint: "", kind: "number", min: 1, max: 60 },
  {
    group: "OT", key: "ot.sunday_midnight", label: "กะวันเสาร์ทำต่อเลยเที่ยงคืน = OT วันอาทิตย์", kind: "fields",
    hint: "ชั่วโมง OT หลัง 00:00 ของวันอาทิตย์คิดอัตรา \"OT วันหยุด\" (3 เท่า) ส่วนก่อนเที่ยงคืนเป็น OT วันทำงาน · ใส่รหัสหน่วยงานที่ใช้กฎนี้ (หน้าร้าน = SHOP5) คั่นด้วยจุลภาค · เว้นว่าง = ไม่ใช้",
    fields: [{ k: "units", label: "รหัสหน่วยงานที่ใช้", max: 100, tag: "หน่วยงาน" }],
  },
  { group: "OT", key: "ot.break_minutes", label: "หักเวลาพักเมื่อทำงานวันหยุด", unit: "นาที", hint: "", kind: "number", min: 0, max: 120 },
  { group: "OT", key: "ot.break_after_minutes", label: "ทำงานวันหยุดครบกี่นาทีจึงหักพัก", unit: "นาที", hint: "", kind: "number", min: 0, max: 720 },
  { group: "OT", key: "ot.holiday_normal_hours", label: "ชั่วโมงปกติของการทำงานวันหยุด (กะที่ไม่มีเวลา เช่น OFF)", unit: "ชั่วโมง", hint: "ส่วนที่เกินคิดอัตรา OT วันหยุด", kind: "number", min: 1, max: 12 },
  { group: "OT", key: "ot.week_limit_hours", label: "Dashboard OT: เกินเกณฑ์เมื่อ OT ต่อสัปดาห์มากกว่า", unit: "ชั่วโมง", hint: `ยังไม่ตั้ง = ใช้ ${DEFAULT_LIMITS.limit} ชั่วโมง · นับจันทร์-อาทิตย์ รวมชั่วโมงทำงานวันหยุด · ใช้เตือนในหน้า Dashboard เท่านั้น ไม่มีผลกับการคิดค่าแรง · ${LAW}`, kind: "number", min: 1, max: 100 },
  { group: "OT", key: "ot.week_near_hours", label: "Dashboard OT: ใกล้เกณฑ์เมื่อ OT ต่อสัปดาห์ตั้งแต่", unit: "ชั่วโมง", hint: `ยังไม่ตั้ง = ใช้ ${DEFAULT_LIMITS.near} ชั่วโมง · ควรน้อยกว่าค่าเกินเกณฑ์`, kind: "number", min: 1, max: 100 },
  { group: "OT", key: "ot.max_hours_per_day", label: "เพดานชั่วโมงต่อวัน (กันคำนวณผิด)", unit: "ชั่วโมง", hint: "", kind: "number", min: 1, max: 24 },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "payroll.cutoff_day", label: "วันตัดรอบเงินเดือน", unit: "", hint: "0 = ทั้งเดือน (1–สิ้นเดือน) · 20 = รอบ 21 ของเดือนก่อน ถึง 20", kind: "number", min: 0, max: 28 },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "diligence.steps", label: "เบี้ยขยันขั้นบันได (บาท/เดือน)", hint: "เดือนที่ 1, 2, 3... ที่ไม่มีเหตุติดต่อกัน", kind: "steps" },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "diligence.rules", label: "เหตุที่ทำให้ไม่ได้เบี้ยขยัน", hint: "", kind: "dilrules", source: "leave" },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "diligence.employment_types", label: "ประเภทพนักงานที่ได้เบี้ยขยัน", hint: "ไม่เลือกเลย = ทุกประเภท", kind: "types", source: "employment" },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "diligence.excluded_warehouses", label: "คลังที่ไม่มีเบี้ยขยัน", hint: "พนักงานที่มีคลังหลักเป็นคลังที่เลือก จะไม่มีเบี้ยขยัน (เช่น หน้าร้านคลัง 5) · ไม่เลือกเลย = ทุกคลังมีเบี้ยขยัน", kind: "types", source: "warehouse" },
  { group: "เบี้ยขยัน/ค่าเดินทาง", key: "travel.rate_per_day", label: "ค่าเดินทางต่อวันที่มาทำงาน", unit: "บาท", hint: "เฉพาะพนักงานที่ติ๊ก \"ได้ค่าเดินทาง\" ในทะเบียน", kind: "number", min: 0, max: 5000 },
  {
    group: "ลา", key: "approval.position_levels", label: "ลำดับอนุมัติตามตำแหน่ง (ใบลา · ขอแก้เวลา · OT)", kind: "fields",
    hint: "ใส่ ตำแหน่ง=ระดับ คั่นด้วยจุลภาค · ตำแหน่งที่ไม่ใส่ = 0 (พนักงานทั่วไป) · อนุมัติได้เมื่อระดับสูงกว่าผู้ยื่นและอยู่หน่วยงานเดียวกัน · อนุมัติครั้งเดียวจบ · เว้นว่าง = ใช้ระดับบทบาทเหมือนเดิม",
    fields: [{ k: "SHOP5", label: "หน้าร้านคลัง 5", max: 500, codes: true, tag: "หน้าร้าน" }],
  },
  {
    group: "ลา", key: "approval.person_min_level", label: "ผู้อนุมัติขั้นต่ำรายคน (ใบลา · ขอแก้เวลา · OT)", kind: "fields",
    hint: "ใส่ รหัสพนักงาน=ระดับ คั่นด้วยจุลภาค เช่น 0008886=2 · คำขอของคนนี้ต้องให้ผู้มีระดับตำแหน่งถึงค่านี้อนุมัติ (ระดับตามช่องลำดับอนุมัติตามตำแหน่ง) · ไม่ทำให้คนนี้อนุมัติคนอื่นได้ · เว้นว่าง = ระดับถัดไปตามปกติ",
    fields: [{ k: "SHOP5", label: "หน้าร้านคลัง 5", max: 500, codes: true, tag: "หน้าร้าน" }],
  },
  { group: "ตารางกะ", key: "shifts.lead_positions", label: "ตำแหน่งที่อยู่ในตารางกะหัวหน้าคลัง", hint: "คนตำแหน่งนี้ (และผู้จัดการแผนก) แยกไปอยู่ตารางกะหัวหน้าคลัง ซึ่งแก้ได้เฉพาะผู้จัดการ", kind: "types", source: "position" },
  {
    group: "ตารางกะ", key: "shifts.ecom", label: "มอบหมายงาน ECOM ในตารางกะ", kind: "fields",
    hint: "ปุ่ม \"มอบหมายงาน ECOM\" ขึ้นเฉพาะคลังในรายการ · ติ๊กได้เฉพาะตำแหน่งในรายการ · หลายค่าคั่นด้วยจุลภาค · เปลี่ยนข้อความแล้วช่องที่มอบหมายไปแล้วใช้ข้อความเดิม",
    fields: [
      { k: "warehouses", label: "รหัสคลัง", max: 100, tag: "คลัง" },
      { k: "fill", label: "ตำแหน่งกลุ่มที่ 1", max: 300 },
      { k: "fill_text", label: "ข้อความของกลุ่มที่ 1", max: 60 },
      { k: "check", label: "ตำแหน่งกลุ่มที่ 2", max: 300 },
      { k: "check_text", label: "ข้อความของกลุ่มที่ 2", max: 60 },
    ],
  },
  { group: "Pull Operation", key: "pull.morning_meeting", label: "เวลาประชุมเริ่มงาน รอบเช้า", unit: "น.", hint: "หัวหน้าคลังจองคนก่อนประชุม · เปิดหน้า Pull ก่อนเวลานี้ ระบบเลือกกะเช้าวันนี้ให้ · แจ้งเตือนการจองบอกเวลานี้กับพนักงาน", kind: "time" },
  { group: "Pull Operation", key: "pull.night_meeting", label: "เวลาประชุมเริ่มงาน รอบดึก", unit: "น.", hint: "ตั้งแต่ประชุมเช้าถึงก่อนเวลานี้ ระบบเลือกกะดึกวันนี้ให้ · ตั้งแต่เวลานี้ เลือกกะเช้าพรุ่งนี้", kind: "time" },
  { group: "Pull Operation", key: "pull.morning_from_hour", label: "กะเช้า: เวลาเข้างานตั้งแต่", unit: "นาฬิกา", hint: "รหัสกะที่เริ่มงานตั้งแต่เวลานี้ ถึงเวลาด้านล่าง นับเป็นกะเช้า (ใช้แยกคนในคลังกลางตามกะ)", kind: "number", min: 0, max: 23 },
  { group: "Pull Operation", key: "pull.morning_to_hour", label: "กะเช้า: เวลาเข้างานถึง (รวมทั้งชั่วโมงนั้น)", unit: "นาฬิกา", hint: "เช่น 13 = เข้างานถึง 13:59 ยังเป็นกะเช้า หลังจากนั้นเป็นกะดึก", kind: "number", min: 0, max: 23 },
  {
    group: "แบบฟอร์มหน้าร้าน", key: "shop.shift_form", label: "ใบแจ้งตารางการปฏิบัติงาน (หน้าร้าน)", kind: "fields",
    hint: "พิมพ์ที่ รายงาน → ใบแจ้งตารางกะ · รหัสกะที่แสดงเป็นตัวเลข เช่น STD1=8 (กะอื่นแสดงชั่วโมงเข้างาน)",
    fields: [
      { k: "company", label: "ชื่อบริษัท (กรอบบนสุด)", max: 200 },
      { k: "title", label: "ชื่อฟอร์ม", max: 200 },
      { k: "group", label: "กลุ่มธุรกิจ", max: 100 },
      { k: "signer_name", label: "ชื่อผู้ลงนาม (ในวงเล็บ)", max: 100 },
      { k: "signer_title", label: "ตำแหน่งผู้ลงนาม", max: 100 },
      { k: "signer_role", label: "คำท้ายเส้นลงนาม", max: 50 },
      { k: "codes", label: "รหัสกะ = ตัวเลขในช่อง (คั่นด้วยจุลภาค เช่น STD1=8)", max: 300, codes: true },
      { k: "legend", label: "หมายเหตุท้ายฟอร์ม", max: 300 },
    ],
  },
  {
    group: "แบบฟอร์มหน้าร้าน", key: "shop.leave_form", label: "แบบฟอร์มลางาน (หน้าร้าน)", kind: "fields",
    hint: "พิมพ์ที่ รายงาน → แบบฟอร์มลางาน · สังกัดใช้แผนกในทะเบียนพนักงาน ถ้าว่างใช้ค่าด้านล่าง",
    fields: [
      { k: "group", label: "ข้อความมุมซ้ายบน", max: 100 },
      { k: "title", label: "ชื่อฟอร์ม", max: 100 },
      { k: "company", label: "บริษัท", max: 200 },
      { k: "dept", label: "สังกัด (เมื่อพนักงานไม่มีแผนก)", max: 100 },
    ],
  },
  { group: "ใบลงเวลา", key: "timesheet.form", label: "ข้อความในฟอร์มใบลงเวลา (MOU / คนงานรายวัน / คนไทย)", hint: "ใช้ตอนพิมพ์ใบลงเวลาในหน้ารายงาน · ชื่อบริษัท ชื่อฟอร์ม หมายเหตุท้ายฟอร์ม และ ฝ่าย/แผนก กับ UL ของแต่ละคลัง", kind: "tsform" },
  {
    group: "ใบลงเวลา", key: "timesheet.people", label: "พนักงานที่ใช้ฟอร์มใบลงเวลาต่างจากประเภทของตัวเอง", kind: "fields",
    hint: "ใส่รหัสพนักงาน คั่นด้วยจุลภาค · มีผลแค่แบบฟอร์มที่พิมพ์ ไม่เปลี่ยนประเภทพนักงาน อัตรา OT หรือเงิน",
    fields: [
      { k: "mou", label: "ใช้ฟอร์ม MOU", max: 1000, tag: "ฟอร์ม MOU" },
      { k: "daily", label: "ใช้ฟอร์มคนงานรายวัน", max: 1000, tag: "ฟอร์มคนงานรายวัน" },
      { k: "thai", label: "ใช้ฟอร์มคนไทย (เต็มเดือน)", max: 1000, tag: "ฟอร์มคนไทย" },
      { k: "thai15", label: "ใช้ฟอร์มคนไทย แต่พิมพ์รอบ 15 วัน (1–15 / 16–สิ้นเดือน)", max: 1000, tag: "ฟอร์มคนไทย รอบ 15 วัน" },
    ],
  },
  { group: "การทำงานผิดพลาด", key: "mistakes.min_people", label: "แสดงอันดับเฉพาะตำแหน่งที่มีพนักงานอย่างน้อย", unit: "คน", hint: "ตำแหน่งที่มีคนน้อยจะเดาได้ว่าเป็นใคร จึงไม่แสดง", kind: "number", min: 2, max: 20 },
  { group: "แจ้งเตือน", key: "notify.missing_in_minutes", label: "กะเริ่มแล้วกี่นาทียังไม่ลงเวลา จึงแจ้งเตือนพนักงาน", unit: "นาที", hint: "", kind: "number", min: 5, max: 240 },
  { group: "แจ้งเตือน", key: "notify.absent_streak_days", label: "ขาดงานติดต่อกันกี่วันทำงาน จึงแจ้งหัวหน้า/แอดมิน", unit: "วัน", hint: "เป็นการแจ้งให้ตรวจสอบเท่านั้น ไม่ได้ทำให้พ้นสภาพพนักงาน", kind: "number", min: 1, max: 14 },
  { group: "แจ้งเตือน", key: "notify.daily_hour", label: "เวลาส่งสรุปประจำวัน (ขาดงานติดต่อกัน / OT รออนุมัติ)", unit: "นาฬิกา", hint: "", kind: "number", min: 0, max: 23 },
  { group: "เอกสาร MOU", key: "mou_docs.remind_days", label: "เริ่มเตือนก่อน Passport / VISA / Work permit หมดอายุ", unit: "วัน", hint: "พนักงานเห็นหน้าต่างเตือนเมื่อเปิดแอป และเริ่มอยู่ในสรุปของหัวหน้าคลังและ HR", kind: "number", min: 1, max: 365 },
  { group: "เอกสาร MOU", key: "mou_docs.remind_days_report", label: "เริ่มเตือนก่อนครบกำหนดรายงานตัว 90 วัน", unit: "วัน", hint: "ช่วงวันที่ยื่นได้จริง ให้ HR ตรวจกับสำนักงานตรวจคนเข้าเมือง", kind: "number", min: 1, max: 89 },
  { group: "เอกสาร MOU", key: "mou_docs.repeat_days", label: "เตือนซ้ำเมื่อเหลือ", unit: "วัน", hint: "ใส่ได้หลายค่า เช่น 30, 15 · เว้นว่าง = ไม่เตือนซ้ำ · คนที่ตอบ HR แล้วไม่เด้งซ้ำในรอบนี้", kind: "days", min: 1, max: 365 },
  { group: "เอกสาร MOU", key: "mou_docs.popup_days", label: "แต่ละรอบเด้งเตือนกี่วัน", unit: "วัน", hint: "นับจากวันแรกที่พนักงานเห็น เด้งทุกครั้งที่เปิดแอป", kind: "number", min: 1, max: 30 },
  { group: "เอกสาร MOU", key: "mou_docs.daily_days", label: "เหลือไม่เกินกี่วัน จึงเตือนทุกวันจนกว่า HR จะแก้วันใหม่", unit: "วัน", hint: "รวมเอกสารที่หมดแล้ว", kind: "number", min: 0, max: 60 },
];
const GROUPS = [...new Set(META.map((m) => m.group))];

export function RulesManager() {
  const { profile: me, demo, allWarehouses: warehouses } = useApp(); // กฎกลาง: ใช้ทุกคลัง ไม่กรองตามมุมมอง
  const whOpts = useMemo<Opt[]>(() => warehouses.map((w) => ({ value: w.code, label: `${w.code} · ${w.name}` })), [warehouses]);
  const opts = useOptions(["leave_type", "employment_type", "position"]);
  const leaveTypes: Opt[] = (demo ? demo.PREVIEW_LEAVE_TYPES : (opts.leave_type ?? [])).filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }));
  const empTypes: Opt[] = (opts.employment_type ?? []).filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }));
  const positions: Opt[] = (opts.position ?? []).filter((o) => o.is_active).map((o) => ({ value: o.value, label: o.label }));
  const [rows, setRows] = useState<Setting[] | null>(null);
  const [edit, setEdit] = useState<Meta | null>(null);
  const [group, setGroup] = useState(GROUPS[0]);
  const [err, setErr] = useState("");
  const canEdit = isGlobal(me.role);
  const today = todayIso();

  const load = useCallback(async () => {
    if (demo) {
      return setRows([
        { key: "attendance.late_grace_minutes", effective_from: "2000-01-01", value: 0, note: null, created_at: "" },
        { key: "leave.quota", effective_from: "2000-01-01", value: { sick: 30, personal: 6, vacation: 6 }, note: null, created_at: "" },
        { key: "ot.rates", effective_from: "2000-01-01", value: { default: { workday: 1.5, holiday_normal: 1, holiday_ot: 3 }, daily_worker: { workday: 1.5, holiday_normal: 2, holiday_normal_hol: 1, holiday_ot: 3 }, mou: { workday: 1.5, holiday_normal: 2, holiday_normal_hol: 1, holiday_ot: 3 } }, note: null, created_at: "" },
        { key: "ot.min_minutes", effective_from: "2000-01-01", value: 60, note: null, created_at: "" },
        { key: "diligence.steps", effective_from: "2000-01-01", value: [300, 400, 500], note: null, created_at: "" },
        { key: "diligence.rules", effective_from: "2000-01-01", value: { absent: true, late: true, no_punch: true, leave_types: ["sick", "personal"] }, note: null, created_at: "" },
        { key: "travel.rate_per_day", effective_from: "2000-01-01", value: 30, note: null, created_at: "" },
        { key: "timesheet.form", effective_from: "2000-01-01", value: demo.PREVIEW_TIMESHEET_FORM, note: null, created_at: "" },
        { key: "timesheet.people", effective_from: "2000-01-01", value: demo.PREVIEW_TIMESHEET_PEOPLE_FORMS, note: null, created_at: "" },
      ]);
    }
    const { data, error } = await sb().from("app_settings").select("key, effective_from, value, note, created_at").order("key").order("effective_from", { ascending: false });
    if (error) setErr(errText(error));
    setRows((data ?? []) as Setting[]);
  }, [demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดแท็บ
    load();
  }, [load]);

  const optsOf = (m: Meta) => (m.source === "employment" ? empTypes : m.source === "position" ? positions : m.source === "warehouse" ? whOpts : leaveTypes);
  const labelIn = (list: Opt[], v: string) => (v === "default" ? "ค่าเริ่มต้น" : (list.find((t) => t.value === v)?.label ?? v));
  const show = (m: Meta, v: unknown): string => {
    if (v === undefined || v === null) return m.kind === "date" ? "ยังไม่ตั้ง (ยังไม่เริ่มนับ)" : "-";
    const list = optsOf(m);
    switch (m.kind) {
      case "number":
        return `${v} ${m.unit ?? ""}`;
      case "time":
        return `${v} ${m.unit ?? ""}`;
      case "days":
        return (v as number[]).length ? `${(v as number[]).join(" และ ")} ${m.unit ?? ""}` : "ไม่เตือนซ้ำ";
      case "date":
        return typeof v === "string" ? thaiDate(`${v}T12:00:00+07:00`) : "ยังไม่ตั้ง";
      case "types":
        return (v as string[]).map((x) => labelIn(list, x)).join(", ") || (m.source === "employment" ? "ทุกประเภท" : m.source === "warehouse" ? "ทุกคลังมีเบี้ยขยัน" : "ไม่มี");
      case "quota":
        return Object.entries(v as Record<string, number>).map(([k, n]) => `${labelIn(list, k)} ${n}`).join(" · ");
      case "steps":
        return (v as number[]).map((n) => n.toLocaleString("th-TH")).join(" → ") + " บาท";
      case "rates":
        return Object.entries(v as Rates)
          .map(([k, r]) => `${labelIn(list, k)}: วันทำงาน ${r.workday ?? "-"} / ทำงานวันหยุด ${r.holiday_normal ?? "-"}${r.holiday_normal_hol !== undefined ? ` (นักขัตฤกษ์ ${r.holiday_normal_hol})` : ""} / OT วันหยุด ${r.holiday_ot ?? "-"}`)
          .join(" · ");
      case "permin": {
        if (typeof v === "number") return `${v} นาที (ทุกประเภท)`;
        return Object.entries(v as Record<string, number>).map(([k, n]) => `${labelIn(list, k)} ${n}`).join(" · ") + " นาที";
      }
      case "fields": {
        const o = (v ?? {}) as Record<string, unknown>;
        return (m.fields ?? []).slice(0, 4).map((fd) => {
          const t = fd.codes ? codesText(o[fd.k]) : String(o[fd.k] ?? "");
          return t && fd.tag ? `${fd.tag}: ${t}` : t;
        }).filter(Boolean).join(" · ") || "-";
      }
      case "tsform": {
        const f = parseForm(v);
        const wh = Object.entries(f.wh).map(([k, w]) => `${k}: UL ${w.mou_ul || "-"} (MOU) / ${w.daily_ul || w.mou_ul || "-"} (รายวัน) / ${w.thai_ul || "-"} (คนไทย)`);
        return [`MOU: ${f.mou.company || "-"}`, `รายวัน: ${f.daily.company || "-"}`, `คนไทย: ${f.thai.company || "-"}`, ...wh].join(" · ");
      }
      case "dilrules": {
        const r = v as DilRules;
        const parts = [r.absent && "ขาด", r.late && "สาย", r.no_punch && "ลืมลงเวลา", ...(r.leave_types ?? []).map((x) => `ลา${labelIn(leaveTypes, x)}`)].filter(Boolean);
        return parts.join(", ") || "ไม่มี";
      }
    }
  };

  return (
    <div>
      {!canEdit && <div className="mb-3"><Alert tone="info">กฎเหล่านี้มีผลทุกคลัง แก้ได้เฉพาะผู้บริหารและผู้ดูแลระบบสูงสุด</Alert></div>}
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="กลุ่มกฎ">
        {GROUPS.map((g) => (
          <button key={g} role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={`min-h-10 rounded-full px-3.5 text-[14px] font-semibold ${group === g ? "bg-ink text-white" : "bg-white ring-1 ring-line"}`}>
            {g}
          </button>
        ))}
      </div>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : (
        <ul className="space-y-2">
          {META.filter((m) => m.group === group).map((m) => {
            const hist = rows.filter((r) => r.key === m.key);
            const current = hist.find((r) => r.effective_from <= today);
            const future = hist.filter((r) => r.effective_from > today);
            return (
              <li key={m.key}>
                <Card className="!p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{m.label}</p>
                      <p className="text-[15px] text-brand">{show(m, current?.value)}</p>
                      {current && current.effective_from > "2000-01-01" && <p className="text-[13px] text-muted">ใช้ตั้งแต่ {thaiDate(`${current.effective_from}T12:00:00+07:00`)}</p>}
                      {future.map((f) => (
                        <p key={f.effective_from} className="text-[13px] text-[#7a5410]">
                          จะเปลี่ยนเป็น {show(m, f.value)} ตั้งแต่ {thaiDate(`${f.effective_from}T12:00:00+07:00`)}
                        </p>
                      ))}
                      {m.hint && <p className="mt-1 text-[13px] text-muted">{m.hint}</p>}
                      {hist.length > 1 && (
                        <details className="mt-1 text-[13px] text-muted">
                          <summary className="cursor-pointer">ประวัติ ({hist.length})</summary>
                          <ul className="mt-1 space-y-0.5">
                            {hist.map((h) => (
                              <li key={h.effective_from}>
                                {h.effective_from === "2000-01-01" ? "ค่าเริ่มต้น" : thaiDate(`${h.effective_from}T12:00:00+07:00`)}: {show(m, h.value)}
                                {h.note ? ` (${h.note})` : ""}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                    {canEdit && <Button size="sm" variant="secondary" onClick={() => setEdit(m)}>เปลี่ยนค่า</Button>}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {group === "ลา" && isManager(me.role) && <QuotaOverrides types={leaveTypes} />}
      {edit && (
        <EditSetting
          meta={edit}
          current={rows?.find((r) => r.key === edit.key && r.effective_from <= today)?.value}
          options={optsOf(edit)}
          leaveTypes={leaveTypes}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function EditSetting({ meta, current, options, leaveTypes, onClose, onSaved }: { meta: Meta; current: unknown; options: Opt[]; leaveTypes: Opt[]; onClose: () => void; onSaved: () => void }) {
  const { demo, allWarehouses: warehouses } = useApp();
  const [ts, setTs] = useState<TimesheetForm>(() => parseForm(meta.kind === "tsform" ? current : null));
  const [num, setNum] = useState(String(meta.kind === "number" || meta.kind === "date" || meta.kind === "time" ? (current ?? "") : ""));
  const [quota, setQuota] = useState<Record<string, string>>(() =>
    Object.fromEntries(options.map((t) => [t.value, String((current as Record<string, number> | undefined)?.[t.value] ?? "")])),
  );
  const [sel, setSel] = useState<string[]>(Array.isArray(current) && meta.kind === "types" ? (current as string[]) : []);
  const [steps, setSteps] = useState(Array.isArray(current) && (meta.kind === "steps" || meta.kind === "days") ? (current as number[]).join(", ") : "");
  const [rates, setRates] = useState<Record<string, Record<string, string>>>(() => {
    const cur = (meta.kind === "rates" ? current : {}) as Rates;
    return Object.fromEntries(
      ["default", ...options.map((o) => o.value)].map((k) => [
        k,
        { workday: String(cur?.[k]?.workday ?? ""), holiday_normal: String(cur?.[k]?.holiday_normal ?? ""), holiday_normal_hol: String(cur?.[k]?.holiday_normal_hol ?? ""), holiday_ot: String(cur?.[k]?.holiday_ot ?? "") },
      ]),
    );
  });
  const [dil, setDil] = useState<DilRules>(() => (meta.kind === "dilrules" ? { ...(current as DilRules) } : {}));
  const [perMin, setPerMin] = useState<Record<string, string>>(() => {
    const cur = meta.kind === "permin" ? current : null;
    const obj = typeof cur === "number" ? { default: cur } : ((cur ?? {}) as Record<string, number>);
    return Object.fromEntries(["default", ...options.map((o) => o.value)].map((k) => [k, obj[k] === undefined ? "" : String(obj[k])]));
  });
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const o = (meta.kind === "fields" ? (current ?? {}) : {}) as Record<string, unknown>;
    return Object.fromEntries((meta.fields ?? []).map((fd) => [fd.k, fd.codes ? codesText(o[fd.k]) : String(o[fd.k] ?? "")]));
  });
  const [from, setFrom] = useState(todayIso);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  function build(): unknown | string {
    switch (meta.kind) {
      case "number": {
        const n = Number(num);
        if (num === "" || !Number.isFinite(n) || n < (meta.min ?? 0) || n > (meta.max ?? 1e6)) return `ใส่ตัวเลข ${meta.min ?? 0}–${meta.max}`;
        return n;
      }
      case "quota": {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(quota)) {
          if (v.trim() === "") continue;
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > 366) return "โควตาต้องเป็นตัวเลข 0–366";
          out[k] = n;
        }
        return out;
      }
      case "types":
        return sel;
      case "date":
        return /^\d{4}-\d{2}-\d{2}$/.test(num) ? num : null;
      case "time":
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(num) ? num : "ใส่เวลาแบบ ชั่วโมง:นาที เช่น 08:00";
      case "steps": {
        const list = steps.split(/[,\s]+/).filter(Boolean).map(Number);
        if (!list.length || list.some((n) => !Number.isFinite(n) || n < 0 || n > 100000)) return "ใส่จำนวนเงินคั่นด้วยจุลภาค เช่น 300, 400, 500";
        return list;
      }
      case "days": {
        const list = [...new Set(steps.split(/[,\s]+/).filter(Boolean).map(Number))].sort((a, b) => b - a);
        if (list.length > 5 || list.some((n) => !Number.isInteger(n) || n < (meta.min ?? 1) || n > (meta.max ?? 365))) return `ใส่จำนวนวัน ${meta.min}–${meta.max} คั่นด้วยจุลภาค ไม่เกิน 5 ค่า เช่น 30, 15`;
        return list;
      }
      case "rates": {
        const out: Rates = {};
        for (const [k, r] of Object.entries(rates)) {
          const vals = Object.entries(r).filter(([, v]) => v.trim() !== "");
          if (!vals.length) continue;
          if (k === "default" && ["workday", "holiday_normal", "holiday_ot"].some((f) => !r[f]?.trim())) return "ค่าเริ่มต้นต้องใส่ OT วันทำงาน / ทำงานวันหยุด / OT วันหยุด ให้ครบ";
          const o: Record<string, number> = {};
          for (const [f, v] of vals) {
            const n = Number(v);
            if (!Number.isFinite(n) || n < 0 || n > 10) return "อัตราต้องเป็นตัวเลข 0–10 เท่า";
            o[f] = n;
          }
          out[k] = o;
        }
        if (!out.default) return "ต้องมีค่าเริ่มต้น";
        return out;
      }
      case "tsform": {
        if (!ts.mou.company.trim() || !ts.daily.company.trim() || !ts.thai.company.trim()) return "ใส่ชื่อบริษัทของทั้ง 3 ฟอร์ม";
        const clean = (n: string[]) => n.map((x) => x.trim()).filter(Boolean);
        return { ...ts, mou: { ...ts.mou, notes: clean(ts.mou.notes) }, daily: { ...ts.daily, notes: clean(ts.daily.notes) }, thai: { ...ts.thai, notes: clean(ts.thai.notes) } };
      }
      case "dilrules":
        return { absent: !!dil.absent, late: !!dil.late, no_punch: !!dil.no_punch, leave_types: dil.leave_types ?? [] };
      case "permin": {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(perMin)) {
          if (v.trim() === "") continue;
          const n = Number(v);
          if (!Number.isFinite(n) || n < (meta.min ?? 0) || n > (meta.max ?? 1e6)) return `ใส่ตัวเลข ${meta.min ?? 0}–${meta.max} นาที`;
          out[k] = n;
        }
        if (out.default === undefined) return "ต้องมีค่าเริ่มต้น";
        return Object.keys(out).length === 1 ? out.default : out;
      }
      case "fields": {
        const out: Record<string, unknown> = {};
        for (const fd of meta.fields ?? []) {
          const v = (fields[fd.k] ?? "").trim().slice(0, fd.max);
          if (!fd.codes) {
            out[fd.k] = v;
            continue;
          }
          const codes: Record<string, string> = {};
          for (const part of v.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean)) {
            const [c, t] = part.split("=").map((x) => x.trim());
            if (!c || !t || c.length > 60 || t.length > 6) return `${fd.label}: เขียนแบบ ชื่อ=ค่า คั่นด้วยจุลภาค (ผิดที่ "${part}")`;
            codes[c] = t;
          }
          out[fd.k] = codes;
        }
        return out;
      }
    }
  }

  async function save() {
    setErr("");
    const value = build();
    if (typeof value === "string") return setErr(value);
    if (!from) return setErr("เลือกวันที่เริ่มใช้");
    if (demo) return onSaved();
    setBusy(true);
    const { error } = await sb().from("app_settings").upsert({ key: meta.key, effective_from: from, value, note: note.trim() || null }, { onConflict: "key,effective_from" });
    setBusy(false);
    if (error) return setErr(errText(error));
    onSaved();
  }

  const check = (on: boolean, set: () => void, label: string, k: string) => (
    <label key={k} className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="h-5 w-5 accent-brand" checked={on} onChange={set} />
      {label}
    </label>
  );

  return (
    <Modal title={meta.label} onClose={onClose}>
      <div className="space-y-3">
        {meta.kind === "number" && (
          <Field label={`ค่าใหม่${meta.unit ? ` (${meta.unit})` : ""}`}>
            <input type="number" inputMode="numeric" min={meta.min} max={meta.max} className={inputCls} value={num} onChange={(e) => setNum(e.target.value)} />
          </Field>
        )}
        {meta.kind === "time" && (
          <Field label="เวลาใหม่ (24 ชั่วโมง)">
            <input type="time" className={inputCls} value={num} onChange={(e) => setNum(e.target.value)} />
          </Field>
        )}
        {meta.kind === "date" && (
          <Field label="วันที่" hint="เว้นว่างแล้วบันทึก = กลับไปเป็นยังไม่เริ่มใช้">
            <input type="date" className={inputCls} value={num} onChange={(e) => setNum(e.target.value)} />
          </Field>
        )}
        {meta.kind === "quota" &&
          options.map((t) => (
            <Field key={t.value} label={`ลา${t.label} (วัน/ปี)`}>
              <input type="number" inputMode="decimal" min={0} max={366} className={inputCls} value={quota[t.value] ?? ""} placeholder="ไม่จำกัด" onChange={(e) => setQuota({ ...quota, [t.value]: e.target.value })} />
            </Field>
          ))}
        {meta.kind === "types" && options.map((t) => check(sel.includes(t.value), () => setSel(sel.includes(t.value) ? sel.filter((x) => x !== t.value) : [...sel, t.value]), t.label, t.value))}
        {meta.kind === "days" && (
          <Field label={`จำนวน${meta.unit ?? "วัน"} (คั่นด้วยจุลภาค)`} hint="เช่น 30, 15">
            <input className={inputCls} value={steps} onChange={(e) => setSteps(e.target.value)} inputMode="numeric" />
          </Field>
        )}
        {meta.kind === "steps" && (
          <Field label="จำนวนเงินแต่ละขั้น (บาท) คั่นด้วยจุลภาค">
            <input className={inputCls} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="300, 400, 500" />
          </Field>
        )}
        {meta.kind === "rates" && (
          <div className="space-y-3">
            {Object.keys(rates).map((k) => (
              <div key={k} className="rounded-xl p-3 ring-1 ring-line">
                <p className="mb-2 font-semibold">{k === "default" ? "ค่าเริ่มต้น (ทุกประเภทที่ไม่ได้ตั้งเฉพาะ)" : (options.find((o) => o.value === k)?.label ?? k)}</p>
                <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
                  {(
                    [
                      ["workday", "OT วันทำงาน"],
                      ["holiday_normal", "วันหยุดประจำสัปดาห์"],
                      ["holiday_normal_hol", "วันนักขัตฤกษ์"],
                      ["holiday_ot", "OT วันหยุด"],
                    ] as const
                  ).map(([f, l]) => (
                    <label key={f} className="text-[13px]">
                      {l}
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min={0}
                        max={10}
                        className={`${inputCls} !min-h-10`}
                        value={rates[k][f]}
                        placeholder={f === "holiday_normal_hol" ? "เท่าวันหยุด" : k === "default" ? "" : "ใช้ค่าเริ่มต้น"}
                        onChange={(e) => setRates({ ...rates, [k]: { ...rates[k], [f]: e.target.value } })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {meta.kind === "dilrules" && (
          <div>
            {check(!!dil.absent, () => setDil({ ...dil, absent: !dil.absent }), "ขาดงาน", "absent")}
            {check(!!dil.late, () => setDil({ ...dil, late: !dil.late }), "มาสาย (เกินเวลาผ่อนผัน)", "late")}
            {check(!!dil.no_punch, () => setDil({ ...dil, no_punch: !dil.no_punch }), "ลืมลงเวลาเข้า/ออก (ที่ยังไม่ได้แก้)", "no_punch")}
            <p className="mt-2 mb-1 text-[14px] font-semibold">ลาประเภทใดบ้างที่ทำให้ไม่ได้</p>
            {leaveTypes.map((t) =>
              check(
                (dil.leave_types ?? []).includes(t.value),
                () => {
                  const cur = dil.leave_types ?? [];
                  setDil({ ...dil, leave_types: cur.includes(t.value) ? cur.filter((x) => x !== t.value) : [...cur, t.value] });
                },
                `ลา${t.label}`,
                `l-${t.value}`,
              ),
            )}
          </div>
        )}
        {meta.kind === "permin" && (
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(perMin).map((k) => (
              <Field key={k} label={k === "default" ? "ค่าเริ่มต้น (นาที)" : `${options.find((o) => o.value === k)?.label ?? k} (นาที)`}>
                <input type="number" inputMode="numeric" min={meta.min} max={meta.max} className={inputCls} value={perMin[k]} placeholder={k === "default" ? "" : "ใช้ค่าเริ่มต้น"} onChange={(e) => setPerMin({ ...perMin, [k]: e.target.value })} />
              </Field>
            ))}
          </div>
        )}
        {meta.kind === "fields" &&
          (meta.fields ?? []).map((fd) => (
            <Field key={fd.k} label={fd.label}>
              {fd.k === "legend" ? (
                <textarea className={`${inputCls} min-h-20 py-2`} maxLength={fd.max} value={fields[fd.k]} onChange={(e) => setFields({ ...fields, [fd.k]: e.target.value })} />
              ) : (
                <input className={inputCls} maxLength={fd.max} value={fields[fd.k]} onChange={(e) => setFields({ ...fields, [fd.k]: e.target.value })} />
              )}
            </Field>
          ))}
        {meta.kind === "tsform" && (
          <TimesheetFormFields value={ts} onChange={setTs} warehouses={warehouses.filter((w) => w.is_active).map((w) => ({ code: w.code, name: w.name }))} />
        )}
        <Field label="เริ่มใช้ตั้งแต่วันที่" hint="วันก่อนหน้านี้ยังใช้ค่าเดิม (ไม่ย้อนแก้ข้อมูลเก่า)">
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="หมายเหตุ (เช่น เลขที่ประกาศบริษัท)">
          <input className={inputCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <Alert tone="error">{err}</Alert>}
      </div>
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onClose}>ยกเลิก</Button>
        <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "กำลังบันทึก..." : "บันทึก"}</Button>
      </div>
    </Modal>
  );
}

// ---------- โควตารายคน ----------
type Override = { user_id: string; year: number; leave_type: string; days: number; note: string | null; profiles: { employee_code: string; first_name_th: string; nickname: string | null; warehouse_id?: string | null } };

function QuotaOverrides({ types }: { types: { value: string; label: string }[] }) {
  const { profile: me, warehouses, myWarehouseIds, scope, demo } = useApp();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [rows, setRows] = useState<Override[] | null>(null);
  const [form, setForm] = useState(false);
  const [err, setErr] = useState("");
  const whIds = useMemo(() => (isGlobal(me.role) ? warehouses.map((w) => w.id) : myWarehouseIds), [me.role, warehouses, myWarehouseIds]);

  const load = useCallback(async () => {
    if (demo) return setRows([]);
    const { data, error } = await sb().from("leave_quota_overrides").select("*, profiles(employee_code, first_name_th, nickname, warehouse_id)").eq("year", year).order("user_id");
    if (error) setErr(errText(error));
    setRows(((data ?? []) as Override[]).filter((o) => inScope(scope, o.profiles.warehouse_id)));
  }, [demo, year, scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปลี่ยนปี
    load();
  }, [load]);

  async function remove(o: Override) {
    if (!confirm(`ลบโควตารายคนของ ${o.profiles.first_name_th} (กลับไปใช้ค่ามาตรฐาน)?`)) return;
    const { error } = await sb().from("leave_quota_overrides").delete().match({ user_id: o.user_id, year: o.year, leave_type: o.leave_type });
    if (error) return setErr(errText(error));
    load();
  }

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="font-bold text-brand">โควตาวันลารายคน ปี {year + 543}</h3>
        <select className={`${inputCls} !min-h-10 !w-auto`} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="ปี">
          {[year - 1, year, year + 1].map((y) => (
            <option key={y} value={y}>{y + 543}</option>
          ))}
        </select>
        <Button size="sm" className="ml-auto" onClick={() => setForm(true)}>+ ตั้งโควตารายคน</Button>
      </div>
      <p className="mb-2 text-[13px] text-muted">ใช้แทนค่ามาตรฐานสำหรับบางคน เช่น อายุงานครบ 1 ปีได้พักร้อนเพิ่ม (แอดมินคลังตั้งได้เฉพาะพนักงานในคลังที่ดูแล)</p>
      {err && <div className="mb-2"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : !rows.length ? (
        <p className="rounded-2xl bg-white px-4 py-6 text-center text-muted ring-1 ring-line">ยังไม่มีโควตารายคน</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl bg-white ring-1 ring-line">
          {rows.map((o) => (
            <li key={`${o.user_id}-${o.leave_type}`} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <b>{empName(o.profiles)}</b> <span className="text-[13px] text-muted">{o.profiles.employee_code}</span>
                {o.note && <span className="block text-[13px] text-muted">{o.note}</span>}
              </span>
              <Badge tone="blue">
                ลา{types.find((t) => t.value === o.leave_type)?.label ?? o.leave_type} {Number(o.days)} วัน
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => remove(o)}>ลบ</Button>
            </li>
          ))}
        </ul>
      )}
      {form && <OverrideForm year={year} types={types} whIds={whIds} onClose={() => setForm(false)} onSaved={() => (setForm(false), load())} />}
    </div>
  );
}

function OverrideForm({ year, types, whIds, onClose, onSaved }: { year: number; types: { value: string; label: string }[]; whIds: string[]; onClose: () => void; onSaved: () => void }) {
  const [emps, setEmps] = useState<Emp[] | null>(null);
  const [q, setQ] = useState("");
  const [user, setUser] = useState<Emp | null>(null);
  const [type, setType] = useState(types[0]?.value ?? "");
  const [days, setDays] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    fetchAll<Emp>((f, t) => sb().from("profiles").select(EMP_COLS).in("warehouse_id", whIds.length ? whIds : ["00000000-0000-0000-0000-000000000000"]).eq("status", "active").order("employee_code").range(f, t)).then(setEmps, () => setEmps([]));
  }, [whIds]);

  async function save() {
    setErr("");
    const n = Number(days);
    if (!user) return setErr("เลือกพนักงาน");
    if (days === "" || !Number.isFinite(n) || n < 0 || n > 366) return setErr("จำนวนวัน 0–366");
    const { error } = await sb().from("leave_quota_overrides").upsert({ user_id: user.id, year, leave_type: type, days: n, note: note.trim() || null }, { onConflict: "user_id,year,leave_type" });
    if (error) return setErr(errText(error));
    onSaved();
  }

  const shown = (emps ?? []).filter((e) => !q || `${e.employee_code} ${e.first_name_th} ${e.last_name_th ?? ""} ${e.nickname ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50);
  return (
    <Modal title={`ตั้งโควตารายคน ปี ${year + 543}`} onClose={onClose}>
      <div className="space-y-3">
        {user ? (
          <div className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2">
            <span className="flex-1 font-semibold">{empName(user)} <span className="font-normal text-muted">{user.employee_code}</span></span>
            <Button size="sm" variant="ghost" onClick={() => setUser(null)}>เปลี่ยน</Button>
          </div>
        ) : (
          <Field label="พนักงาน">
            <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / รหัส" />
            <ul className="mt-1 max-h-48 divide-y divide-line overflow-y-auto">
              {!emps ? (
                <li className="py-2 text-muted">กำลังโหลด...</li>
              ) : (
                shown.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="min-h-11 w-full px-1 text-left hover:bg-paper" onClick={() => setUser(e)}>
                      {empName(e)} <span className="text-[13px] text-muted">{e.employee_code}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="ประเภทการลา">
            <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
              {types.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </Field>
          <Field label="วันต่อปี">
            <input type="number" inputMode="decimal" min={0} max={366} className={inputCls} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </div>
        <Field label="หมายเหตุ">
          <input className={inputCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น อายุงานครบ 3 ปี" />
        </Field>
        {err && <Alert tone="error">{err}</Alert>}
      </div>
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onClose}>ยกเลิก</Button>
        <Button className="flex-1" onClick={save}>บันทึก</Button>
      </div>
    </Modal>
  );
}

/** {STD1: "1", STD2: "2"} → "STD1=1, STD2=2" */
function codesText(v: unknown): string {
  return v && typeof v === "object" ? Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}=${String(x)}`).join(", ") : "";
}
