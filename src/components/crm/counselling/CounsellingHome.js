"use client";
import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Users, Search, Plus, Loader2, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, Trash2, ChevronDown, ChevronRight, Download } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import CreateGroupModal from "@/components/crm/counselling/CreateGroupModal";
import IntroductoryWorkshopTab from "@/components/crm/counselling/IntroductoryWorkshopTab";
import AdminSessionOverview from "@/components/crm/counselling/AdminSessionOverview";
import { openPathAcrossCompanies } from "@/lib/helpers/peekLead";
import { MICRO_GROUP_STAGES } from "@/lib/modules/crm/constants/counsellingStages";

const [MICRO_GROUP_STAGE, GROUP_WORKSHOP_2_STAGE] = MICRO_GROUP_STAGES;
const THEME_LABEL = { medical: "Medical", non_medical: "Non-Medical", commerce: "Commerce", arts: "Arts" };
const SESSION_TYPE_LABEL = { micro_group: "Micro-Group", individual: "Individual", introductory: "Introductory Workshop" };

const GROUP_SORTS = {
  newest: { label: "Newest first", cmp: (a, b) => new Date(b.created_at) - new Date(a.created_at) },
  oldest: { label: "Oldest first", cmp: (a, b) => new Date(a.created_at) - new Date(b.created_at) },
  name: { label: "Name A-Z", cmp: (a, b) => a.display_name.localeCompare(b.display_name) },
  members: { label: "Most students", cmp: (a, b) => b.memberCount - a.memberCount },
};

