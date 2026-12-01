"use client";
import { useRouter } from "next/navigation";
import { PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import ChartCard from "@/components/shared/ChartCard";

const COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#84cc16", "#64748b"];
const tooltipStyle = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 };
const legendStyle = { fontSize: 11 };

function Pct({ value }) {
  return <span className="text-muted-foreground text-xs">({value}%)</span>;
}

function DistributionPie({ title, subtitle, data, nameKey = "label", valueKey = "count", emptyLabel, onSliceClick }) {
  const hasData = data && data.some((d) => d[valueKey] > 0);
  return (
    <ChartCard
      title={title} subtitle={subtitle} data={data} csvColumns={[nameKey, valueKey]}
      empty={!hasData} emptyLabel={emptyLabel}
      renderChart={({ fullscreen }) => (
        <PieChart>
          <Pie data={data} dataKey={valueKey} nameKey={nameKey} innerRadius={fullscreen ? 90 : 48} outerRadius={fullscreen ? 150 : 76} paddingAngle={2}>
            {data.map((entry, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} cursor={onSliceClick ? "pointer" : "default"} onClick={onSliceClick ? () => onSliceClick(entry) : undefined} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={legendStyle} />
        </PieChart>
      )}
    />
  );
}

export function DemographicsCharts({ demographics, isOwner, onDrilldown }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
      <DistributionPie title="Students by Class" data={demographics.byClass} emptyLabel="No class data yet" onSliceClick={(d) => onDrilldown({ class: d.label })} />
      <DistributionPie title="Students by Stream" data={demographics.byStream} emptyLabel="No stream data yet" onSliceClick={(d) => onDrilldown({ stream: d.label })} />
      {isOwner && demographics.bySchool && (
        <div className="lg:col-span-2">
          <ChartCard
            title="Students by School" data={demographics.bySchool} csvColumns={["schoolName", "count"]}
            empty={!demographics.bySchool.length} emptyLabel="No schools yet"
            renderChart={() => (
              <BarChart data={demographics.bySchool} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} opacity={0.2} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="schoolName" width={140} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} fill={COLORS[0]} cursor="pointer" onClick={(d) => onDrilldown({ schoolId: d.companyId })} />
              </BarChart>
            )}
          />
        </div>
      )}
    </div>
  );
}

export function AcademicProfilingCharts({ profiling, onDrilldown }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
      <DistributionPie title="Predicted Grade Bands" subtitle={`${profiling.totalStudents} students`} data={profiling.byPredictedGrade} emptyLabel="No predicted grades recorded yet" onSliceClick={(d) => onDrilldown({ band: d.label })} />
      <DistributionPie title="Previous Year % Bands" subtitle={`${profiling.totalStudents} students`} data={profiling.byPreviousPercentage} emptyLabel="No previous-year percentages recorded yet" />
    </div>
  );
}

