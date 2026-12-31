// ดึงข้อมูลเกิน 1,000 แถวแบบเร็ว: หน้าแรกก่อน ถ้ายังไม่หมดค่อยดึงหน้าถัดไปพร้อมกันทีละชุด (ทดสอบด้วย tests/perf-helpers.test.mjs)
type Page = (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>;

export async function fetchPagesFast<T>(page: Page, size = 1000, parallel = 4): Promise<T[]> {
  const one = async (n: number) => {
    const { data, error } = await page(n * size, n * size + size - 1);
    if (error) throw error;
    return (data as T[]) ?? [];
  };
  const first = await one(0);
  const out = [...first];
  if (first.length < size) return out;
  for (let n = 1; ; n += parallel) {
    const batch = await Promise.all(Array.from({ length: parallel }, (_, i) => one(n + i)));
    for (const rows of batch) {
      out.push(...rows);
      if (rows.length < size) return out; // หน้านี้ไม่เต็ม = หมดแล้ว หน้าหลังจากนี้ไม่ต้องใช้
    }
  }
}

type Rpc = PromiseLike<{ data: unknown; error: unknown }> & { order: (col: string) => Rpc; range: (from: number, to: number) => Rpc };
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => unknown };

/**
 * เรียกฟังก์ชันสรุปในฐานข้อมูลให้ได้ครบทุกแถว (Supabase ส่งครั้งละไม่เกิน 1,000 แถว ที่เกินจะหายไปเงียบๆ ทำให้ยอดรวมขาด)
 * order ต้องระบุแถวได้ไม่ซ้ำกัน เช่น คน + วันที่ ไม่อย่างนั้นแถวตรงรอยต่อหน้าอาจซ้ำหรือหาย
 * parallel = จำนวนหน้าที่ดึงพร้อมกัน (ปกติทีละหน้า เพราะฐานข้อมูลต้องคำนวณใหม่ทุกครั้งที่เรียก)
 */
export function fetchRpcAll<T>(client: RpcClient, fn: string, args: Record<string, unknown>, order: readonly string[], parallel = 1): Promise<T[]> {
  return fetchPagesFast<T>((from, to) => order.reduce((q, col) => q.order(col), client.rpc(fn, args) as Rpc).range(from, to), 1000, parallel);
}

/** ลำดับแถวของ warehouse_ot และ warehouse_attendance: ตำแหน่ง → รหัส → วันที่ (เหมือนที่ฐานข้อมูลเรียงไว้เดิม) */
export const PERSON_DAY_ORDER = ["position", "employee_code", "user_id", "work_date"] as const;
