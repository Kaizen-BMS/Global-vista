import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { isModuleEnabledForCompany } from "@/lib/platform/tenant";
import { getDailySummaryReport } from "@/lib/modules/crm/actions/periodicReports";
import { getSchoolsOverview, getAggregatedDailySummaryReport } from "@/lib/actions/companySwitch";
import ForbiddenState from "@/components/shared/ForbiddenState";
import InsightsTabs from "@/components/workspace/analytics/InsightsTabs";
import InsightsExportButtons from "@/components/workspace/analytics/InsightsExportButtons";
import { PrintSelectionProvider } from "@/components/workspace/analytics/PrintSelectionContext";
import { DailyReportControls } from "@/components/workspace/analytics/PeriodControls";
import { DailySummaryPanels } from "@/components/workspace/analytics/PeriodReportPanels";

export default async function DailySummaryPage({ searchParams }) {
  const session = await getSession();
  if (!(await isModuleEnabledForCompany(session.company_id, "reports"))) {
    return <ForbiddenState message="Reports isn't included in your company's current plan." />;
  }
  if (!(await can(session, "reports.insights.view"))) return <ForbiddenState />;

  const sp = await searchParams;
  const isChildCompany = session.is_child_company;
  const isOwner = !isChildCompany && !!session.can_create_child_companies;
  const date = sp?.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;
  const schoolIds = isOwner && sp?.schoolIds ? String(sp.schoolIds).split(",").filter(Boolean) : undefined;

  const [report, schoolsOverview] = await Promise.all([
    isOwner ? getAggregatedDailySummaryReport(session, { date, schoolIds }) : getDailySummaryReport(session, { date }),
    isOwner ? getSchoolsOverview(session) : Promise.resolve(null),
  ]);

  return (
    <PrintSelectionProvider>
      <div>
        <style>{"@media print { @page { size: landscape; } }"}</style>
        <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
          <h1 className="text-xl font-semibold text-foreground">Daily Summary Report</h1>
          <InsightsExportButtons isOwner={false} />
        </div>
        <p className="text-muted-foreground text-sm mb-6">
          {isOwner ? "Day-by-day activity combined across every school, or pick one school below." : "Day-by-day activity for your school."}
        </p>

        <InsightsTabs />
        <DailyReportControls isOwner={isOwner} schools={schoolsOverview?.schools || []} date={report.date} maxDate={new Date().toISOString().slice(0, 10)} />
        <DailySummaryPanels report={report} />
      </div>
    </PrintSelectionProvider>
  );
}