function ComparisonTable({ title, rows }) {
  if (!rows || !rows.length) return null;
  const bandLabels = rows[0]?.bands?.map((b) => b.label) || [];
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 overflow-x-auto print:overflow-visible print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">{title}</p>
      <table className="w-full text-xs print:table-fixed print:text-[8px] print:leading-tight">
        <thead>
          <tr className="text-left text-muted-foreground border-b border-border">
            <th className="py-2 pr-3">Group</th>
            <th className="py-2 pr-3">Total</th>
            {bandLabels.map((b) => <th key={b} className="py-2 pr-3 whitespace-nowrap print:whitespace-normal print:pr-1">{b}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group} className="border-b border-border/60">
              <td className="py-2 pr-3 text-foreground print:pr-1">{r.group}</td>
              <td className="py-2 pr-3 text-foreground tabular-nums print:pr-1">{r.total}</td>
              {r.bands.map((b) => (
                <td key={b.label} className="py-2 pr-3 tabular-nums text-muted-foreground print:pr-1">
                  {b.count} {r.total > 0 && <Pct value={Math.round((b.count / r.total) * 1000) / 10} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PerformanceComparisonTables({ comparison }) {
  return (
    <>
      <ComparisonTable title="Academic Performance — by Class" rows={comparison.byClass} />
      <ComparisonTable title="Academic Performance — by Stream" rows={comparison.byStream} />
      {comparison.bySchool && <ComparisonTable title="Academic Performance — by School" rows={comparison.bySchool} />}
      <ComparisonTable title="Academic Performance — by Subject" rows={comparison.bySubject} />
    </>
  );
}

/** Stable color per class label across every counsellor's bar, so "11th" is
 * always the same color whichever counsellor it appears under. */
function colorForClassLabel(label, labelOrder) {
  const idx = labelOrder.indexOf(label);
  return COLORS[(idx < 0 ? labelOrder.length : idx) % COLORS.length];
}

export function CounsellorAllocationBars({ allocation, isOwner }) {
  const max = Math.max(1, ...allocation.counsellors.map((c) => c.studentsAssigned));
  const labelOrder = [...new Set(allocation.counsellors.flatMap((c) => (c.byClass || []).map((b) => b.label)))].sort();
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 print:break-inside-avoid">
      <div className="flex items-center justify-between mb-3">
        <p className="text-foreground font-medium">Counsellor Allocation</p>
        <p className="text-muted-foreground text-xs">
          {allocation.totalStudents} students · {allocation.counsellorCount} counsellors · {allocation.unallocated ?? 0} unallocated
          {allocation.studentToCounsellorRatio != null && <> · ratio {allocation.studentToCounsellorRatio}:1</>}
        </p>
      </div>
      {labelOrder.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 mb-3">
          {labelOrder.map((label) => (
            <span key={label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: colorForClassLabel(label, labelOrder) }} /> {label}
            </span>
          ))}
        </div>
      )}
      <div className="space-y-2">
        {allocation.counsellors.map((c) => {
          const segments = (c.byClass || []).slice().sort((a, b) => labelOrder.indexOf(a.label) - labelOrder.indexOf(b.label));
          const breakdown = segments.map((b) => `${b.label}: ${b.count}`).join(", ");
          return (
            <div key={c.id} className="flex items-center gap-3" title={breakdown || undefined}>
              <span className="w-32 shrink-0 truncate text-xs text-foreground">{c.name}{isOwner && c.schoolName ? ` · ${c.schoolName}` : ""}</span>
              <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden flex">
                {segments.length > 0
                  ? segments.map((b) => (
                      <div key={b.label} className="h-full" style={{ width: `${(b.count / max) * 100}%`, background: colorForClassLabel(b.label, labelOrder) }} />
                    ))
                  : <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(c.studentsAssigned / max) * 100}%` }} />}
              </div>
              <span className="w-28 shrink-0 text-right text-xs tabular-nums text-muted-foreground truncate">{c.studentsAssigned}{breakdown ? ` (${breakdown})` : ""}</span>
            </div>
          );
        })}
        {allocation.counsellors.length === 0 && <p className="text-muted-foreground text-xs">No active counsellors yet.</p>}
      </div>
    </div>
  );
}

export function CounsellorPerformanceTable({ performance, isOwner }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 overflow-x-auto print:overflow-visible print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">Counsellor Performance</p>
      <table className="w-full text-xs print:table-fixed print:text-[8px] print:leading-tight">
        <thead>
          <tr className="text-left text-muted-foreground border-b border-border">
            <th className="py-2 pr-3">Counsellor</th>
            {isOwner && <th className="py-2 pr-3">School</th>}
            <th className="py-2 pr-3">Sessions Completed</th>
            <th className="py-2 pr-3">Students Counselled</th>
            <th className="py-2 pr-3">Pending</th>
            <th className="py-2 pr-3">Overdue</th>
          </tr>
        </thead>
        <tbody>
          {performance.counsellors.map((c) => (
            <tr key={c.id} className="border-b border-border/60">
              <td className="py-2 pr-3 text-foreground">{c.name}</td>
              {isOwner && <td className="py-2 pr-3 text-muted-foreground">{c.schoolName || "—"}</td>}
              <td className="py-2 pr-3 tabular-nums text-foreground">{c.sessionsCompleted}</td>
              <td className="py-2 pr-3 tabular-nums text-foreground">{c.studentsCounselled}</td>
              <td className="py-2 pr-3 tabular-nums text-amber-400">{c.pendingSessions}</td>
              <td className="py-2 pr-3 tabular-nums text-red-400">{c.overdueSessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SchoolComparisonTable({ schoolComparison }) {
  if (!schoolComparison) return null;
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 overflow-x-auto print:overflow-visible print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">School Comparison</p>
      <table className="w-full text-xs print:table-fixed print:text-[8px] print:leading-tight">
        <thead>
          <tr className="text-left text-muted-foreground border-b border-border">
            <th className="py-2 pr-3">School</th>
            <th className="py-2 pr-3">Students</th>
            <th className="py-2 pr-3">Counsellors</th>
            <th className="py-2 pr-3">Ratio</th>
          </tr>
        </thead>
        <tbody>
          {schoolComparison.schools.map((s) => (
            <tr key={s.companyId} className="border-b border-border/60">
              <td className="py-2 pr-3 text-foreground">{s.schoolName}</td>
              <td className="py-2 pr-3 tabular-nums text-foreground">{s.totalStudents} <Pct value={s.totalStudentsPct} /></td>
              <td className="py-2 pr-3 tabular-nums text-foreground">{s.counsellorCount}</td>
              <td className="py-2 pr-3 tabular-nums text-muted-foreground">{s.studentToCounsellorRatio ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WorkshopAttendancePanel({ workshopSummary, isOwner }) {
  const sessions = isOwner ? workshopSummary.bySchool : workshopSummary;
  const overall = isOwner ? workshopSummary.overall : sessions.reduce(
    (acc, s) => ({ invited: acc.invited + Number(s.invited), studentsAttended: acc.studentsAttended + Number(s.studentsAttended), parentsAttended: acc.parentsAttended + Number(s.parentsAttended) }),
    { invited: 0, studentsAttended: 0, parentsAttended: 0 }
  );
  const studentRate = overall.invited ? Math.round((overall.studentsAttended / overall.invited) * 1000) / 10 : 0;
  const parentRate = overall.invited ? Math.round((overall.parentsAttended / overall.invited) * 1000) / 10 : 0;
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 overflow-x-auto print:overflow-visible print:break-inside-avoid">
      <div className="flex items-center justify-between mb-3">
        <p className="text-foreground font-medium">Workshop Participation</p>
        <p className="text-muted-foreground text-xs">Student attendance {studentRate}% · Parent attendance {parentRate}%</p>
      </div>
      {sessions.length === 0 ? (
        <p className="text-muted-foreground text-xs">No workshop sessions recorded yet.</p>
      ) : (
        <table className="w-full text-xs print:table-fixed print:text-[8px] print:leading-tight">
          <thead>
            <tr className="text-left text-muted-foreground border-b border-border">
              {isOwner ? <th className="py-2 pr-3">School</th> : <th className="py-2 pr-3">Session</th>}
              {isOwner && <th className="py-2 pr-3">Sessions</th>}
              <th className="py-2 pr-3">Invited</th>
              <th className="py-2 pr-3">Students Attended</th>
              <th className="py-2 pr-3">Parents Attended</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={isOwner ? s.companyId : s.id} className="border-b border-border/60">
                <td className="py-2 pr-3 text-foreground">{isOwner ? s.schoolName : s.title}</td>
                {isOwner && <td className="py-2 pr-3 tabular-nums text-muted-foreground">{s.sessionCount}</td>}
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{s.invited}</td>
                <td className="py-2 pr-3 tabular-nums text-foreground">{s.studentsAttended}</td>
                <td className="py-2 pr-3 tabular-nums text-foreground">{s.parentsAttended}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ProgressBar({ label, pct, count, total }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-40 shrink-0 truncate text-xs text-foreground">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{count}/{total} ({pct}%)</span>
    </div>
  );
}

export function MilestoneProgressPanel({ milestoneSummary, isOwner }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">Project Milestones</p>
      <div className="space-y-2">
        {isOwner ? (
          milestoneSummary.schools.length === 0 ? <p className="text-muted-foreground text-xs">No milestones yet.</p> :
          milestoneSummary.schools.map((s) => <ProgressBar key={s.companyId} label={s.schoolName} pct={s.completionPct} count={s.completed} total={s.total} />)
        ) : (
          milestoneSummary.total === 0 ? <p className="text-muted-foreground text-xs">No milestones yet — add one from Milestones in the sidebar.</p> :
          <ProgressBar label="Overall completion" pct={milestoneSummary.completionPct} count={milestoneSummary.completed} total={milestoneSummary.total} />
        )}
      </div>
    </div>
  );
}

export function StageFunnelChart({ impact }) {
  const hasData = impact.stageFunnel && impact.stageFunnel.length > 0;
  return (
    <ChartCard
      title="Counselling Status Funnel" subtitle={`${impact.totalStudents} students total`} data={impact.stageFunnel} csvColumns={["stage", "count"]}
      empty={!hasData} emptyLabel="No stage data yet"
      renderChart={() => (
        <BarChart data={impact.stageFunnel} layout="vertical" margin={{ left: 24 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} opacity={0.2} />
          <XAxis type="number" tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="stage" width={140} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} fill={COLORS[0]} />
        </BarChart>
      )}
    />
  );
}

export function ImpactSummaryCards({ impact }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4 print:break-inside-avoid">
      <div className="bg-card border border-border rounded-xl p-3">
        <p className="text-muted-foreground text-xs mb-1">Workshop Attendance</p>
        <p className="text-foreground font-semibold text-lg">{impact.workshopAttendanceRate}%</p>
      </div>
      <div className="bg-card border border-border rounded-xl p-3">
        <p className="text-muted-foreground text-xs mb-1">Parent Attendance</p>
        <p className="text-foreground font-semibold text-lg">{impact.parentAttendanceRate}%</p>
      </div>
      <div className="bg-card border border-border rounded-xl p-3">
        <p className="text-muted-foreground text-xs mb-1">Milestone Completion</p>
        <p className="text-foreground font-semibold text-lg">{impact.milestoneCompletionPct}%</p>
      </div>
      {impact.gradeTrend && (
        <div className="bg-card border border-border rounded-xl p-3">
          <p className="text-muted-foreground text-xs mb-1">Grade Improving</p>
          <p className="text-foreground font-semibold text-lg">{impact.gradeTrend.improvedPct}%</p>
        </div>
      )}
    </div>
  );
}

/** Shared drill-down: pushes to the combined/own Leads list with the
 * matching cf_<field_key>=value / stage / schoolId params — the same
 * filters that page already reads. */
export function useInsightsDrilldown() {
  const router = useRouter();
  return (params) => {
    const qs = new URLSearchParams();
    if (params.class) qs.set("cf_class", params.class);
    if (params.stream) qs.set("cf_stream", params.stream);
    if (params.band) qs.set("cf_predicted_grade", params.band);
    if (params.schoolId) qs.set("school", params.schoolId);
    router.push(`/workspace/lead-management?${qs.toString()}`);
  };
}
