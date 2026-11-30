import { Kpi } from "@/components/workspace/dashboard/KpiGrid";
import AlertsPanel from "@/components/workspace/analytics/AlertsPanel";
import { MONTH_NAMES } from "@/components/workspace/analytics/PeriodControls";

export function DailySummaryPanels({ report }) {
  return (
    <div>
      <p className="text-muted-foreground text-sm mb-4">Activity recorded on <span className="text-foreground font-medium">{report.date}</span>{report.isToday ? " (today)" : ""}.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mb-6">
        <Kpi label="New Students Added" value={report.newStudents} icon="contact" accent="indigo" />
        <Kpi label="Sessions Completed" value={report.sessionsCompleted} icon="calendarCheck" accent="green" />
        <Kpi label="Sessions Scheduled" value={report.sessionsScheduled} icon="calendar" accent="blue" />
        <Kpi label="Workshops Held" value={report.workshopsHeld} icon="party" accent="purple" />
        <Kpi label="Workshop Attendance (Students)" value={report.workshopAttendance.studentsAttended} icon="users" accent="indigo" />
        <Kpi label="Workshop Attendance (Parents)" value={report.workshopAttendance.parentsAttended} icon="users" accent="neutral" />
        <Kpi label="Milestones Completed" value={report.milestonesCompleted} icon="badge" accent="green" />
        <Kpi label="Academic Data Entries" value={report.academicDataUpdates} icon="file" accent="yellow" />
      </div>

      {report.isToday && report.alerts && (
        <>
          <p className="text-foreground font-medium mb-2 text-sm">Current standing (not specific to this date)</p>
          <AlertsPanel
            missingAcademicCount={report.alerts.missingAcademicCount}
            followupAlerts={report.alerts.followupAlerts}
            incompleteCareerPlansCount={report.alerts.incompleteCareerPlansCount}
            isOwner={false}
          />
        </>
      )}
      {!report.isToday && (
        <p className="text-muted-foreground text-xs">Alerts (missing academic data, pending/overdue sessions) only apply to today — pick today's date to see them.</p>
      )}
    </div>
  );
}

export function MonthlyMsrPanels({ report, isOwner }) {
  const monthLabel = `${MONTH_NAMES[report.month - 1]} ${report.year}`;
  return (
    <div>
      <p className="text-muted-foreground text-sm mb-4">Monthly Status Report for <span className="text-foreground font-medium">{monthLabel}</span>.</p>

      <p className="text-foreground font-medium mb-2 text-sm">Activity this month</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mb-6">
        <Kpi label="New Students Added" value={report.newStudents} icon="contact" accent="indigo" />
        <Kpi label="Sessions Completed" value={report.sessionsCompleted} icon="calendarCheck" accent="green" />
        <Kpi label="Sessions Scheduled" value={report.sessionsScheduled} icon="calendar" accent="blue" />
        <Kpi label="Workshops Held" value={report.workshops.sessionCount} icon="party" accent="purple" />
        <Kpi label="Workshop Attendance (Students)" value={report.workshops.studentsAttended} icon="users" accent="indigo" />
        <Kpi label="Workshop Attendance (Parents)" value={report.workshops.parentsAttended} icon="users" accent="neutral" />
        <Kpi label="Milestones Completed" value={report.milestonesCompleted} icon="badge" accent="green" />
        <Kpi label="Academic Data Entries" value={report.academicDataUpdates} icon="file" accent="yellow" />
      </div>

      <div className="bg-card border border-border rounded-xl p-4 mb-6 overflow-x-auto print:overflow-visible print:break-inside-avoid">
        <p className="text-foreground font-medium mb-3">Counsellor Activity This Month</p>
        {report.counsellors.length === 0 ? (
          <p className="text-muted-foreground text-xs">No active counsellors yet.</p>
        ) : (
          <table className="w-full text-xs print:table-fixed print:text-[8px] print:leading-tight">
            <thead>
              <tr className="text-left text-muted-foreground border-b border-border">
                <th className="py-2 pr-3">Counsellor</th>
                {isOwner && <th className="py-2 pr-3">School</th>}
                <th className="py-2 pr-3">Sessions Completed</th>
              </tr>
            </thead>
            <tbody>
              {report.counsellors.map((c) => (
                <tr key={c.id} className="border-b border-border/60">
                  <td className="py-2 pr-3 text-foreground">{c.name}</td>
                  {isOwner && <td className="py-2 pr-3 text-muted-foreground">{c.schoolName || "—"}</td>}
                  <td className="py-2 pr-3 tabular-nums text-foreground">{c.sessionsCompleted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="text-foreground font-medium mb-2 text-sm">Current standing (as of today, not month-end specific)</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mb-6">
        <Kpi label="Total Students" value={report.currentStanding.totalStudents} icon="contact" accent="indigo" />
        <Kpi label="Counsellors" value={report.currentStanding.counsellorCount} icon="users" accent="blue" />
        <Kpi label="Student : Counsellor" value={report.currentStanding.studentToCounsellorRatio ?? "—"} icon="network" accent="neutral" />
        <Kpi label="Unallocated" value={report.currentStanding.unallocated ?? 0} icon="sparkles" accent={(report.currentStanding.unallocated || 0) > 0 ? "yellow" : "neutral"} />
        <Kpi label="Milestone Completion" value={`${report.currentStanding.milestoneCompletionPct}%`} icon="badge" accent="green" />
      </div>
    </div>
  );
}
