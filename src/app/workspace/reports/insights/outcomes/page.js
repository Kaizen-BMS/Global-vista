import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { isModuleEnabledForCompany } from "@/lib/platform/tenant";
import { getProjectUdaanStats } from "@/lib/modules/crm/actions/udaanStatistics";
import { getSchoolsOverview, getAggregatedProjectUdaanStats } from "@/lib/actions/companySwitch";
import ForbiddenState from "@/components/shared/ForbiddenState";
import InsightsTabs from "@/components/workspace/analytics/InsightsTabs";
import InsightsExportButtons from "@/components/workspace/analytics/InsightsExportButtons";
import { PrintSelectionProvider } from "@/components/workspace/analytics/PrintSelectionContext";
import OutcomesSchoolControl from "@/components/workspace/analytics/OutcomesSchoolControl";
import DynamicProjectOutcomesPanels from "@/components/workspace/analytics/DynamicProjectOutcomesPanels";

export default async function ProjectOutcomesPage({ searchParams }) {
  const session = await getSession();
  if (!(await isModuleEnabledForCompany(session.company_id, "reports"))) {
    return <ForbiddenState message="Reports isn't included in your company's current plan." />;
  }
  if (!(await can(session, "reports.insights.view"))) return <ForbiddenState />;

  const sp = await searchParams;
  const isOwner = !session.is_child_company && !!session.can_create_child_companies;
  const schoolIds = isOwner && sp?.schoolIds ? String(sp.schoolIds).split(",").filter(Boolean) : undefined;

  const [stats, schoolsOverview] = await Promise.all([
    isOwner ? getAggregatedProjectUdaanStats(session, { schoolIds }) : getProjectUdaanStats(session),
    isOwner ? getSchoolsOverview(session) : Promise.resolve(null),
  ]);

  return (
    <PrintSelectionProvider>
      <div>
        <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
          <h1 className="text-xl font-semibold text-foreground">Project Outcomes</h1>
          <InsightsExportButtons isOwner={false} />
        </div>
        <p className="text-muted-foreground text-sm mb-6">
          {isOwner ? "Where students landed after 12th results, combined across every school, or pick one school below." : "Where your school's students landed after 12th results."}
        </p>

        <InsightsTabs />
        <OutcomesSchoolControl isOwner={isOwner} schools={schoolsOverview?.schools || []} />
        <DynamicProjectOutcomesPanels stats={stats} isOwner={isOwner} />
      </div>
    </PrintSelectionProvider>
  );
}
