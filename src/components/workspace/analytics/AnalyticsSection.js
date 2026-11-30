"use client";
import {
  DemographicsCharts, AcademicProfilingCharts, PerformanceComparisonTables,
  CounsellorAllocationBars, CounsellorPerformanceTable, SchoolComparisonTable,
  WorkshopAttendancePanel, MilestoneProgressPanel, StageFunnelChart, ImpactSummaryCards,
  useInsightsDrilldown,
} from "@/components/workspace/analytics/AnalyticsCharts";

export default function AnalyticsSection({
  isOwner, demographics, profiling, comparison, counsellorAllocation, counsellorPerformance,
  impact, workshopSummary, milestoneSummary, schoolComparison,
}) {
  const drilldown = useInsightsDrilldown();

  return (
    <div>
      <DemographicsCharts demographics={demographics} isOwner={isOwner} onDrilldown={drilldown} />
      <AcademicProfilingCharts profiling={profiling} onDrilldown={drilldown} />
      <PerformanceComparisonTables comparison={comparison} />
      {isOwner && <SchoolComparisonTable schoolComparison={schoolComparison} />}
      <CounsellorAllocationBars allocation={counsellorAllocation} isOwner={isOwner} />
      <CounsellorPerformanceTable performance={counsellorPerformance} isOwner={isOwner} />
      <WorkshopAttendancePanel workshopSummary={workshopSummary} isOwner={isOwner} />
      <MilestoneProgressPanel milestoneSummary={milestoneSummary} isOwner={isOwner} />
      <ImpactSummaryCards impact={impact} />
      <StageFunnelChart impact={impact} />
    </div>
  );
}
