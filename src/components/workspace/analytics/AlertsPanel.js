"use client";
import { useState } from "react";
import { AlertTriangle, Clock, FileWarning } from "lucide-react";
import AlertDetailModal from "@/components/workspace/analytics/AlertDetailModal";

function AlertRow({ icon: Icon, label, count, tone = "amber", onClick }) {
  if (!count) return null;
  const toneClass = tone === "red" ? "text-red-400 bg-red-500/10" : "text-amber-400 bg-amber-500/10";
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg bg-muted/40 hover:bg-muted/70 text-left cursor-pointer"
    >
      <span className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${toneClass}`}><Icon className="h-3.5 w-3.5" /></span>
      <span className="text-sm text-foreground flex-1">{label}</span>
      <span className="text-sm font-semibold text-foreground tabular-nums">{count}</span>
    </button>
  );
}

/** "Automated alerts" — missing academic data, pending counselling
 * sessions, incomplete career plans, overdue counsellor actions. Each row
 * is clickable and opens a modal with the actual matching students/
 * follow-ups behind the count (see AlertDetailModal). */
export default function AlertsPanel({ missingAcademicCount, followupAlerts, incompleteCareerPlansCount, isOwner }) {
  const [openType, setOpenType] = useState(null);
  const hasAny = missingAcademicCount > 0 || followupAlerts.pending > 0 || followupAlerts.overdue > 0 || incompleteCareerPlansCount > 0;
  if (!hasAny) return null;

  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-6 print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">Needs Attention</p>
      <div className="space-y-2">
        <AlertRow icon={FileWarning} label="Students missing academic data (predicted grade, previous %, or a subject grade)" count={missingAcademicCount} onClick={() => setOpenType("missingAcademicData")} />
        <AlertRow icon={Clock} label="Pending counselling sessions" count={followupAlerts.pending} onClick={() => setOpenType("followupPending")} />
        <AlertRow icon={AlertTriangle} label="Overdue counsellor actions" count={followupAlerts.overdue} tone="red" onClick={() => setOpenType("followupOverdue")} />
        <AlertRow icon={FileWarning} label="Students with an incomplete career plan" count={incompleteCareerPlansCount} onClick={() => setOpenType("incompleteCareerPlans")} />
      </div>
      {isOwner && followupAlerts.counsellors?.length > 0 && (
        <p className="text-muted-foreground text-xs mt-3">See the Counsellor Performance table below for a per-counsellor, per-school breakdown.</p>
      )}
      {openType && <AlertDetailModal type={openType} onClose={() => setOpenType(null)} />}
    </div>
  );
}
