// เมนูและการ์ดในหน้า Dashboard / รายงาน: แต่ละบทบาทเห็นเฉพาะหน้าที่มีสิทธิ์ และลิงก์เดิมไฮไลต์เมนูถูก
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { DASHBOARD_CARDS, NAV_GROUPS, REPORT_CARDS, activeKey, backHref, bottomKeys, cardsFor, navFor } from "../src/lib/nav.ts";
import { REPORT_IDS } from "../src/app/reports/report-ids.ts";
import { th } from "../src/i18n/th.ts";

const WHA = ["pull"];
const SHOP = ["leave_hours", "shop_forms"];
const HR = { office: false };
const HR_OFFICE = { office: true };
const who = (role, mods, { load = false, rt = false, hr = null } = {}) => [role, mods, load, rt, hr];
const keys = (w) => navFor(...w).flatMap((g) => g.items.map((i) => i.key));
const item = (w, k) => navFor(...w).flatMap((g) => g.items).find((i) => i.key === k);
const nos = (hub, w) => cardsFor(hub, ...w).map((c) => c.no);
const BOSSES = ["supervisor", "admin", "dept_manager", "division_manager", "deputy_gm", "gm", "super_admin"];

test("พนักงานทั่วไป: เมนูเดิม ไม่มี Dashboard และรายงาน", () => {
  const base = ["home", "attendance", "attendance-fix", "leave", "my-shifts", "my-position", "mistakes", "notifications", "profile"];
  assert.deepEqual(keys(who("employee", WHA)), base);
  assert.deepEqual(keys(who("employee", WHA, { load: true, rt: true })), [...base.slice(0, 7), "loading-scores", "rt-performance", "notifications", "profile"]);
  assert.deepEqual(keys(who("employee", SHOP)), base.filter((k) => k !== "my-position" && k !== "mistakes"));
  assert.deepEqual(nos("reports", who("employee", WHA)), []);
});

test("หัวหน้าขึ้นไปของ WHA: Dashboard ครบ 6 ใบ รายงาน 1–5 · ใบเตือนเฉพาะผู้ดูแลสูงสุดและ HR", () => {
  for (const role of BOSSES) {
    const w = who(role, WHA);
    assert.deepEqual(nos("dashboards", w), [1, 2, 3, 4, 5, 6], role);
    assert.deepEqual(nos("reports", w), role === "super_admin" ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5], role);
    assert.equal(item(w, "dashboards").href, "/dashboard/overview", "กดเมนูแล้วเห็น Dashboard ใบแรกเลย");
    assert.equal(item(w, "reports").href, "/reports");
    for (const c of [...DASHBOARD_CARDS, ...REPORT_CARDS]) assert.ok(!keys(w).includes(c.key), `${role} เห็น ${c.key} ซ้ำทั้งเมนูและการ์ด`);
    assert.equal(keys(w).includes("pull-settings"), role !== "supervisor", role);
  }
  assert.deepEqual(nos("reports", who("supervisor", WHA, { hr: HR })), [1, 2, 3, 4, 5, 6]);
});

