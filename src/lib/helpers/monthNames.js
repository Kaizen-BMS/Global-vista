// Shared between client components (PeriodControls.js) and server components
// (PeriodReportPanels.js) — deliberately NOT exported from a "use client"
// file: a Server Component importing a plain value (not a component) from a
// client module gets a broken client-reference instead of the real array,
// which silently indexes to undefined rather than throwing.
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
