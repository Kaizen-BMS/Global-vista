"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { CalendarDays } from "lucide-react";

function setParam(router, pathname, searchParams, key, value) {
  const params = new URLSearchParams(searchParams.toString());
  if (value) params.set(key, value);
  else params.delete(key);
  router.push(`${pathname}?${params.toString()}`);
}

export function DailyReportControls({ isOwner = false, schools = [], date }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
      <input
        type="date"
        value={date}
        max={new Date().toISOString().slice(0, 10)}
        onChange={(e) => setParam(router, pathname, searchParams, "date", e.target.value)}
        className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer"
      />
      {isOwner && (
        <select
          value={searchParams.get("schoolId") || ""}
          onChange={(e) => setParam(router, pathname, searchParams, "schoolId", e.target.value)}
          className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer"
        >
          <option value="">All Schools</option>
          {schools.map((s) => <option key={s.companyId || s.id} value={s.companyId || s.id}>{s.schoolName || s.name}</option>)}
        </select>
      )}
    </div>
  );
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function MonthlyReportControls({ isOwner = false, schools = [], year, month }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function setMonth(y, m) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("year", String(y));
    params.set("month", String(m));
    router.push(`${pathname}?${params.toString()}`);
  }

  const years = [];
  const currentYear = new Date().getFullYear();
  for (let y = currentYear; y >= currentYear - 3; y--) years.push(y);

  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
      <select value={month} onChange={(e) => setMonth(year, e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
      </select>
      <select value={year} onChange={(e) => setMonth(e.target.value, month)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      {isOwner && (
        <select
          value={searchParams.get("schoolId") || ""}
          onChange={(e) => setParam(router, pathname, searchParams, "schoolId", e.target.value)}
          className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer"
        >
          <option value="">All Schools</option>
          {schools.map((s) => <option key={s.companyId || s.id} value={s.companyId || s.id}>{s.schoolName || s.name}</option>)}
        </select>
      )}
    </div>
  );
}

export { MONTH_NAMES };
