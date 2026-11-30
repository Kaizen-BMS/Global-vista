"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { PREDICTED_GRADE_OPTIONS } from "@/lib/modules/crm/constants/academicBands";

/**
 * School (Owner-only) / Class / Stream / Academic Performance Band /
 * Counsellor / Counselling Status — the "Common Dashboard Functionality"
 * filter set, URL-param driven exactly like LeadsTable.js's column
 * filters (setFilterParam), so every widget on the page reads the same
 * searchParams without its own plumbing.
 */
export default function InsightsFilterBar({ isOwner = false, schools = [], classOptions = [], streamOptions = [], counsellors = [], stages = [] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function setParam(key, value) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    router.push(`${pathname}?${params.toString()}`);
  }

  const hasAnyFilter = ["schoolId", "class", "stream", "band", "counsellorId", "stage"].some((k) => searchParams.get(k));

  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      <SlidersHorizontal className="h-4 w-4 text-muted-foreground shrink-0" />

      {isOwner && (
        <select value={searchParams.get("schoolId") || ""} onChange={(e) => setParam("schoolId", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
          <option value="">All Schools</option>
          {schools.map((s) => <option key={s.companyId || s.id} value={s.companyId || s.id}>{s.schoolName || s.name}</option>)}
        </select>
      )}

      <select value={searchParams.get("class") || ""} onChange={(e) => setParam("class", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        <option value="">All Classes</option>
        {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>

      <select value={searchParams.get("stream") || ""} onChange={(e) => setParam("stream", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        <option value="">All Streams</option>
        {streamOptions.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>

      <select value={searchParams.get("band") || ""} onChange={(e) => setParam("band", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        <option value="">All Performance Bands</option>
        {PREDICTED_GRADE_OPTIONS.map((b) => <option key={b} value={b}>{b}</option>)}
      </select>

      {!isOwner && (
        <select value={searchParams.get("counsellorId") || ""} onChange={(e) => setParam("counsellorId", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
          <option value="">All Counsellors</option>
          {counsellors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}

      <select value={searchParams.get("stage") || ""} onChange={(e) => setParam("stage", e.target.value)} className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer">
        <option value="">All Counselling Status</option>
        {stages.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>

      {hasAnyFilter && (
        <button
          type="button"
          onClick={() => router.push(pathname)}
          className="flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition"
        >
          <X className="h-3.5 w-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
