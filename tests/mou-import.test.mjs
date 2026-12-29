// กรอกวันหมดอายุเอกสาร MOU ด้วย Excel — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { headerOf, mouTemplate, parseMouTable, readDate, saveAll } from "../src/lib/mou-import.ts";
import { buildXlsx } from "../src/lib/xlsx-write.ts";
import { readXlsx } from "../src/lib/xlsx-read.ts";

const TODAY = "2026-12-29";
const person = (code, name, docs = [], wh = "w5") => ({ user_id: `u${code}`, employee_code: code, first_name_th: name, last_name_th: null, nickname: null, position: null, warehouse_id: wh, docs });
const doc = (type, expires_on) => ({ type, expires_on, left: 0, due: false, reply: null, replied_at: null });
const PEOPLE = [person("0012345", "MR. SAMPLE ONE", [doc("visa", "2027-03-05")]), person("M002", "MS. SAMPLE TWO"), person("M003", "MR. SAMPLE THREE", [], "w32")];
const HEAD = ["รหัสพนักงาน", "ชื่อ", "Passport วันหมดอายุ", "VISA วันหมดอายุ", "Work permit วันหมดอายุ", "รายงานตัว 90 วัน ครบกำหนดครั้งถัดไป"];
const parse = (rows, head = HEAD) => parseMouTable([head, ...rows], PEOPLE, TODAY);

