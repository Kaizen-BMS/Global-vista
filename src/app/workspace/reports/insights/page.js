import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { isModuleEnabledForCompany } from "@/lib/platform/tenant";
import { listLeadCustomFields } from "@/lib/modules/crm/actions/leadCustomFields";
import { listUsers } from "@/lib/actions/users";
import { getLeadPipelineStages } from "@/lib/modules/crm/actions/leadPipelineStages";
import {
  getStudentDemographics, getAcademicProfiling, getAcademicPerformanceComparison,
  getCounsellorAllocation, getCounsellorPerformance, getProjectImpactSummary,
} from "@/lib/modules/crm/actions/schoolAnalytics";
import { getMissingAcademicDataAlert, getFollowupAlertsByCounsellor, getIncompleteCareerPlansAlert } from "@/lib/modules/crm/actions/insightsAlerts";
import {
  getSchoolsOverview, getUniformPipelineStages,
  getAggregatedStudentDemographics, getAggregatedAcademicProfiling, getAggregatedAcademicPerformanceComparison,
  getSchoolComparison, getAggregatedCounsellorAllocation, getAggregatedCounsellorPerformance, getAggregatedProjectImpactSummary,
  getAggregatedMissingAcademicDataAlert, getAggregatedFollowupAlertsByCounsellor, getAggregatedIncompleteCareerPlansAlert,
  getAggregatedStudentInfoFields, getAggregatedWorkshopAttendanceSummary, getAggregatedProjectMilestoneProgress,
} from "@/lib/actions/companySwitch";
import { getWorkshopAttendanceSummary } from "@/lib/modules/crm/actions/workshopAttendance";
import { getProjectMilestoneSummary } from "@/lib/modules/crm/actions/projectMilestones";
import ForbiddenState from "@/components/shared/ForbiddenState";
import InsightsFilterBar from "@/components/workspace/analytics/InsightsFilterBar";
import InsightsTabs from "@/components/workspace/analytics/InsightsTabs";
import { Kpi } from "@/components/workspace/dashboard/KpiGrid";
import DynamicAnalyticsCharts from "@/components/workspace/analytics/DynamicAnalyticsCharts";
import AlertsPanel from "@/components/workspace/analytics/AlertsPanel";
import InsightsExportButtons from "@/components/workspace/analytics/InsightsExportButtons";
import { PrintSelectionProvider } from "@/components/workspace/analytics/PrintSelectionContext";
import { INSIGHTS_PRINT_SECTIONS } from "@/lib/helpers/insightsPrintSections";

