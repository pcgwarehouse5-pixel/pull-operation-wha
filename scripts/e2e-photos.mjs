// ทดสอบรูปพนักงาน (migration 0042) กับฐานข้อมูลจริง ด้วยบัญชีทดสอบชั่วคราว (สร้างก่อนด้วย node scripts/e2e-temp.mjs create)
// ใช้: node scripts/e2e-photos.mjs   (ใช้รูปสี่เหลี่ยมสีเทาที่สร้างในสคริปต์ · ลบรูปทิ้งเมื่อจบ)
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
process.loadEnvFile(".env.e2e.local");
const e = process.env;
const domain = e.NEXT_PUBLIC_LOGIN_DOMAIN || "wha.local";
let failed = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "ผ่าน" : "ไม่ผ่าน"}: ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) failed++;
};
async function login(code) {
  const c = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email: `${code}@${domain}`, password: e[`E2E_${code.replace(/-/g, "_").toUpperCase()}`] });
  if (error) throw new Error(`${code}: ${error.message}`);
  return { c, id: data.user.id };
}

// PNG 1×1 สีเทา (ไม่มีข้อมูลส่วนบุคคล)
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");

const emp = await login("ztest-emp2");
const other = await login("ztest-emp");
const sup = await login("ztest-sup");
const adm = await login("ztest-admin");
const path = `${emp.id}/e2e-test.png`;
const otherPath = `${other.id}/e2e-hack.png`;

try {
  const up = await emp.c.storage.from("avatars").upload(path, png, { contentType: "image/png", upsert: true });
  check("พนักงานอัปโหลดรูปตัวเองได้", !up.error, up.error?.message);
  const set = await emp.c.from("profiles").update({ avatar_url: path }).eq("id", emp.id);
  check("พนักงานบันทึกรูปลงข้อมูลตัวเองได้", !set.error, set.error?.message);

  const hack = await emp.c.storage.from("avatars").upload(otherPath, png, { contentType: "image/png", upsert: true });
  check("พนักงานอัปโหลดรูปให้คนอื่นไม่ได้", !!hack.error);

  const bySup = await sup.c.rpc("photo_paths", { p_users: [emp.id] });
  check("หัวหน้าเห็น path รูปของพนักงาน", bySup.data?.[0]?.path === path, JSON.stringify(bySup.error ?? ""));
  const sUrl = await sup.c.storage.from("avatars").createSignedUrl(path, 60);
  check("หัวหน้าขอลิงก์ชั่วคราวได้", !!sUrl.data?.signedUrl, sUrl.error?.message);
  if (sUrl.data?.signedUrl) {
    const r = await fetch(sUrl.data.signedUrl, { headers: { Origin: "https://pull-operation-wha.vercel.app" } });
    check("เปิดรูปจากลิงก์ได้ และอนุญาตข้ามโดเมน (วาดลงภาพแคปได้)", r.ok && !!r.headers.get("access-control-allow-origin"), `${r.status} ${r.headers.get("access-control-allow-origin")}`);
  }
  const byOther = await other.c.rpc("photo_paths", { p_users: [emp.id] });
  check("พนักงานคนอื่นไม่เห็นรูป", (byOther.data ?? []).length === 0);
  const oUrl = await other.c.storage.from("avatars").createSignedUrl(path, 60);
  check("พนักงานคนอื่นขอลิงก์รูปไม่ได้", !oUrl.data?.signedUrl);
  const anon = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const aUrl = await anon.storage.from("avatars").createSignedUrl(path, 60);
  check("คนที่ไม่ได้ล็อกอินขอลิงก์รูปไม่ได้", !aUrl.data?.signedUrl);

  const del = await adm.c.storage.from("avatars").remove([path]);
  check("แอดมินคลังลบรูปพนักงานได้", !del.error && (del.data ?? []).length === 1, del.error?.message);
  const clr = await adm.c.from("profiles").update({ avatar_url: null }).eq("id", emp.id);
  check("แอดมินคลังล้างรูปในข้อมูลพนักงานได้", !clr.error, clr.error?.message);
} finally {
  await emp.c.storage.from("avatars").remove([path]);
  await emp.c.from("profiles").update({ avatar_url: null }).eq("id", emp.id);
}
console.log(failed ? `ไม่ผ่าน ${failed} ข้อ` : "ผ่านทั้งหมด");
process.exit(failed ? 1 : 0);
