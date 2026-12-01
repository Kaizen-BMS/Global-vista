// Shared between a server component (insights/page.js, which filters this
// list) and a "use client" component (InsightsExportButtons.js, which
// renders checkboxes from it) — deliberately NOT exported from the client
// file: a Server Component calling a method (e.g. .filter) on a plain value
// imported from a "use client" module gets a broken client-reference
// instead of the real array, which throws instead of working. Same root
// cause as monthNames.js.
export const INSIGHTS_PRINT_SECTIONS = [
  { key: "demographics", label: "Student Demographics" },
  { key: "profiling", label: "Academic Profiling" },
  { key: "comparison", label: "Academic Performance Comparison" },
  { key: "schoolComparison", label: "School Comparison" },
  { key: "counsellorAllocation", label: "Counsellor Allocation" },
  { key: "counsellorPerformance", label: "Counsellor Performance" },
  { key: "workshops", label: "Workshop Participation" },
  { key: "milestones", label: "Project Milestones" },
  { key: "impact", label: "Project Impact" },
];
