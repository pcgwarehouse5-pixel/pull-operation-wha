// แสดงลายเซ็น (ลายเส้น) ในช่องขนาด w x h มม. ย่อให้พอดีช่อง เส้นหนาเท่ากันทุกคน · ใช้ทั้งบนจอและตอนพิมพ์
import { SIG_PAD, penWidth, type Signature } from "@/lib/signature";

export function SignatureMark({ sig, w, h, label, fluid }: { sig: Signature; w: number; h: number; label: string; /** บนจอ: ยืดเต็มกล่องแทนขนาดมิลลิเมตร */ fluid?: boolean }) {
  return (
    <svg
      viewBox={`${-SIG_PAD} ${-SIG_PAD} ${sig.width + SIG_PAD * 2} ${sig.height + SIG_PAD * 2}`}
      style={fluid ? { display: "block", width: "100%", height: "100%" } : { display: "block", width: `${w}mm`, height: `${h}mm`, margin: "0 auto" }}
      role="img"
      aria-label={label}
    >
      <path d={sig.path} fill="none" stroke="#14246b" strokeWidth={penWidth(sig, w, h)} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