test("หน้าร้าน: ไม่มีของ Pull · รายงานมีแบบฟอร์มหน้าร้าน · Dashboard มีใบเดียวจึงเปิดหน้านั้นเลย", () => {
  const w = who("supervisor", SHOP);
  assert.deepEqual([nos("dashboards", w), nos("reports", w)], [[1], [1, 2, 3, 4, 5, 7, 8]]);
  assert.equal(item(w, "dashboards").href, "/dashboard/overview");
  assert.ok(!navFor(...w).some((g) => g.id === "pull"));
  assert.deepEqual(nos("reports", who("super_admin", [...WHA, ...SHOP])), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("HR ที่เป็นพนักงาน: เห็นเฉพาะสรุปใบเตือน เมนูรายงานเปิดหน้านั้นเลย · ไม่มี Dashboard", () => {
  for (const hr of [HR, HR_OFFICE]) {
    const w = who("employee", WHA, { hr });
    assert.deepEqual(nos("reports", w), [6]);
    assert.equal(item(w, "reports").href, "/warnings");
    assert.ok(keys(w).includes("employees") && keys(w).includes("mou-docs") && !keys(w).includes("dashboards"));
  }
  assert.ok(!keys(who("employee", SHOP, { hr: HR_OFFICE })).includes("reports"), "ไม่มีรายงานให้ดู = ไม่ขึ้นเมนู");
});

test("ปุ่มแถบล่างมือถือทุกปุ่มมีอยู่ในเมนูของคนนั้น", () => {
  for (const w of [who("employee", WHA), who("employee", SHOP), who("employee", WHA, { hr: HR_OFFICE }), ...BOSSES.flatMap((r) => [who(r, WHA), who(r, SHOP)])])
    for (const k of bottomKeys(w[0], w[4])) assert.ok(keys(w).includes(k), `${w[0]}: ${k}`);
});

test("ไฮไลต์เมนูและปุ่มย้อนกลับ: รายงานกลับหน้ารวม Dashboard กลับหน้าหลัก · พนักงานยังเป็นเมนูของตัวเอง", () => {
  const boss = navFor(...who("super_admin", [...WHA, ...SHOP]));
  const at = (p, g = boss) => [activeKey(p, g), backHref(p, g)];
  for (const c of DASHBOARD_CARDS) assert.deepEqual(at(c.href), ["dashboards", "/"], c.href);
  for (const c of REPORT_CARDS) assert.deepEqual(at(c.href), ["reports", "/reports"], c.href);
  assert.deepEqual([at("/dashboard"), at("/reports")], [["dashboards", "/"], ["reports", "/"]]);
  assert.deepEqual([at("/"), at("/pull"), at("/pull/skill/CT"), at("/pull/workload")].map((x) => x[0]), ["home", "pull-board", "pull-board", "pull-workload"]);
  assert.deepEqual([at("/attendance/team"), at("/attendance/fix"), at("/shifts/leads"), at("/leave/approvals"), at("/mou-docs/import")].map((x) => x[0]), ["team-attendance", "attendance", "shifts-leads", "leave-approvals", "mou-docs"]);

  const rt = navFor(...who("employee", WHA, { load: true, rt: true }));
  assert.deepEqual([at("/rt-performance", rt), at("/loading-scores", rt)], [["rt-performance", "/"], ["loading-scores", "/"]]);
  assert.deepEqual(at("/warnings", navFor(...who("employee", WHA, { hr: HR_OFFICE }))), ["reports", "/"]);
  assert.deepEqual(at("/dashboard/overview", navFor(...who("supervisor", SHOP))), ["dashboards", "/"]);
});

test("หมายเลขการ์ดเรียง ไม่ซ้ำ ทุกหน้ามีจริง และมีข้อความครบ", () => {
  for (const cards of [DASHBOARD_CARDS, REPORT_CARDS]) assert.deepEqual(cards.map((c) => c.no), cards.map((_, n) => n + 1));
  assert.deepEqual(REPORT_CARDS.filter((c) => c.href.startsWith("/reports/")).map((c) => c.href.slice(9)), [...REPORT_IDS]);
  for (const i of [...NAV_GROUPS.flatMap((g) => g.items), ...DASHBOARD_CARDS, ...REPORT_CARDS]) {
    const dir = i.href.startsWith("/reports/") ? "/reports/[report]" : i.href === "/" ? "" : i.href;
    assert.ok(existsSync(new URL(`../src/app${dir}/page.tsx`, import.meta.url)), i.href);
    assert.ok(th[`nav.${i.key}`] && th[`nav.${i.key}.desc`], i.key);
    if (i.short) assert.ok(th[`nav.${i.key}.short`], i.key);
  }
  for (const g of NAV_GROUPS) if (g.id !== "top") assert.ok(th[`nav.group.${g.id}`], g.id);
});
