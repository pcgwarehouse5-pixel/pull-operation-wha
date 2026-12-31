// ภาพประกอบของหน้า "ผลงานของฉัน" (SVG ในตัว ไม่ต้องโหลดไฟล์)
type Art = { className?: string };

const LINE = {
  calendar: "M4 6.5a1.5 1.5 0 011.5-1.5h13A1.5 1.5 0 0120 6.5v12a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 18.5zM4 10h16M8 3v4M16 3v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 16.7h.01M12 16.7h.01",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.2 2",
  clockPlus: "M20.8 10.5A9 9 0 1012.5 21M12 7v5l3 1.8M18.5 15v6M15.5 18h6",
  clipboard: "M9 3h6v3.5H9zM9 4.7H5.5V21h13V4.7H15M8.5 10.5h.01M11.5 10.5h4M8.5 14h.01M11.5 14h4M8.5 17.5h.01M11.5 17.5h4",
  trophy: "M7 4h10v6a5 5 0 01-10 0zM7 5.5H3.5V8A3.5 3.5 0 007 11.4M17 5.5h3.5V8a3.5 3.5 0 01-3.5 3.4M12 15v3.5M8 20.5h8M9.5 18.5h5",
  target: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 12l8-8M17 4v3h3",
  gauge: "M4.2 18.5a9.5 9.5 0 1115.6 0M12 15.5l4.5-6M4.5 13.5h2M17.5 13.5h2M12 6.5v2M6.8 8.3l1.4 1.4M12 16.5a1 1 0 100-2 1 1 0 000 2z",
  alert: "M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.3h.01",
  doc: "M6 3h8.5L19 7.5V21H6zM14 3v5h5M9.5 12h6M9.5 15.5h6",
  chat: "M4 4.5h16v11.5H10.5L6.5 20v-4H4zM8 8.5h8M8 12h5",
  pen: "M4 20l1.2-4.5L16.5 4.2l3.3 3.3L8.5 18.8zM13 20.5h8",
  book: "M12 6.5C10 5 7 4.5 3.5 4.7v13.8c3.5-.2 6.5.3 8.5 1.8 2-1.5 5-2 8.5-1.8V4.7C17 4.5 14 5 12 6.5zM12 6.5v13.8",
  layers: "M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5",
  box: "M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9zM3.5 7.5L12 12l8.5-4.5M12 12v9",
  stack: "M8 3.5h8v7H8zM3.5 12.5h8v7h-8zM12.5 12.5h8v7h-8zM12 3.5v2.5M7.5 12.5v2.5M16.5 12.5v2.5",
  people: "M12 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM6 21v-2.5a4.5 4.5 0 014.5-4.5h3a4.5 4.5 0 014.5 4.5V21zM5.8 11.5a2.6 2.6 0 010-5.2M2 18.5v-1.5a4 4 0 013.2-3.9M18.2 11.5a2.6 2.6 0 000-5.2M22 18.5v-1.5a4 4 0 00-3.2-3.9",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  check: "M5 12.5l4.5 4.5L19 7.5",
} as const;
export type LineName = keyof typeof LINE;

export function Line({ name, className, weight = 1.9 }: Art & { name: LineName; weight?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className ?? ""}`} aria-hidden="true">
      <path d={LINE[name]} />
    </svg>
  );
}

export function ForkliftArt({ className }: Art) {
  return (
    <svg viewBox="0 0 40 28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" className={`shrink-0 ${className ?? ""}`} aria-hidden="true">
      <path d="M12 12V3h9l4 9v9M3 13h13l3 4h6M3 13v8M29 3v20h8" />
      <circle cx="8.5" cy="22.5" r="3.5" />
      <circle cx="22" cy="22.5" r="3.5" />
      <path d="M12 22h6.5" />
    </svg>
  );
}

export function BarsArt({ className }: Art) {
  return (
    <svg viewBox="0 0 48 36" fill="currentColor" className={`shrink-0 ${className ?? ""}`} aria-hidden="true">
      <rect x="0" y="26" width="8" height="10" rx="2" />
      <rect x="13" y="18" width="8" height="18" rx="2" />
      <rect x="26" y="9" width="8" height="27" rx="2" />
      <rect x="39" y="0" width="8" height="36" rx="2" />
    </svg>
  );
}

/** เป้าสีส้มมีลูกดอกปัก (หัวข้อ "สิ่งที่ฉันต้องปรับ") */
export function DartArt({ className }: Art) {
  return (
    <svg viewBox="0 0 48 46" className={`shrink-0 ${className ?? ""}`} aria-hidden="true">
      <circle cx="21" cy="25" r="20" fill="#c2560c" />
      <circle cx="21" cy="25" r="17" fill="#ee7a1a" />
      <circle cx="21" cy="25" r="12.5" fill="#fff" />
      <circle cx="21" cy="25" r="8" fill="#ee7a1a" />
      <circle cx="21" cy="25" r="3" fill="#fff" />
      <path d="M21 25L38 9" stroke="#8a3a06" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M38 9l-1-6-5 5v6h6l5-5z" fill="#e0452b" stroke="#8a3a06" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

const MEDAL = [
  { ring: "#f2a900", face: "#ffd75a", ribbon: "#f08a1d" },
  { ring: "#8f9db3", face: "#dbe3ee", ribbon: "#8296b8" },
  { ring: "#c9773f", face: "#f3b98e", ribbon: "#b5622c" },
];
export function MedalArt({ rank, className }: Art & { rank: number }) {
  const c = MEDAL[rank - 1] ?? MEDAL[2];
  return (
    <svg viewBox="0 0 48 58" className={`shrink-0 ${className ?? ""}`} aria-hidden="true">
      <path d="M14 36L8 54l7-2 4 5 6-16zM34 36l6 18-7-2-4 5-6-16z" fill={c.ribbon} />
      <circle cx="24" cy="23" r="21" fill={c.ring} />
      <circle cx="24" cy="23" r="16.5" fill={c.face} stroke="#fff" strokeOpacity=".75" strokeWidth="1.5" />
      <text x="24" y="31.5" textAnchor="middle" fontSize="24" fontWeight="700" fill="#102850">{rank}</text>
    </svg>
  );
}

/** ขีดเหลืองข้างกล่องคำพูด */
export function RaysArt({ className }: Art) {
  return (
    <svg viewBox="0 0 36 48" fill="none" stroke="#ffc20e" strokeWidth="6.5" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M31 4l-4.5 10M14 14l8 8M5 32l13 2" />
    </svg>
  );
}