function SortFilterBar({ sortKey, onSortChange, themeFilter, onThemeChange }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select value={themeFilter} onChange={(e) => onThemeChange(e.target.value)}
        className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
        <option value="">All Themes</option>
        {Object.entries(THEME_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select value={sortKey} onChange={(e) => onSortChange(e.target.value)}
        className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
        {Object.entries(GROUP_SORTS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
      </select>
    </div>
  );
}

function SessionMediaBrowser({ schools }) {
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [mediaSort, setMediaSort] = useState("newest");
  const [mediaTypeFilter, setMediaTypeFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = selectedSchools.length ? `?companyIds=${selectedSchools.join(",")}` : "";
      const res = await apiFetch(`/api/counselling/media${qs}`);
      const data = await res.json().catch(() => ({}));
      setItems(res.ok ? data.items || [] : []);
    } finally { setLoading(false); }
  }, [selectedSchools]);

  useEffect(() => { load(); }, [load]);

  function toggleSchool(id) {
    setSelectedSchools((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  async function deleteItem(id) {
    if (!window.confirm("Delete this captured photo/video for every student it covers? This can't be undone.")) return;
    setDeletingId(id);
    try {
      const res = await apiFetch(`/api/counselling/media/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete.");
      setItems((prev) => prev.filter((m) => m.id !== id));
      toast.success("Deleted.");
    } catch (err) { toast.error(err.message); } finally { setDeletingId(null); }
  }

  const visibleItems = (() => {
    let list = items || [];
    if (mediaTypeFilter) list = list.filter((m) => m.mediaType === mediaTypeFilter);
    list = [...list].sort((a, b) => mediaSort === "newest"
      ? new Date(b.capturedAt) - new Date(a.capturedAt)
      : new Date(a.capturedAt) - new Date(b.capturedAt));
    return list;
  })();

  return (
    <div className="space-y-3">
      {schools.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setSelectedSchools([])}
              className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${selectedSchools.length === 0 ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
              All Schools
            </button>
            {schools.map((s) => (
              <button key={s.id} type="button" onClick={() => toggleSchool(s.id)}
                className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${selectedSchools.includes(s.id) ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                {s.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Respects whatever school-filter tabs are active above — "All
                Schools" downloads everyone, one or more picked schools
                downloads just those, so GVE never has to download the full
                ZIP just to get one school's own media. Folder structure is
                always School/Day/Session regardless of how many schools are
                included, so a single-school download still separates each
                session into its own subfolder. */}
            <a href={`/api/counselling/media/export${selectedSchools.length ? `?companyIds=${selectedSchools.join(",")}` : ""}`} download
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-medium transition shrink-0">
              <Download className="h-3.5 w-3.5" />
              {selectedSchools.length === 1
                ? `Download ${schools.find((s) => s.id === selectedSchools[0])?.name || "School"} (ZIP, by Day & Session)`
                : selectedSchools.length > 1
                  ? `Download ${selectedSchools.length} Schools (ZIP, by Day & Session)`
                  : "Download All (ZIP, by School, Day & Session)"}
            </a>
            {/* Career Choices report — always reflects live data (never a
                stale snapshot), same selectedSchools filter as the media
                ZIP above so it's per-school or all-together alike. */}
            <a href={`/api/counselling/career-choices/export${selectedSchools.length ? `?companyIds=${selectedSchools.join(",")}` : ""}`} download
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-medium transition shrink-0">
              <Download className="h-3.5 w-3.5" />
              {selectedSchools.length === 1
                ? `Career Choices (Excel)`
                : selectedSchools.length > 1
                  ? `Career Choices — ${selectedSchools.length} Schools (Excel)`
                  : "Career Choices — All Schools (Excel)"}
            </a>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <select value={mediaTypeFilter} onChange={(e) => setMediaTypeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
          <option value="">All Types</option>
          <option value="photo">Photo</option>
          <option value="screen">Screen</option>
          <option value="video">Video</option>
        </select>
        <select value={mediaSort} onChange={(e) => setMediaSort(e.target.value)}
          className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {loading || items === null ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>
        ) : visibleItems.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-10">No session photos or videos yet.</p>
        ) : visibleItems.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="flex items-center gap-2.5 min-w-0 text-foreground">
              {m.mediaType === "video" ? <VideoIcon className="h-4 w-4 text-indigo-400 shrink-0" /> : <ImageIcon className="h-4 w-4 text-indigo-400 shrink-0" />}
              <span className="truncate">{m.schoolName} · {SESSION_TYPE_LABEL[m.sessionType] || m.sessionType} · {m.subjectLabel}</span>
            </span>
            <span className="flex items-center gap-3 shrink-0">
              <span className="text-muted-foreground text-xs">{new Date(m.capturedAt).toLocaleString()}</span>
              <a href={m.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
                <LinkIcon className="h-3 w-3" /> Open
              </a>
              <button type="button" onClick={() => deleteItem(m.id)} disabled={deletingId === m.id}
                className="text-muted-foreground hover:text-red-400 cursor-pointer disabled:opacity-60" aria-label="Delete">
                {deletingId === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CounsellingHome({ initialGroups, isOwner = false, homeCompanyId = null, gveCompanyId = null, stats = null, schools = [] }) {
  const router = useRouter();
  const [ownerTab, setOwnerTab] = useState("groups");
  const [ownerGroupStage, setOwnerGroupStage] = useState(MICRO_GROUP_STAGE);
  const [ownerGroupSort, setOwnerGroupSort] = useState("newest");
  const [ownerGroupTheme, setOwnerGroupTheme] = useState("");
  const [groupSort, setGroupSort] = useState("newest");
  const [groupTheme, setGroupTheme] = useState("");
  const [mediaWorkshopType, setMediaWorkshopType] = useState("introductory");
  const [expandedSchools, setExpandedSchools] = useState(() => new Set());
  const [tab, setTab] = useState("groups");
  const [groups, setGroups] = useState(initialGroups);
  const [createStageName, setCreateStageName] = useState(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState(null);

  const refreshGroups = useCallback(async () => {
    const res = await apiFetch("/api/counselling/groups");
    const data = await res.json().catch(() => ({}));
    if (res.ok) setGroups(data.groups || []);
  }, []);

  // Only students who've already completed a Micro-Group session show
  // up here — Individual Counselling requires going through Micro-Group
  // first, so this search is pre-filtered to just the eligible ones
  // rather than every active student.
  async function searchStudents(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await apiFetch(`/api/counselling/individual-candidates?search=${encodeURIComponent(query.trim())}`);
      const data = await res.json().catch(() => ({}));
      setResults(res.ok ? data.students || [] : []);
    } finally { setSearching(false); }
  }

  async function openGroup(g) {
    if (!isOwner) { router.push(`/workspace/counselling/groups/${g.id}`); return; }
    setOpening(g.id);
    try {
      await openPathAcrossCompanies({ router, path: `/workspace/counselling/groups/${g.id}`, companyId: g.companyId, homeCompanyId, gveCompanyId });
    } catch (err) { toast.error(err.message); setOpening(null); }
  }

  function toggleSchoolExpanded(companyId) {
    setExpandedSchools((prev) => {
      const next = new Set(prev);
      next.has(companyId) ? next.delete(companyId) : next.add(companyId);
      return next;
    });
  }

  if (isOwner) {
    return (
      <div className="space-y-4">
        {stats && (
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-card border border-border rounded-xl p-4">
              <p className="text-muted-foreground text-xs mb-1">Students in Counselling</p>
              <p className="text-foreground text-2xl font-semibold">{stats.totalStudents}</p>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <p className="text-muted-foreground text-xs mb-1">Group Workshops</p>
              <p className="text-foreground text-2xl font-semibold">{stats.totalGroups}</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 border-b border-border">
          {[{ k: "groups", label: "Group Workshops" }, { k: "media", label: "Session Media" }].map((t) => (
            <button key={t.k} type="button" onClick={() => setOwnerTab(t.k)}
              className={`px-4 py-2.5 text-sm font-medium cursor-pointer border-b-2 transition ${ownerTab === t.k ? "border-indigo-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {t.label}
            </button>
          ))}
        </div>

        {ownerTab === "media" ? (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center gap-1.5">
                {[{ k: "introductory", label: "Introductory Workshop" }, { k: "micro_group", label: "Micro-Group Workshop" }, { k: "individual", label: "Individual Counselling" }].map((t) => (
                  <button key={t.k} type="button" onClick={() => setMediaWorkshopType(t.k)}
                    className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${mediaWorkshopType === t.k ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                    {t.label}
                  </button>
                ))}
              </div>
              <AdminSessionOverview workshopType={mediaWorkshopType} homeCompanyId={homeCompanyId} gveCompanyId={gveCompanyId} />
            </div>
            <div className="space-y-2">
              <p className="text-foreground font-medium text-sm">Captured Media</p>
              <SessionMediaBrowser schools={schools} />
            </div>
          </div>
        ) : (() => {
          let roundGroups = groups.filter((g) => (g.stageName || MICRO_GROUP_STAGE) === ownerGroupStage);
          if (ownerGroupTheme) roundGroups = roundGroups.filter((g) => g.theme === ownerGroupTheme);
          roundGroups = [...roundGroups].sort(GROUP_SORTS[ownerGroupSort].cmp);
          const bySchool = new Map();
          for (const g of roundGroups) {
            if (!bySchool.has(g.companyId)) bySchool.set(g.companyId, { schoolName: g.schoolName, rows: [] });
            bySchool.get(g.companyId).rows.push(g);
          }
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5">
                  {[MICRO_GROUP_STAGE, GROUP_WORKSHOP_2_STAGE].map((s) => (
                    <button key={s} type="button" onClick={() => setOwnerGroupStage(s)}
                      className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${ownerGroupStage === s ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                      {s}
                    </button>
                  ))}
                </div>
                <SortFilterBar sortKey={ownerGroupSort} onSortChange={setOwnerGroupSort} themeFilter={ownerGroupTheme} onThemeChange={setOwnerGroupTheme} />
              </div>
              {roundGroups.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No "{ownerGroupStage}" groups created at any school yet.</p>
              ) : (
            <div className="space-y-2">
              {[...bySchool.entries()].map(([companyId, group]) => {
                const isOpen = expandedSchools.has(companyId);
                return (
                  <div key={companyId} className="bg-card border border-border rounded-xl overflow-hidden">
                    <button type="button" onClick={() => toggleSchoolExpanded(companyId)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-muted/40 transition">
                      <span className="flex items-center gap-2 text-foreground text-sm font-medium">
                        {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                        {group.schoolName}
                      </span>
                      <span className="text-muted-foreground text-xs shrink-0">{group.rows.length} group(s)</span>
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-border border-t border-border">
                        {group.rows.map((g) => (
                          <button key={g.id} type="button" disabled={opening === g.id} onClick={() => openGroup(g)}
                            className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition cursor-pointer disabled:opacity-60">
                            <div className="flex items-center gap-3 min-w-0">
                              {opening === g.id ? <Loader2 className="h-4 w-4 text-indigo-400 shrink-0 animate-spin" /> : <Users className="h-4 w-4 text-indigo-400 shrink-0" />}
                              <div className="min-w-0">
                                <p className="text-foreground text-sm font-medium truncate">{g.display_name}</p>
                                <p className="text-muted-foreground text-xs">{THEME_LABEL[g.theme]} · {g.memberCount} student(s) · {g.completedSessions} session(s) completed</p>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  }

  // Group Workshop 2 reuses every Micro-Group Workshop feature as-is —
  // creation, candidate picking, session running, camera capture — it's
  // just the second round a student passes through, gated to only
  // happen after Micro Group Workshop (see listCandidateStudentsForTheme).
  const activeGroupStage = tab === "groups" ? MICRO_GROUP_STAGE : tab === "groupWorkshop2" ? GROUP_WORKSHOP_2_STAGE : null;
  let activeGroups = activeGroupStage ? groups.filter((g) => (g.stageName || MICRO_GROUP_STAGE) === activeGroupStage) : [];
  if (groupTheme) activeGroups = activeGroups.filter((g) => g.theme === groupTheme);
  activeGroups = [...activeGroups].sort(GROUP_SORTS[groupSort].cmp);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1 border-b border-border">
        {[{ k: "introductory", label: "Introductory Workshop" }, { k: "groups", label: "Micro-Group Workshops" }, { k: "groupWorkshop2", label: "Group Workshop 2" }, { k: "individual", label: "Individual Counselling" }].map((t) => (
          <button key={t.k} type="button" onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-medium cursor-pointer border-b-2 transition ${tab === t.k ? "border-indigo-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "introductory" ? (
        <IntroductoryWorkshopTab />
      ) : activeGroupStage ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <SortFilterBar sortKey={groupSort} onSortChange={setGroupSort} themeFilter={groupTheme} onThemeChange={setGroupTheme} />
            <button type="button" onClick={() => setCreateStageName(activeGroupStage)} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer">
              <Plus className="h-4 w-4" /> New {activeGroupStage}
            </button>
          </div>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {activeGroups.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-10">No "{activeGroupStage}" groups yet. Create one to get started.</p>
            ) : activeGroups.map((g) => (
              <button key={g.id} type="button" onClick={() => router.push(`/workspace/counselling/groups/${g.id}`)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-muted/40 transition cursor-pointer">
                <div className="flex items-center gap-3 min-w-0">
                  <Users className="h-4 w-4 text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium truncate">{g.display_name}</p>
                    <p className="text-muted-foreground text-xs">{THEME_LABEL[g.theme]} · {g.memberCount} student(s) · {g.completedSessions} session(s) completed</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={searchStudents} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search student by name or phone"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
            </div>
            <button type="submit" disabled={searching} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
              {searching && <Loader2 className="h-4 w-4 animate-spin" />} Search
            </button>
          </form>
          {results !== null && (
            <div className="bg-card border border-border rounded-xl divide-y divide-border">
              {results.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-6">No eligible students found. A student becomes eligible for Individual Counselling after completing a Micro-Group session with all three career choices filled in.</p>
              ) : results.map((l) => (
                <button key={l.id} type="button" onClick={() => router.push(`/workspace/counselling/individual/${l.id}`)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition cursor-pointer">
                  <span className="text-foreground text-sm">{l.name}</span>
                  <span className="text-muted-foreground text-xs">{l.phone}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {createStageName && (
        <CreateGroupModal stageName={createStageName} onClose={() => setCreateStageName(null)} onCreated={() => { setCreateStageName(null); refreshGroups(); }} />
      )}
    </div>
  );
}
