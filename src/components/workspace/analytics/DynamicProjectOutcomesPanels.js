"use client";
import dynamic from "next/dynamic";
import { ChartsGridSkeleton } from "@/components/shared/Skeleton";

// Same boundary-file pattern as DynamicAnalyticsCharts.js — keeps the
// server page free of a direct recharts import.
const ProjectOutcomesPanels = dynamic(() => import("@/components/workspace/analytics/ProjectOutcomesPanels"), {
  ssr: false,
  loading: () => <ChartsGridSkeleton count={3} />,
});

export default ProjectOutcomesPanels;
