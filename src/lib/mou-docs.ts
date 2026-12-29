// วันหมดอายุเอกสารพนักงาน MOU (migration 0064)
// จำนวนวันที่เหลือและรอบเตือน คำนวณที่ฐานข้อมูลที่เดียว (เวลาไทย) หน้าเว็บแค่แสดง
import type { PreviewData } from "./preview";
import { sb } from "./supabase";
import { DOC_TYPES, type DocType, type MouDoc, type MouPerson, type Reply } from "./mou-doc-types.ts";

export * from "./mou-doc-types.ts";

export const REPLY_TEXT: Record<Reply, string> = { renewed: "พนักงานแจ้งว่าต่อแล้ว", ask_hr: "ขอให้ HR ต่อให้ที่ออฟฟิศ HR" };

export type MyMouDoc = MouDoc & { popup: boolean };
type Demo = PreviewData | null;

export const isMou = (p: { employment_type?: string | null }) => p.employment_type === "mou";
export const leftText = (n: number) => (n < 0 ? `หมดแล้ว ${-n} วัน` : n === 0 ? "หมดวันนี้" : `เหลือ ${n.toLocaleString("th-TH")} วัน`);

export type Tone = "red" | "amber" | "green";
/** แดง = หมดแล้วหรือเหลือไม่เกิน 7 วัน · เหลือง = ถึงช่วงเตือน · เขียว = ยังไม่ถึงเวลา */
export const docTone = (d: Pick<MouDoc, "left" | "due">): Tone => (d.left <= 7 ? "red" : d.due ? "amber" : "green");

/** เอกสารที่ด่วนที่สุดของคนนี้ (ยังไม่กรอกเลย = อนันต์ อยู่ท้ายรายการ) */
export const urgency = (p: Pick<MouPerson, "docs">) => Math.min(Infinity, ...p.docs.map((d) => d.left));
export const byUrgency = (a: MouPerson, b: MouPerson) => {
  const [x, y] = [urgency(a), urgency(b)];
  return x === y ? a.employee_code.localeCompare(b.employee_code) : x < y ? -1 : 1;
};

export type DocFilter = "" | "gone" | "due" | "reply" | "missing";
export const matches = (p: MouPerson, f: DocFilter, type: DocType | "") => {
  const docs = type ? p.docs.filter((d) => d.type === type) : p.docs;
  if (f === "gone") return docs.some((d) => d.left < 0);
  if (f === "due") return docs.some((d) => d.due);
  if (f === "reply") return docs.some((d) => d.reply);
  if (f === "missing") return docs.length < (type ? 1 : DOC_TYPES.length);
  return true;
};

export async function loadMouReport(demo: Demo): Promise<MouPerson[]> {
  if (demo) return demo.previewMouPeople();
  const { data, error } = await sb().rpc("mou_doc_report");
  if (error) throw error;
  return data as MouPerson[];
}

export async function saveMouDocs(userId: string, docs: Partial<Record<DocType, string | null>>, demo: Demo): Promise<void> {
  if (demo) return demo.previewSaveMouDocs(userId, docs);
  const { error } = await sb().rpc("save_mou_docs", { p_user: userId, p_docs: docs });
  if (error) throw error;
}

/** open = หน้าต่างเตือนกำลังจะแสดง (ฐานข้อมูลเริ่มนับ 3 วันจากวันแรกที่เห็น) */
export async function loadMyMouDocs(open: boolean, demo: Demo): Promise<MyMouDoc[]> {
  if (demo) return demo.previewMyMouDocs();
  const { data, error } = await sb().rpc("my_mou_docs", { p_open: open });
  if (error) throw error;
  return data as MyMouDoc[];
}

export async function replyMouDoc(type: DocType, reply: Reply, demo: Demo): Promise<void> {
  if (demo) return demo.previewReplyMouDoc(type, reply);
  const { error } = await sb().rpc("reply_my_mou_doc", { p_type: type, p_reply: reply });
  if (error) throw error;
}
