"use client";

// รูปพนักงานที่ซูมเข้าหาหน้า+ไหล่ตามกรอบที่บันทึกไว้ในชื่อไฟล์ (photo-frame.ts) · ใส่ในกรอบที่ overflow:hidden
import { frameStyle, photoFrame, type Frame } from "@/lib/photo-frame";

export function FramedPhoto({ src, frame, alt = "", className = "" }: { src: string; frame?: Frame; alt?: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ลิงก์ชั่วคราวจากที่เก็บแบบปิด
    <img src={src} alt={alt} draggable={false} className={`block h-full w-full ${className}`} style={frameStyle(frame ?? photoFrame(src))} />
  );
}
