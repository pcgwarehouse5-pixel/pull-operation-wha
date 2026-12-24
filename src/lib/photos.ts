"use client";

// รูปพนักงาน (migration 0042): ย่อ+ตัดเป็นสี่เหลี่ยมจัตุรัสในเครื่อง → ที่เก็บแบบปิด "avatars" → ลิงก์ชั่วคราวตอนแสดง
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { sb } from "./supabase";
import { frameTag, type Frame } from "./photo-frame";
import { compressImage } from "./image-compress";
import { IMAGE_RULES, MAX_ORIGINAL_IMAGE } from "./upload-rules";

const BUCKET = "avatars";

/** ตัดกลางภาพเป็นสี่เหลี่ยมจัตุรัส ย่อเป็น 360×360 ตามกติกาใน upload-rules.ts */
export async function squarePhoto(file: File): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) throw new Error("เลือกไฟล์รูปภาพ (JPG, PNG หรือ WEBP)");
  if (file.size > MAX_ORIGINAL_IMAGE) throw new Error("รูปใหญ่เกิน 15 MB");
  return compressImage(file, IMAGE_RULES.avatar, true);
}

/** อัปโหลดรูป (ที่ตัดเป็นจัตุรัสแล้ว) ของ userId แล้วบันทึกลงข้อมูลพนักงาน · ลบรูปเก่าทิ้ง · คืน path ใหม่
 *  ชื่อไฟล์มีกรอบรูป (ซูม/จุดยึด) อยู่ด้วย ดู photo-frame.ts */
export async function uploadPhoto(userId: string, blob: Blob, ext: "webp" | "jpg", oldPath: string | null, frame: Frame): Promise<string> {
  const path = `${userId}/${crypto.randomUUID().slice(0, 12)}${frameTag(frame)}.${ext}`;
  const up = await sb().storage.from(BUCKET).upload(path, blob, { contentType: blob.type || (ext === "jpg" ? "image/jpeg" : "image/webp"), upsert: false });
  if (up.error) throw new Error(`อัปโหลดรูปไม่สำเร็จ: ${up.error.message}`);
  const { error } = await sb().from("profiles").update({ avatar_url: path }).eq("id", userId);
  if (error) {
    await sb().storage.from(BUCKET).remove([path]);
    throw new Error(error.message);
  }
  if (oldPath && oldPath !== path) await sb().storage.from(BUCKET).remove([oldPath]);
  return path;
}

/** ลบรูป (กลับไปใช้ไอคอนการ์ตูน) */
export async function removePhoto(userId: string, oldPath: string | null): Promise<void> {
  const { error } = await sb().from("profiles").update({ avatar_url: null }).eq("id", userId);
  if (error) throw new Error(error.message);
  if (oldPath) await sb().storage.from(BUCKET).remove([oldPath]);
}

/** ลิงก์ชั่วคราว (1 ชม.) ของรูปพนักงานหลายคน · เฉพาะคนที่ผู้ใช้มีสิทธิ์ดู · โหมดตัวอย่าง = ไม่มีรูป */
export function usePhotoUrls(userIds: string[]): Map<string, string> {
  const { demo } = useApp();
  const key = useMemo(() => [...new Set(userIds)].sort().join(","), [userIds]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (demo || !key) return;
    let live = true;
    (async () => {
      const { data } = await sb().rpc("photo_paths", { p_users: key.split(",") });
      const rows = (data ?? []) as { user_id: string; path: string }[];
      if (!rows.length) return live && setUrls(new Map());
      const signed = await sb().storage.from(BUCKET).createSignedUrls(rows.map((r) => r.path), 3600);
      const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
      if (live) setUrls(new Map(rows.filter((r) => byPath.has(r.path)).map((r) => [r.user_id, byPath.get(r.path)!])));
    })();
    return () => {
      live = false;
    };
  }, [demo, key]);
  return urls;
}
