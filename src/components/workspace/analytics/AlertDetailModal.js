"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

const TITLES = {
  missingAcademicData: "Students missing academic data",
  incompleteCareerPlans: "Students with an incomplete career plan",
  followupPending: "Pending counselling sessions",
  followupOverdue: "Overdue counsellor actions",
};

function MissingFlags({ row }) {
  const flags = [];
  if (row.missingPredictedGrade) flags.push("Predicted grade");
  if (row.missingPreviousPct) flags.push("Previous year %");
  if (row.missingSubjectGrade) flags.push("Subject grade");
  if (row.missingStream) flags.push("Stream");
  if (row.neverAttendedWorkshop) flags.push("Never attended a workshop");
  if (!flags.length) return null;
  return <p className="text-muted-foreground text-xs mt-0.5">Missing: {flags.join(", ")}</p>;
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function AlertDetailModal({ type, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const isFollowup = type === "followupPending" || type === "followupOverdue";

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(null);
    apiFetch(`/api/reports/insights/alerts?type=${type}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to load details.");
        if (!cancelled) setRows(data.rows);
      })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [type]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[80vh] flex flex-col bg-background border border-border rounded-xl shadow-2xl p-5">
        <div className="flex items-center justify-between mb-3 shrink-0">
          <p className="text-foreground font-medium">{TITLES[type]}</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <div className="overflow-y-auto -mx-1 px-1 space-y-2">
          {!rows && !error && <div className="flex items-center justify-center py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>}
          {error && <p className="text-red-500 text-sm py-6 text-center">{error}</p>}
          {rows && rows.length === 0 && <p className="text-muted-foreground text-sm py-6 text-center">Nothing matches right now.</p>}

          {rows?.map((row) => (
            <Link
              key={isFollowup ? row.id : row.id}
              href={`/workspace/lead-management/${isFollowup ? row.leadId : row.id}`}
              className="block px-3 py-2 rounded-lg bg-muted/40 hover:bg-muted/70"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-foreground font-medium">{isFollowup ? row.leadName : row.name}</span>
                {row.schoolName && <span className="text-muted-foreground text-xs shrink-0">{row.schoolName}</span>}
              </div>
              {isFollowup ? (
                <p className="text-muted-foreground text-xs mt-0.5">
                  {row.type || "Follow-up"} scheduled {formatDate(row.scheduledAt)}{row.counsellorName ? ` · ${row.counsellorName}` : ""}
                </p>
              ) : (
                <>
                  {row.phone && <p className="text-muted-foreground text-xs mt-0.5">{row.phone}</p>}
                  <MissingFlags row={row} />
                </>
              )}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
