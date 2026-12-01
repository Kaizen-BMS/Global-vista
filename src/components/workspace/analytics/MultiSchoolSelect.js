"use client";
import { useState, useRef, useEffect } from "react";
import { Building2, ChevronDown } from "lucide-react";

/** Owner-only multi-school picker — client feedback: the Owner needed to
 * view several (not just one, not only "all") schools together. Writes a
 * comma-separated `schoolIds` URL param, read back into an array by each
 * Insights page. */
export default function MultiSchoolSelect({ schools = [], selectedIds = [], onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const selectedSet = new Set(selectedIds.map(String));
  const label = selectedIds.length === 0 ? "All Schools" : selectedIds.length === 1
    ? schools.find((s) => String(s.companyId || s.id) === String(selectedIds[0]))?.schoolName
      || schools.find((s) => String(s.companyId || s.id) === String(selectedIds[0]))?.name
      || "1 School"
    : `${selectedIds.length} Schools`;

  function toggle(id) {
    const idStr = String(id);
    const next = selectedSet.has(idStr) ? selectedIds.filter((v) => String(v) !== idStr) : [...selectedIds, id];
    onChange(next);
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer"
      >
        <Building2 className="h-3.5 w-3.5 text-muted-foreground" /> {label} <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute left-0 mt-2 w-64 bg-card border border-border rounded-xl shadow-xl z-20 p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-muted-foreground text-xs">Select one or more schools</p>
            {selectedIds.length > 0 && (
              <button type="button" onClick={() => onChange([])} className="text-xs text-primary hover:underline cursor-pointer">Clear</button>
            )}
          </div>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {schools.map((s) => {
              const id = s.companyId || s.id;
              return (
                <label key={id} className="flex items-center gap-2 text-sm text-foreground cursor-pointer py-0.5">
                  <input type="checkbox" checked={selectedSet.has(String(id))} onChange={() => toggle(id)} className="cursor-pointer" />
                  {s.schoolName || s.name}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
