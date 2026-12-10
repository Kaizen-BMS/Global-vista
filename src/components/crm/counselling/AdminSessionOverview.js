"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, ChevronDown, ChevronRight, CheckCircle2, Clock3 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { openPathAcrossCompanies } from "@/lib/helpers/peekLead";

/** "Admin Side Dashboard" — GVE-only, read-only roll-up: every school's
 * sessions for one workshop type, grouped and collapsed per school so a
 * school with 40 sessions doesn't dominate the view by default. Shared
 * between the Counselling page's own "Admin Dashboard" tab and the main
 * workspace Dashboard's "Counselling Overview" section — same component,
 * same data, same click-through, in both places. Clicking a row peeks
 * into that session's own school and opens the real session/workshop
 * detail page (attendance, resources, captured media and all) rather
 * than duplicating any of that here. */
export default function AdminSessionOverview({ workshopType, homeCompanyId, gveCompanyId }) {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const [opening, setOpening] = useState(null);

  useEffect(() => {
    setLoading(true);
    (async () => {
      const res = await apiFetch(`/api/counselling/admin-overview?workshopType=${workshopType}`);
      const data = await res.json().catch(() => ({}));
      setItems(res.ok ? data.items || [] : []);
    })().finally(() => setLoading(false));
  }, [workshopType]);

  function toggleSchool(companyId) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(companyId) ? next.delete(companyId) : next.add(companyId);
      return next;
    });
  }

  async function openSession(r) {
    setOpening(r.id);
    try {
      const path = workshopType === "introductory" ? `/workspace/counselling/workshops/${r.id}` : `/workspace/counselling/sessions/${r.id}`;
      await openPathAcrossCompanies({ router, path, companyId: r.companyId, homeCompanyId, gveCompanyId });
    } catch (err) { toast.error(err.message); setOpening(null); }
  }

  if (loading || items === null) {
    return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>;
  }
  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm text-center py-10">No sessions recorded at any school yet.</p>;
  }

  const bySchool = new Map();
  for (const r of items) {
    if (!bySchool.has(r.companyId)) bySchool.set(r.companyId, { schoolName: r.schoolName, rows: [] });
    bySchool.get(r.companyId).rows.push(r);
  }

  return (
    <div className="space-y-2">
      {[...bySchool.entries()].map(([companyId, group]) => {
        const isOpen = expanded.has(companyId);
        const completedCount = group.rows.filter((r) => r.completedAt).length;
        return (
          <div key={companyId} className="bg-card border border-border rounded-xl overflow-hidden">
            <button type="button" onClick={() => toggleSchool(companyId)}
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-muted/40 transition">
              <span className="flex items-center gap-2 text-foreground text-sm font-medium">
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                {group.schoolName}
              </span>
              <span className="text-muted-foreground text-xs shrink-0">{group.rows.length} session(s) · {completedCount} completed</span>
            </button>
            {isOpen && (
              <div className="divide-y divide-border border-t border-border">
                {group.rows.map((r) => (
                  <button key={r.id} type="button" disabled={opening === r.id} onClick={() => openSession(r)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2 text-xs text-left cursor-pointer hover:bg-muted/40 transition disabled:opacity-60">
                    <span className="flex items-center gap-2 text-foreground truncate min-w-0">
                      {opening === r.id && <Loader2 className="h-3 w-3 animate-spin shrink-0" />}
                      <span className="truncate">{r.subjectLabel || "—"}</span>
                    </span>
                    <span className="flex items-center gap-3 text-muted-foreground shrink-0">
                      <span>{r.presentCount}/{r.totalCount} present</span>
                      <span>{new Date(r.startedAt).toLocaleString()}</span>
                      <span>{r.durationMinutes != null ? `${r.durationMinutes} min` : "—"}</span>
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${r.completedAt ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
                        {r.completedAt ? <CheckCircle2 className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />} {r.completedAt ? "Complete" : "Exit"}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
