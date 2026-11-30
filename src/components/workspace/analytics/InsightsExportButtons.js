"use client";
import { Printer } from "lucide-react";

// Real Excel + PDF export land in a later slice (multi-sheet workbook route
// + jspdf/jspdf-autotable) — print-to-PDF is the same honest fallback
// ReportToolbar.js already uses elsewhere in this app until then.
export default function InsightsExportButtons() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      title="Opens your browser's print dialog, which can Save as PDF"
      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer"
    >
      <Printer className="h-4 w-4" /> Print / PDF
    </button>
  );
}
