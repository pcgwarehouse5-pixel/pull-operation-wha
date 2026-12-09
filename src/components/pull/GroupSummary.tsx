"use client";

// การ์ดสรุปกำลังคนรวมทุกคลังในหน่วยงาน (ใช้คนร่วมกัน เช่น WH5 + WH32)
//   แต่ละคลังต้องการกี่คน · รวมต้องการ · คนทุกคลังรวมกันพอไหม (ตามทักษะ) · แนวทางดึงคนของคลังที่เลือก
//   เป็นคำแนะนำอย่างเดียว ไม่ล็อกการจอง
import { Icon } from "@/components/Icon";
import { SkillIcon } from "@/components/pull/PullUI";
import { adviceText, type Advice, type GroupPlan } from "@/lib/pull-group";

export function GroupSummary({ plan, selected, advice, title, embedded }: { plan: GroupPlan; selected?: string; advice?: Advice[]; title?: string; embedded?: boolean }) {
  const codes = plan.perWh.map((w) => w.code).sort((a, b) => a.localeCompare(b, "th", { numeric: true }));
  const me = plan.perWh.find((w) => w.wh === selected);
  const others = plan.perWh.filter((w) => w.wh !== selected).map((w) => w.code);
  const missing = plan.perWh.filter((w) => !w.filled).map((w) => w.code);
  const { lack } = plan;
  const shortSkills = lack.rows.filter((r) => r.short > 0);
  return (
    <section className={embedded ? "mt-3" : "mb-4 rounded-[20px] bg-white p-4 ring-1 ring-line"} aria-label="สรุปกำลังคนทุกคลัง">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={`flex items-center gap-2 font-bold text-brand ${embedded ? "text-lg" : "text-xl"}`}>
          <Icon name="users" size={24} /> {title ?? `สรุปกำลังคน ${codes.length} คลัง (${codes.join(" + ")})`}
        </h2>
        <p className="text-[13px] text-muted">ใช้คนร่วมกัน · ประเมินจากทักษะของคนทุกคลัง</p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        {plan.perWh.map((w) => (
          <div key={w.wh} className={`rounded-2xl p-3 ring-1 ${w.wh === selected ? "bg-sky ring-brand/50" : "bg-paper ring-line"}`}>
            <p className="text-[15px] font-bold text-ink">{w.code} ต้องการ{w.wh === selected && <span className="ml-1 inline-block rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white">คลังที่เลือก</span>}</p>
            {w.need === null ? (
              <p className="mt-1 text-[14px] leading-snug font-semibold text-[#8a6500]">{w.filled ? "ยังคำนวณไม่ครบ" : "ยังไม่กรอกยอดงาน"}</p>
            ) : (
              <p className="leading-tight"><span className="text-4xl font-bold text-brand tabular-nums">{w.need}</span> <span className="font-semibold text-brand">คน</span></p>
            )}
            <p className="mt-0.5 text-[12px] text-muted">รับงานแล้ว {w.booked}{w.waiting !== null ? ` · รอจอง ${w.waiting}` : ""}</p>
          </div>
        ))}
        <div className="rounded-2xl bg-[#e6f4ec] p-3 ring-1 ring-[#bfe3cf]">
          <p className="text-[15px] font-bold text-ink">รวมต้องการ</p>
          <p className="leading-tight"><span className="text-4xl font-bold text-ok tabular-nums">{plan.need ?? lack.need}</span> <span className="font-semibold text-ok">คน</span></p>
          <p className="mt-0.5 text-[12px] text-muted">{plan.need === null ? "เฉพาะงานที่กรอกยอดแล้ว" : codes.join(" + ")}</p>
        </div>
        <div className="rounded-2xl bg-[#fdf3e1] p-3 ring-1 ring-[#f2dc8f]">
          <p className="text-[15px] font-bold text-ink">คนที่มีทุกคลัง</p>
          <p className="leading-tight"><span className="text-4xl font-bold text-[#b45309] tabular-nums">{plan.free + plan.booked}</span> <span className="font-semibold text-[#b45309]">คน</span></p>
          <p className="mt-0.5 text-[12px] text-muted">ว่าง {plan.free} + รับงานแล้ว {plan.booked}</p>
        </div>
      </div>

      {lack.need > 0 && (
        <div className={`mt-3 flex items-start gap-2 rounded-2xl p-3 ring-1 ${lack.short > 0 ? "bg-[#fdecec] ring-[#f5b5b7]" : "bg-[#eaf7f0] ring-[#bfe3cf]"}`} role="status">
          <Icon name={lack.short > 0 ? "alert" : "check"} size={22} className={`mt-0.5 shrink-0 ${lack.short > 0 ? "text-bad" : "text-ok"}`} />
          <p className="text-[15px] text-ink">
            {lack.short > 0 ? (
              <>
                <b className="text-bad">ภาพรวม {codes.length} คลังกำลังคนไม่พอ ขาด {lack.short} คน</b> · ต้องการ {lack.need} คน จัดคนลงได้ {lack.fill} คน
                {shortSkills.length > 0 && <> ({shortSkills.map((r) => `${r.skill} ขาด ${r.short}`).join(", ")})</>}
                {" "}· {others.length ? `ติดต่อ ${others.join(", ")} เพื่อตกลงแบ่งคน` : "ติดต่อหัวหน้าคลังอื่น/ผู้จัดการ"} หรือปรับแผน (เลื่อนงาน/OT)
              </>
            ) : (
              <>
                <b className="text-ok">คนทั้ง {codes.length} คลังพอ</b> · ต้องการ {lack.need} คน จัดคนลงได้ครบ
                {me && me.waiting ? ` · ${me.code} ยังต้องจองอีก ${me.waiting} คน` : ""}
              </>
            )}
            {missing.length > 0 && <span className="block text-[13px] text-[#8a6500]">ยังไม่รวม {missing.join(", ")} (ยังกรอกยอดงานไม่ครบ) · ตัวเลขจะครบเมื่อทุกคลังกรอกยอดงาน</span>}
          </p>
        </div>
      )}
      {lack.need === 0 && missing.length > 0 && (
        <p className="mt-3 rounded-2xl bg-[#fff6d6] p-3 text-[14px] font-semibold text-[#8a6500]">ยังไม่มีคลังที่กรอกยอดงานครบ ({missing.join(", ")}) · ยังประเมินไม่ได้ว่าคนพอไหม</p>
      )}

      {me && advice && advice.length > 0 && (
        <div className="mt-3">
          <h3 className="flex items-center gap-1.5 text-[16px] font-bold text-ink"><Icon name="bulb" size={20} className="text-warn" /> แนวทางดึงคนเข้า {me.code}</h3>
          <ul className="mt-2 space-y-1.5">
            {advice.map((a) => (
              <li key={a.skill} className={`flex items-start gap-2.5 rounded-xl p-2.5 ring-1 ${a.short > 0 ? "bg-[#fdecec] ring-[#f5b5b7]" : a.borrow.length ? "bg-[#fff8e1] ring-[#f2dc8f]" : "bg-white ring-line"}`}>
                <SkillIcon name={a.skill} size={34} />
                <span className="min-w-0 flex-1 text-[14px] leading-snug text-ink">
                  <b>{a.skill}</b> <span className="text-muted">รอจอง {a.waiting} คน</span>
                  <span className="block">{adviceText(a, me.code)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[12px] text-muted">เป็นแนวทางเท่านั้น ไม่ล็อกการจอง · คนที่มีหลายทักษะนับในทุกทักษะที่มี</p>
        </div>
      )}
    </section>
  );
}