test("อ่านวันที่: พ.ศ./ค.ศ. วัน/เดือน/ปี ชื่อเดือน และช่องวันที่ของ Excel", () => {
  const ok = "2027-03-05";
  for (const s of ["05/03/2570", "5/3/2570", "05/03/2027", "5-3-2570", "5.3.2570", "5 3 2570", " 05/03/70 ", "5/3/27", "2027-03-05", "2570-03-05", "2027-03-05T00:00:00", "5 มี.ค. 2570", "5 มี.ค. 70", "5 มีนาคม 2570", "5 มีนาคม พ.ศ. 2570", "5มีค2570", "5 Mar 2027", "05-Mar-27", "5 March 2027", "๐๕/๐๓/๒๕๗๐"])
    assert.equal(readDate(s), ok, s);
  const serial = (y, m, d) => String((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
  assert.equal(readDate(serial(2027, 3, 5)), ok, "ช่องวันที่ ค.ศ.");
  assert.equal(readDate(serial(2570, 3, 5)), ok, "พิมพ์ พ.ศ. ลงช่องวันที่");
  assert.equal(readDate(serial(2027, 3, 5) + ".5"), ok);
  assert.equal(readDate("29/02/2571"), "2028-02-29", "ปีอธิกสุรทินตาม ค.ศ.");
  for (const s of ["29/02/2570", "31/04/2570", "00/03/2570", "พรุ่งนี้", "05/2570", "05032570", "#REF!", "5 xyz 2570", "2570"]) assert.equal(readDate(s), null, s);
});

test("หัวคอลัมน์: รับไฟล์ของ HR เองได้ แต่ไม่เอาเลขที่เอกสาร วันออก หรือวันเดิม", () => {
  const want = { "รหัสพนักงาน": "code", "Employee ID": "code", "Passport Expiry": "passport", "วันหมดอายุหนังสือเดินทาง": "passport", "วีซ่าหมดอายุ": "visa", "Work Permit": "work_permit", "ใบอนุญาตทำงาน": "work_permit", "90 วัน": "report90", "ชื่อ-นามสกุล": "name",
    "เลขที่ Passport": null, "Passport No.": null, "วันที่ออก VISA": null, "VISA / Work permit": null, "วันเดิมในระบบ (ดูอย่างเดียว)": null, "รหัสเงินเดือน": null, "VISA เหลือ (วัน)": null, "ชื่อเล่น": null };
  for (const [h, c] of Object.entries(want)) assert.equal(headerOf(h), c, h);
  assert.match(parseMouTable([["ชื่อ", "VISA"], ["a", "b"]], PEOPLE, TODAY).problem, /ไม่พบแถวหัวคอลัมน์/);
  assert.match(parse([], ["รหัสพนักงาน", "VISA", "วีซ่าหมดอายุ"]).problem, /VISA มากกว่า 1/);
  assert.equal(parseMouTable([["บัญชีรายชื่อ"], HEAD, ["M002", "", "", "01/06/2570"]], PEOPLE, TODAY).rows[0].changes[0].to, "2027-06-01", "มีหัวเรื่องเหนือตาราง");
});

test("แม่แบบ → กรอก → อ่านกลับ: ครบทุกคน เลข 0 หน้ารหัสอยู่ ช่องวันที่เป็นข้อความ", async () => {
  const sheets = mouTemplate(PEOPLE, (w) => (w === "w5" ? "WH5" : "WH32"));
  const rows = sheets[0].rows;
  assert.deepEqual(rows.slice(1).map((r) => r[0].v), ["M003", "0012345", "M002"]);
  assert.equal(rows[2][8].v, "VISA 05/03/2570");
  const blank = await readXlsx(buildXlsx(sheets));
  const r0 = parseMouTable(blank, PEOPLE, TODAY);
  assert.deepEqual([r0.problem, r0.rows.length, r0.blank, r0.unused.length], ["", 0, 3, 0], "ยังไม่กรอก = ไม่เปลี่ยนอะไร");
  rows[2][4] = { v: "01/02/2572", s: 9 };
  rows[2][5] = { v: "05/03/2570", s: 9 };
  rows[3][7] = 46400; // วางจากไฟล์อื่นเป็นช่องวันที่
  const r = parseMouTable(await readXlsx(buildXlsx(sheets)), PEOPLE, TODAY);
  assert.deepEqual(r.rows.map((x) => [x.person.employee_code, x.changes]), [
    ["0012345", [{ type: "passport", from: null, to: "2029-02-01" }]],
    ["M002", [{ type: "report90", from: null, to: "2027-01-13" }]],
  ]);
  assert.deepEqual([r.same, r.blank], [1, 1]);
  assert.match(new TextDecoder().decode(buildXlsx(sheets)), /numFmtId="49"/);
});

test("จับคู่คน: เลข 0 หายยังเจอ · ไม่พบ/ซ้ำ/ไม่มีรหัส ไม่บันทึก · ชื่อไม่ตรงเตือน", () => {
  assert.equal(parse([["12345", "", "01/02/2572"]]).rows[0].person.employee_code, "0012345");
  const two = [person("0123", "a"), person("00123", "b")];
  assert.equal(parseMouTable([HEAD, ["123", "", "01/02/2572"]], two, TODAY).rows[0].person, null, "ตรงได้ 2 คน = ไม่เดา");
  const r = parse([["X9", "", "01/02/2572"], ["", "", "01/02/2572"], ["M002", "", "01/02/2572"], ["m002", "", "02/02/2572"], ["M003", "MR. OTHER", "01/02/2572"], ["M003x", "", "-"]]);
  assert.deepEqual(r.rows.map((x) => x.errors.length + ":" + x.changes.length), ["1:0", "1:0", "1:0", "1:0", "0:1"]);
  assert.match(r.rows[4].warnings[0], /ไม่ตรงกับระบบ/);
  assert.equal(parse([["M003", "Sample Three", "01/02/2572"]]).rows[0].warnings.length, 0);
});

test("ช่องผิดไม่บันทึกแต่ช่องอื่นไปต่อ · ปีเพี้ยน · เตือนวันย้อนหลัง หมดแล้ว และ 90 วันไกลเกิน", () => {
  const [a] = parse([["M002", "", "xx", "01/02/2571", "01/02/2670", ""]]).rows;
  assert.deepEqual([a.errors.length, a.changes], [2, [{ type: "visa", from: null, to: "2028-02-01" }]]);
  const w = parse([["0012345", "", "", "01/12/2569", "", "01/12/2570"]]).rows[0].warnings.join("|");
  assert.match(w, /เร็วกว่าวันเดิม/);
  assert.match(w, /หมดอายุไปแล้ว 28 วัน/);
  assert.match(w, /เกินรอบ 90 วัน/);
});

test("ไฟล์แบบ เดือน/วัน/ปี: ไม่เดา แจ้งทุกช่องที่อาจสลับ", () => {
  const r = parse([["M002", "", "03/25/2027", "04/05/2027"], ["M003", "", "25/03/2027", "05/05/2027"]]);
  assert.deepEqual(r.rows.map((x) => [x.errors.length, x.changes.length]), [[2, 0], [0, 2]]);
});

test("บันทึกหลายคน: คนหนึ่งพลาดไม่หยุดคนอื่น และไม่ยิงพร้อมกันเกินกำหนด", async () => {
  let now = 0, max = 0;
  const seen = [];
  const failed = await saveAll([1, 2, 3, 4, 5, 6, 7], async (x) => {
    max = Math.max(max, ++now);
    await new Promise((r) => setTimeout(r, 3));
    now--;
    if (x === 3) throw new Error("เน็ตหลุด");
    seen.push(x);
  }, () => {}, 3);
  assert.deepEqual([seen.sort(), failed.map((f) => f.item), max], [[1, 2, 4, 5, 6, 7], [3], 3]);
});