export default async function InsightsPage({ searchParams }) {
  const session = await getSession();
  if (!(await isModuleEnabledForCompany(session.company_id, "reports"))) {
    return <ForbiddenState message="Reports isn't included in your company's current plan." />;
  }
  if (!(await can(session, "reports.insights.view"))) return <ForbiddenState />;

  const sp = await searchParams;
  const isChildCompany = session.is_child_company;
  const isOwner = !isChildCompany && !!session.can_create_child_companies;

  const filters = {
    classValue: sp?.class || null,
    streamValue: sp?.stream || null,
    bandValue: sp?.band || null,
    counsellorId: sp?.counsellorId || null,
    stageValue: sp?.stage || null,
  };
  if (isOwner && sp?.schoolIds) filters.schoolIds = String(sp.schoolIds).split(",").filter(Boolean);

  const [
    demographics, profiling, comparison, counsellorAllocation, counsellorPerformance, impact,
    missingAcademicAlert, followupAlerts, incompleteCareerPlansAlert,
    workshopSummary, milestoneSummary,
    customFields, counsellorsResult, stages, schoolsOverview, schoolComparison,
  ] = await Promise.all([
    isOwner ? getAggregatedStudentDemographics(session, filters) : getStudentDemographics(session, filters),
    isOwner ? getAggregatedAcademicProfiling(session, filters) : getAcademicProfiling(session, filters),
    isOwner ? getAggregatedAcademicPerformanceComparison(session, filters) : getAcademicPerformanceComparison(session, filters),
    isOwner ? getAggregatedCounsellorAllocation(session, filters) : getCounsellorAllocation(session, filters),
    isOwner ? getAggregatedCounsellorPerformance(session, { counsellorId: filters.counsellorId, schoolIds: filters.schoolIds }) : getCounsellorPerformance(session, { counsellorId: filters.counsellorId }),
    isOwner ? getAggregatedProjectImpactSummary(session, filters) : getProjectImpactSummary(session, filters),
    isOwner ? getAggregatedMissingAcademicDataAlert(session) : getMissingAcademicDataAlert(session),
    isOwner ? getAggregatedFollowupAlertsByCounsellor(session) : getFollowupAlertsByCounsellor(session),
    isOwner ? getAggregatedIncompleteCareerPlansAlert(session) : getIncompleteCareerPlansAlert(session),
    isOwner ? getAggregatedWorkshopAttendanceSummary(session) : getWorkshopAttendanceSummary(session),
    isOwner ? getAggregatedProjectMilestoneProgress(session) : getProjectMilestoneSummary(session),
    isChildCompany ? listLeadCustomFields(session, { activeOnly: true }) : isOwner ? getAggregatedStudentInfoFields(session) : [],
    isOwner ? Promise.resolve(null) : listUsers(session, { status: "active", pageSize: 100 }),
    isOwner ? getUniformPipelineStages(session).then((rows) => rows.map((r) => r.name)) : getLeadPipelineStages(session),
    isOwner ? getSchoolsOverview(session) : Promise.resolve(null),
    isOwner ? getSchoolComparison(session, filters) : Promise.resolve(null),
  ]);

  const classField = customFields.find((f) => f.field_key === "class");
  const streamField = customFields.find((f) => f.field_key === "stream");

  const printSections = isOwner ? INSIGHTS_PRINT_SECTIONS : INSIGHTS_PRINT_SECTIONS.filter((s) => s.key !== "schoolComparison");

  return (
    <PrintSelectionProvider>
      <div>
        {/* Wide comparison tables need the extra width — scoped to this page only, doesn't touch other Print/PDF buttons in the app. */}
        <style>{"@media print { @page { size: landscape; } }"}</style>
        <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
          <h1 className="text-xl font-semibold text-foreground">Project UDAAN Insights</h1>
          <InsightsExportButtons isOwner={isOwner} sections={printSections} />
        </div>
        <p className="text-muted-foreground text-sm mb-6">
          {isOwner ? "Student demographics, academic profiling, counsellor performance, workshops, and milestones — combined across every school." : "Student demographics, academic profiling, counsellor performance, workshops, and milestones for your school."}
        </p>

        <InsightsTabs />

        <pre style={{ color: "white", fontSize: 10, whiteSpace: "pre-wrap" }}>
          DEBUG company_id={session.company_id} isOwner={String(isOwner)} counsellors=
          {JSON.stringify(counsellorAllocation.counsellors, null, 2)}
        </pre>

        <InsightsFilterBar
          isOwner={isOwner}
          schools={schoolsOverview?.schools || []}
          classOptions={classField?.options || []}
          streamOptions={streamField?.options || []}
          counsellors={counsellorsResult?.users || []}
          stages={stages}
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-6">
          {isOwner && <Kpi label="Total Schools" value={schoolsOverview?.schools?.length || 0} icon="building" accent="purple" href="/workspace/settings/schools" />}
          <Kpi label="Total Students" value={demographics.total} icon="contact" accent="indigo" />
          <Kpi label="Counsellors" value={counsellorAllocation.counsellorCount} icon="users" accent="blue" />
          <Kpi label="Student : Counsellor" value={counsellorAllocation.studentToCounsellorRatio ?? "—"} icon="network" accent="neutral" />
          <Kpi label="Unallocated" value={counsellorAllocation.unallocated ?? 0} icon="sparkles" accent={(counsellorAllocation.unallocated || 0) > 0 ? "yellow" : "neutral"} />
          <Kpi label="Milestone Completion" value={`${impact.milestoneCompletionPct}%`} icon="badge" accent="green" />
        </div>

        <AlertsPanel
          missingAcademicCount={missingAcademicAlert.count}
          followupAlerts={followupAlerts}
          incompleteCareerPlansCount={incompleteCareerPlansAlert.count}
          isOwner={isOwner}
        />

        <DynamicAnalyticsCharts
          isOwner={isOwner}
          demographics={demographics}
          profiling={profiling}
          comparison={comparison}
          counsellorAllocation={counsellorAllocation}
          counsellorPerformance={counsellorPerformance}
          impact={impact}
          workshopSummary={workshopSummary}
          milestoneSummary={milestoneSummary}
          schoolComparison={schoolComparison}
        />
      </div>
    </PrintSelectionProvider>
  );
}
