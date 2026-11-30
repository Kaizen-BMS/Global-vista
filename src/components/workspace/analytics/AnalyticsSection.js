"use client";
import {
  DemographicsCharts, AcademicProfilingCharts, PerformanceComparisonTables,
  CounsellorAllocationBars, CounsellorPerformanceTable, SchoolComparisonTable,
  WorkshopAttendancePanel, MilestoneProgressPanel, StageFunnelChart, ImpactSummaryCards,
  useInsightsDrilldown,
} from "@/components/workspace/analytics/AnalyticsCharts";
import { PrintableSection } from "@/components/workspace/analytics/PrintSelectionContext";

export default function AnalyticsSection({
  isOwner, demographics, profiling, comparison, counsellorAllocation, counsellorPerformance,
  impact, workshopSummary, milestoneSummary, schoolComparison,
}) {
  const drilldown = useInsightsDrilldown();

  return (
    <div>
      <PrintableSection sectionKey="demographics">
        <DemographicsCharts demographics={demographics} isOwner={isOwner} onDrilldown={drilldown} />
      </PrintableSection>
      <PrintableSection sectionKey="profiling">
        <AcademicProfilingCharts profiling={profiling} onDrilldown={drilldown} />
      </PrintableSection>
      <PrintableSection sectionKey="comparison">
        <PerformanceComparisonTables comparison={comparison} />
      </PrintableSection>
      {isOwner && (
        <PrintableSection sectionKey="schoolComparison">
          <SchoolComparisonTable schoolComparison={schoolComparison} />
        </PrintableSection>
      )}
      <PrintableSection sectionKey="counsellorAllocation">
        <CounsellorAllocationBars allocation={counsellorAllocation} isOwner={isOwner} />
      </PrintableSection>
      <PrintableSection sectionKey="counsellorPerformance">
        <CounsellorPerformanceTable performance={counsellorPerformance} isOwner={isOwner} />
      </PrintableSection>
      <PrintableSection sectionKey="workshops">
        <WorkshopAttendancePanel workshopSummary={workshopSummary} isOwner={isOwner} />
      </PrintableSection>
      <PrintableSection sectionKey="milestones">
        <MilestoneProgressPanel milestoneSummary={milestoneSummary} isOwner={isOwner} />
      </PrintableSection>
      <PrintableSection sectionKey="impact">
        <ImpactSummaryCards impact={impact} />
        <StageFunnelChart impact={impact} />
      </PrintableSection>
    </div>
  );
}
