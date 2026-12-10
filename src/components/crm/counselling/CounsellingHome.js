"use client";
import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Users, Search, Plus, Loader2, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, Trash2, ChevronDown, ChevronRight, CheckCircle2, Clock3 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import CreateGroupModal from "@/components/crm/counselling/CreateGroupModal";
import IntroductoryWorkshopTab from "@/components/crm/counselling/IntroductoryWorkshopTab";
import { openPathAcrossCompanies } from "@/lib/helpers/peekLead";

const THEME_LABEL = { medical: "Medical", non_medical: "Non-Medical", commerce: "Commerce", arts: "Arts" };
const SESSION_TYPE_LABEL = { micro_group: "Micro-Group", individual: "Individual", introductory: "Introductory Workshop" };

function SessionMediaBrowser({ schools }) {
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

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

  return (
    <div className="space-y-3">
      {schools.length > 0 && (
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
      )}
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {loading || items === null ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-10">No session photos or videos yet.</p>
        ) : items.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="flex items-center gap-2.5 min-w-0 text-foreground">
              {m.mediaType === "photo" ? <ImageIcon className="h-4 w-4 text-indigo-400 shrink-0" /> : <VideoIcon className="h-4 w-4 text-indigo-400 shrink-0" />}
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

/** "Admin Side Dashboard" — GVE-only, read-only roll-up: every school's
 * sessions for one workshop type, grouped and collapsed per school so a
 * school with 40 sessions doesn't dominate the view by default. */
function AdminSessionOverview({ workshopType }) {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());

  useEffect(() => {
    setLoading(true);
    (async () => {
      const res = await apiFetch(`/api/counselling/admin-overview?workshopType=${workshopType}`);
      const data = await res.json().catch(() => ({}));
      setItems(res.ok ? data.items || [] : []);
    })().finally(() => setLoading(false));
  }, [workshopType]);

  function toggleSchool(companyId) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(companyId) ? next.delete(companyId) : next.add(companyId);
      return next;
    });
  }

  if (loading || items === null) {
    return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>;
  }
  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm text-center py-10">No sessions recorded at any school yet.</p>;
  }

  const bySchool = new Map();
  for (const r of items) {
    if (!bySchool.has(r.companyId)) bySchool.set(r.companyId, { schoolName: r.schoolName, rows: [] });
    bySchool.get(r.companyId).rows.push(r);
  }

  return (
    <div className="space-y-2">
      {[...bySchool.entries()].map(([companyId, group]) => {
        const isOpen = expanded.has(companyId);
        const completedCount = group.rows.filter((r) => r.completedAt).length;
        return (
          <div key={companyId} className="bg-card border border-border rounded-xl overflow-hidden">
            <button type="button" onClick={() => toggleSchool(companyId)}
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-muted/40 transition">
              <span className="flex items-center gap-2 text-foreground text-sm font-medium">
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                {group.schoolName}
              </span>
              <span className="text-muted-foreground text-xs shrink-0">{group.rows.length} session(s) · {completedCount} completed</span>
            </button>
            {isOpen && (
              <div className="divide-y divide-border border-t border-border">
                {group.rows.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                    <span className="text-foreground truncate">{r.subjectLabel || "—"}</span>
                    <span className="flex items-center gap-3 text-muted-foreground shrink-0">
                      <span>{r.presentCount}/{r.totalCount} present</span>
                      <span>{new Date(r.startedAt).toLocaleString()}</span>
                      <span>{r.durationMinutes != null ? `${r.durationMinutes} min` : "—"}</span>
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${r.completedAt ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
                        {r.completedAt ? <CheckCircle2 className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />} {r.completedAt ? "Complete" : "Exit"}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function CounsellingHome({ initialGroups, isOwner = false, homeCompanyId = null, gveCompanyId = null, stages = [], stats = null, schools = [] }) {
  const router = useRouter();
  const [ownerTab, setOwnerTab] = useState("groups");
  const [adminWorkshopType, setAdminWorkshopType] = useState("introductory");
  const [tab, setTab] = useState("groups");
  const [groups, setGroups] = useState(initialGroups);
  const [showCreate, setShowCreate] = useState(false);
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
              <p className="text-muted-foreground text-xs mb-1">Micro Groups</p>
              <p className="text-foreground text-2xl font-semibold">{stats.totalGroups}</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 border-b border-border">
          {[{ k: "groups", label: "Micro Groups" }, { k: "media", label: "Session Media" }, { k: "admin", label: "Admin Dashboard" }].map((t) => (
            <button key={t.k} type="button" onClick={() => setOwnerTab(t.k)}
              className={`px-4 py-2.5 text-sm font-medium cursor-pointer border-b-2 transition ${ownerTab === t.k ? "border-indigo-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {t.label}
            </button>
          ))}
        </div>

        {ownerTab === "media" ? (
          <SessionMediaBrowser schools={schools} />
        ) : ownerTab === "admin" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5">
              {[{ k: "introductory", label: "Introductory Workshop" }, { k: "micro_group", label: "Micro-Group Workshop" }].map((t) => (
                <button key={t.k} type="button" onClick={() => setAdminWorkshopType(t.k)}
                  className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${adminWorkshopType === t.k ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <AdminSessionOverview workshopType={adminWorkshopType} />
          </div>
        ) : (
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {groups.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-10">No Micro Groups created at any school yet.</p>
            ) : groups.map((g) => (
              <button key={g.id} type="button" disabled={opening === g.id} onClick={() => openGroup(g)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-muted/40 transition cursor-pointer disabled:opacity-60">
                <div className="flex items-center gap-3 min-w-0">
                  {opening === g.id ? <Loader2 className="h-4 w-4 text-indigo-400 shrink-0 animate-spin" /> : <Users className="h-4 w-4 text-indigo-400 shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium truncate">{g.display_name}</p>
                    <p className="text-muted-foreground text-xs">{g.schoolName} · {THEME_LABEL[g.theme]} · {g.memberCount} student(s) · {g.completedSessions} session(s) completed</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1 border-b border-border">
        {[{ k: "introductory", label: "Introductory Workshop" }, { k: "groups", label: "Micro-Group Workshops" }, { k: "individual", label: "Individual Counselling" }].map((t) => (
          <button key={t.k} type="button" onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-medium cursor-pointer border-b-2 transition ${tab === t.k ? "border-indigo-500 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "introductory" ? (
        <IntroductoryWorkshopTab stages={stages} />
      ) : tab === "groups" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowCreate(true)} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer">
              <Plus className="h-4 w-4" /> New Micro Group
            </button>
          </div>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {groups.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-10">No Micro Groups yet. Create one to get started.</p>
            ) : groups.map((g) => (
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

      {showCreate && (
        <CreateGroupModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); refreshGroups(); }} />
      )}
    </div>
  );
}
