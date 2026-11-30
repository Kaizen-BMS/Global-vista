"use client";
import { useState, useRef, useEffect } from "react";
import { Printer, ListChecks } from "lucide-react";
import { usePrintSelection } from "@/components/workspace/analytics/PrintSelectionContext";

export const INSIGHTS_PRINT_SECTIONS = [
  { key: "demographics", label: "Student Demographics" },
  { key: "profiling", label: "Academic Profiling" },
  { key: "comparison", label: "Academic Performance Comparison" },
  { key: "schoolComparison", label: "School Comparison" },
  { key: "counsellorAllocation", label: "Counsellor Allocation" },
  { key: "counsellorPerformance", label: "Counsellor Performance" },
  { key: "workshops", label: "Workshop Participation" },
  { key: "milestones", label: "Project Milestones" },
  { key: "impact", label: "Project Impact" },
];

/** Owner-only "choose what to print" — a school's own Principal report is
 * already compact/single-school, so it keeps the plain one-click button;
 * only Global Vista's combined view (many more sections) gets the chooser. */
function PrintChooser({ sections }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { excluded, toggle } = usePrintSelection();

  useEffect(() => {
    if (!open) return;
    function onClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div className="relative print:hidden" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Choose which sections to include when printing"
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer"
      >
        <ListChecks className="h-4 w-4" /> Choose what to print
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-card border border-border rounded-xl shadow-xl z-20 p-3">
          <p className="text-muted-foreground text-xs mb-2">Unchecked sections stay on screen but won't appear on the printed/PDF output.</p>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {sections.map((s) => (
              <label key={s.key} className="flex items-center gap-2 text-sm text-foreground cursor-pointer py-0.5">
                <input type="checkbox" checked={!excluded.has(s.key)} onChange={() => toggle(s.key)} className="cursor-pointer" />
                {s.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Real Excel + PDF export land in a later slice (multi-sheet workbook route
// + jspdf/jspdf-autotable) — print-to-PDF is the same honest fallback
// ReportToolbar.js already uses elsewhere in this app until then.
export default function InsightsExportButtons({ isOwner = false, sections = INSIGHTS_PRINT_SECTIONS }) {
  return (
    <div className="flex items-center gap-2">
      {isOwner && <PrintChooser sections={sections} />}
      <button
        type="button"
        onClick={() => window.print()}
        title="Opens your browser's print dialog, which can Save as PDF"
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer print:hidden"
      >
        <Printer className="h-4 w-4" /> Print / PDF
      </button>
    </div>
  );
}
