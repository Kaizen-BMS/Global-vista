"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const TABS = [
  { href: "/workspace/reports/insights", label: "Overview" },
  { href: "/workspace/reports/insights/daily", label: "Daily Summary" },
  { href: "/workspace/reports/insights/monthly", label: "Monthly MSR" },
  { href: "/workspace/reports/insights/outcomes", label: "Project Outcomes" },
];

/** Carries the Owner-only schoolIds param across tabs, since "view these
 * schools separately" should stick as you move between Overview/Daily/Monthly. */
export default function InsightsTabs() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const schoolIds = searchParams.get("schoolIds");
  const qs = schoolIds ? `?schoolIds=${encodeURIComponent(schoolIds)}` : "";

  return (
    <div className="flex items-center gap-1 mb-5 border-b border-border print:hidden">
      {TABS.map((t) => {
        const active = t.href === pathname;
        return (
          <Link
            key={t.href}
            href={`${t.href}${qs}`}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition ${active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
