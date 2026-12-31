import type { ReactNode } from "react";
import { ReportFilter } from "./ReportFilter";

export default function ReportsLayout({ children }: { children: ReactNode }) {
  return <ReportFilter>{children}</ReportFilter>;
}
