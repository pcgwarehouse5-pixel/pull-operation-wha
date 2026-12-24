import type { NextConfig } from "next";

// หน้าเว็บคุยได้เฉพาะกับเว็บนี้และ Supabase ของโปรเจกต์ · ห้ามเว็บอื่นฝังหน้านี้ในกรอบ (กันหลอกให้กด)
const dev = process.env.NODE_ENV === "development";
const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' data: blob: ${supabase} ${supabase.replace(/^http/, "ws")}${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=()" },
];
// ภาพประกอบของแอปแทบไม่เปลี่ยน: เก็บในเครื่อง 7 วัน ไม่ต้องถาม Vercel ซ้ำทุกครั้ง
const WEEK = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // ตัวช่วยของแอปที่ติดตั้งบนมือถือ (public/sw.js): ห้ามแคช เพื่อให้มือถือได้รุ่นล่าสุดเสมอ
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      ...["/mascot/:path*", "/icons/:path*", "/brand/:path*", "/pcg-logo.png"].map((source) => ({ source, headers: WEEK })),
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
