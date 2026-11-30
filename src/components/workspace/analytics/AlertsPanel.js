import { AlertTriangle, Clock, FileWarning } from "lucide-react";

function AlertRow({ icon: Icon, label, count, tone = "amber" }) {
  if (!count) return null;
  const toneClass = tone === "red" ? "text-red-400 bg-red-500/10" : "text-amber-400 bg-amber-500/10";
  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-muted/40">
      <span className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${toneClass}`}><Icon className="h-3.5 w-3.5" /></span>
      <span className="text-sm text-foreground flex-1">{label}</span>
      <span className="text-sm font-semibold text-foreground tabular-nums">{count}</span>
    </div>
  );
}

/** "Automated alerts" — missing academic data, pending counselling
 * sessions, incomplete career plans, overdue counsellor actions. Plain
 * counts for now (not yet clickable — the "missing academic data" count in
 * particular can't drill into a pre-filtered Leads list until the
 * blank-value filter sentinel from Phase J lands). */
export default function AlertsPanel({ missingAcademicCount, followupAlerts, incompleteCareerPlansCount, isOwner }) {
  const hasAny = missingAcademicCount > 0 || followupAlerts.pending > 0 || followupAlerts.overdue > 0 || incompleteCareerPlansCount > 0;
  if (!hasAny) return null;

  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-6 print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">Needs Attention</p>
      <div className="space-y-2">
        <AlertRow icon={FileWarning} label="Students missing academic data (predicted grade, previous %, or a subject grade)" count={missingAcademicCount} />
        <AlertRow icon={Clock} label="Pending counselling sessions" count={followupAlerts.pending} />
        <AlertRow icon={AlertTriangle} label="Overdue counsellor actions" count={followupAlerts.overdue} tone="red" />
        <AlertRow icon={FileWarning} label="Students with an incomplete career plan" count={incompleteCareerPlansCount} />
      </div>
      {isOwner && followupAlerts.counsellors?.length > 0 && (
        <p className="text-muted-foreground text-xs mt-3">See the Counsellor Performance table below for a per-counsellor, per-school breakdown.</p>
      )}
    </div>
  );
}
