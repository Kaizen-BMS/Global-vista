"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Search, Download, Bookmark, BookmarkPlus, Trash2 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { getCrmTerms } from "@/lib/helpers/crmTerms";
import FloatingPanel from "@/components/shared/FloatingPanel";

const ASSIGNED_TABS = [{ key: "", label: "All Visible" }, { key: "me", label: "Assigned to Me" }, { key: "unassigned", label: "Unassigned" }];

/**
 * Search, the School switcher (aggregated), an "Assigned to" quick-pick,
 * Saved filters, and Import/Export. Every per-field filter (Stage,
 * Priority, Source, Service, Assigned To by name, Country, Tag, date
 * ranges, Student Information fields) used to live in a single standalone
 * "Filters" button/panel here — it's now a funnel icon on each matching
 * column's own header in LeadsTable.js (DataTable's `filter` column
 * option), Excel-style, so the filter and the column it filters are the
 * same place. Same URL params either way, so Saved Filters (which just
 * captures/restores the full query string) and every server-side filter
 * function need no change.
 */
export default function LeadFilters({ allowImportExport = true, isChildCompany = false, aggregated = false, schools = [] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [savedFilters, setSavedFilters] = useState([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const savedBtnRef = useRef(null);
  const terms = getCrmTerms(isChildCompany);

  const loadSavedFilters = useCallback(() => {
    apiFetch("/api/leads/saved-filters").then((r) => r.json()).then((d) => setSavedFilters(d.filters || [])).catch(() => {});
  }, []);
  useEffect(() => { loadSavedFilters(); }, [loadSavedFilters]);

  function setParam(key, value) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  }

  function applyParams(paramObj) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(paramObj)) { if (v && k !== "__name") params.set(k, v); }
    router.push(`${pathname}?${params.toString()}`);
    setSavedOpen(false);
  }

  async function saveCurrentFilter() {
    const name = window.prompt("Name this filter:");
    if (!name || !name.trim()) return;
    const paramObj = Object.fromEntries(searchParams.entries());
    const res = await apiFetch("/api/leads/saved-filters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, params: paramObj }) });
    if (res.ok) { toast.success("Filter saved."); loadSavedFilters(); } else { toast.error("Failed to save filter."); }
  }

  async function removeSavedFilter(e, slug) {
    e.stopPropagation();
    const res = await apiFetch(`/api/leads/saved-filters/${slug}`, { method: "DELETE" });
    if (res.ok) { toast.success("Filter deleted."); loadSavedFilters(); } else { toast.error("Failed to delete filter."); }
  }

  // Any param beyond pagination/sort means some filter or search is
  // active — generic rather than enumerating every known key, since a
  // Student Information field's cf_<key> varies per company.
  const hasAnyFilter = Array.from(searchParams.keys()).some((k) => !["page", "sort", "dir"].includes(k));
  const assignedActive = searchParams.get("assignedTo") || "";

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-50">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            defaultValue={searchParams.get("search") || ""}
            onChange={(e) => setParam("search", e.target.value)}
            placeholder={`Search ${terms.pluralLower}...`}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm transition focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {aggregated && (
          <select
            value={searchParams.get("school") || ""}
            onChange={(e) => setParam("school", e.target.value)}
            className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm cursor-pointer shrink-0"
          >
            <option value="">All Schools</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="independent">Direct Leads</option>
          </select>
        )}

        <div className="flex items-center gap-1 p-1 rounded-lg bg-card border border-border shrink-0">
          {ASSIGNED_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setParam("assignedTo", t.key)}
              className={`px-2.5 py-1.5 rounded-md text-xs transition cursor-pointer ${assignedActive === t.key ? "bg-indigo-600 text-white" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative shrink-0">
          <button ref={savedBtnRef} type="button" onClick={() => setSavedOpen((o) => !o)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer">
            <Bookmark className="h-4 w-4" /> Saved
          </button>
          <FloatingPanel anchorRef={savedBtnRef} open={savedOpen} onClose={() => setSavedOpen(false)} width={256} className="p-2">
            {savedFilters.length === 0 && <p className="text-muted-foreground text-xs text-center py-4">No saved filters yet.</p>}
            {savedFilters.map((f) => (
              <div key={f.slug} onClick={() => applyParams(f.params)} className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-muted/60 cursor-pointer text-sm text-foreground transition group">
                <span className="truncate">{f.name}</span>
                <button onClick={(e) => removeSavedFilter(e, f.slug)} aria-label={`Delete saved filter ${f.name}`} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-400 transition cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <button onClick={saveCurrentFilter} disabled={!hasAnyFilter} className="w-full flex items-center gap-1.5 mt-1 px-2.5 py-2 rounded-lg text-sm text-indigo-400 hover:bg-indigo-500/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition">
              <BookmarkPlus className="h-4 w-4" /> Save current filter
            </button>
          </FloatingPanel>
        </div>

        {!isChildCompany && !aggregated && allowImportExport && (
          <>
            <a href={`/api/leads/export?${searchParams.toString()}${searchParams.toString() ? "&" : ""}format=xlsx`} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer" title="Export current filtered view to Excel">
              <Download className="h-4 w-4" /> Excel
            </a>
            <a href={`/api/leads/export?${searchParams.toString()}${searchParams.toString() ? "&" : ""}format=csv`} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm transition cursor-pointer" title="Export current filtered view to CSV">
              <Download className="h-4 w-4" /> CSV
            </a>
          </>
        )}
      </div>
    </div>
  );
}
