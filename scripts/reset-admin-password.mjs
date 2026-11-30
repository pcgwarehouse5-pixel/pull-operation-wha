// กู้บัญชีผู้ดูแลระบบสูงสุดที่ลืมรหัสผ่าน (ใช้เฉพาะกรณีไม่มีใครในแอปกดรีเซ็ตให้ได้)
// ใช้: npm run reset-admin-password   แล้วตอบคำถามในหน้าจอ
// รหัสผ่านใหม่พิมพ์ในเครื่องนี้เท่านั้น ไม่แสดงบนจอ และบันทึกลงประวัติการใช้งานว่ามีการรีเซ็ต
// บัญชีระดับอื่นให้รีเซ็ตผ่านหน้า "ผู้ใช้และสิทธิ์" ในแอปตามปกติ
import readline from "node:readline";
import { createClient } from "@supabase/supabase-js";

try {
  process.loadEnvFile(".env.local");
} catch {
  console.error("ไม่พบไฟล์ .env.local (ต้องรันในโฟลเดอร์โปรเจกต์)");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("ต้องมี NEXT_PUBLIC_SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY ใน .env.local");
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
// รับคำตอบทีละบรรทัด (เก็บบรรทัดที่มาก่อนถามไว้ในคิว จะได้ไม่หาย)
const lines = [];
const waiters = [];
let closed = false;
rl.on("line", (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
rl.on("close", () => {
  closed = true;
  while (waiters.length) waiters.shift()(null);
});
const nextLine = () => new Promise((res) => (lines.length ? res(lines.shift()) : closed ? res(null) : waiters.push(res)));
let hidden = false;
const write = rl._writeToOutput.bind(rl);
// ซ่อนรหัสผ่านตอนพิมพ์ (แสดงเป็น *)
rl._writeToOutput = (s) => (hidden && !s.startsWith("\n") ? rl.output.write("*".repeat(s.length ? 1 : 0)) : write(s));
const ask = async (q, hide = false) => {
  rl.setPrompt(q);
  rl.prompt();
  hidden = hide;
  const a = await nextLine();
  hidden = false;
  if (hide) rl.output.write("\n");
  if (a === null) fail("ยกเลิก ยังไม่ได้เปลี่ยนอะไร");
  return a;
};
const askHidden = (q) => ask(q, true);
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

const admin = createClient(url, key, { auth: { persistSession: false } });

const code = (await ask("ชื่อผู้ใช้ที่จะรีเซ็ต [admin.wha]: ")).trim() || "admin.wha";
const pw1 = await askHidden("รหัสผ่านใหม่ (อย่างน้อย 8 ตัว): ");
const pw2 = await askHidden("พิมพ์รหัสผ่านใหม่อีกครั้ง: ");
rl.close();

if (pw1.length < 8) fail("รหัสผ่านต้องยาวอย่างน้อย 8 ตัว ยังไม่ได้เปลี่ยนอะไร");
if (pw1 !== pw2) fail("รหัสผ่านสองครั้งไม่ตรงกัน ยังไม่ได้เปลี่ยนอะไร");

const { data: p, error: fe } = await admin
  .from("profiles")
  .select("id, employee_code, first_name_th, role, status, warehouse_id")
  .eq("employee_code", code)
  .maybeSingle();
if (fe) fail(`อ่านข้อมูลไม่สำเร็จ: ${fe.message}`);
if (!p) fail(`ไม่พบผู้ใช้ "${code}"`);
if (p.role !== "super_admin") fail(`"${code}" ไม่ใช่ผู้ดูแลระบบสูงสุด ให้รีเซ็ตผ่านหน้า "ผู้ใช้และสิทธิ์" ในแอปแทน`);
if (p.status !== "active") fail(`"${code}" ไม่ได้อยู่ในสถานะใช้งาน`);

const { error: ue } = await admin.auth.admin.updateUserById(p.id, { password: pw1 });
if (ue) fail(`เปลี่ยนรหัสผ่านไม่สำเร็จ: ${ue.message}`);
await admin.from("profiles").update({ must_change_password: false }).eq("id", p.id);
const { error: ae } = await admin.from("audit_logs").insert({
  actor_id: p.id,
  action: "password_reset",
  table_name: "profiles",
  record_id: p.id,
  warehouse_id: p.warehouse_id,
  new_data: { via: "scripts/reset-admin-password.mjs" },
});
if (ae) console.warn(`(บันทึกประวัติไม่สำเร็จ: ${ae.message})`);

console.log(`เปลี่ยนรหัสผ่านของ "${p.employee_code}" แล้ว เข้าแอปด้วยรหัสใหม่ได้เลย`);
