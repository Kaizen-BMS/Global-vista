import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { isModuleEnabledForCompany } from "@/lib/platform/tenant";
import { getMonthlyMsrReport } from "@/lib/modules/crm/actions/periodicReports";
import { getSchoolsOverview, getAggregatedMonthlyMsrReport } from "@/lib/actions/companySwitch";
import ForbiddenState from "@/components/shared/ForbiddenState";
import InsightsTabs from "@/components/workspace/analytics/InsightsTabs";
import InsightsExportButtons from "@/components/workspace/analytics/InsightsExportButtons";
import { PrintSelectionProvider } from "@/components/workspace/analytics/PrintSelectionContext";
import { MonthlyReportControls } from "@/components/workspace/analytics/PeriodControls";
import { MonthlyMsrPanels } from "@/components/workspace/analytics/PeriodReportPanels";

export default async function MonthlyMsrPage({ searchParams }) {
  const session = await getSession();
  if (!(await isModuleEnabledForCompany(session.company_id, "reports"))) {
    return <ForbiddenState message="Reports isn't included in your company's current plan." />;
  }
  if (!(await can(session, "reports.insights.view"))) return <ForbiddenState />;

  const sp = await searchParams;
  const isChildCompany = session.is_child_company;
  const isOwner = !isChildCompany && !!session.can_create_child_companies;
  const year = sp?.year ? Number(sp.year) : undefined;
  const month = sp?.month ? Number(sp.month) : undefined;
  const schoolIds = isOwner && sp?.schoolIds ? String(sp.schoolIds).split(",").filter(Boolean) : undefined;

  const [report, schoolsOverview] = await Promise.all([
    isOwner ? getAggregatedMonthlyMsrReport(session, { year, month, schoolIds }) : getMonthlyMsrReport(session, { year, month }),
    isOwner ? getSchoolsOverview(session) : Promise.resolve(null),
  ]);

  return (
    <PrintSelectionProvider>
      <div>
        <style>{"@media print { @page { size: landscape; } }"}</style>
        <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
          <h1 className="text-xl font-semibold text-foreground">Monthly MSR Report</h1>
          <InsightsExportButtons isOwner={false} />
        </div>
        <p className="text-muted-foreground text-sm mb-6">
          {isOwner ? "Monthly Status Report combined across every school, or pick one school below." : "Monthly Status Report for your school."}
        </p>

        <InsightsTabs />
        <MonthlyReportControls isOwner={isOwner} schools={schoolsOverview?.schools || []} year={report.year} month={report.month} currentYear={new Date().getFullYear()} />
        <MonthlyMsrPanels report={report} isOwner={isOwner} />
      </div>
    </PrintSelectionProvider>
  );
}
