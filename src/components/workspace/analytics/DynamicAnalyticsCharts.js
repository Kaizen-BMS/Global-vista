"use client";
import dynamic from "next/dynamic";
import { ChartsGridSkeleton } from "@/components/shared/Skeleton";

// Same boundary-file pattern as DynamicWorkspaceCharts.js — keeps the
// server page free of a direct recharts import.
const AnalyticsSection = dynamic(() => import("@/components/workspace/analytics/AnalyticsSection"), {
  ssr: false,
  loading: () => <ChartsGridSkeleton count={4} />,
});

export default AnalyticsSection;
