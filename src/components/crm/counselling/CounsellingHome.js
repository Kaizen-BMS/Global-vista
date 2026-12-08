"use client";
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Users, Search, Plus, Loader2 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import CreateGroupModal from "@/components/crm/counselling/CreateGroupModal";
import IntroductoryWorkshopTab from "@/components/crm/counselling/IntroductoryWorkshopTab";
import { openPathAcrossCompanies } from "@/lib/helpers/peekLead";

const THEME_LABEL = { medical: "Medical", non_medical: "Non-Medical", commerce: "Commerce", arts: "Arts" };

export default function CounsellingHome({ initialGroups, isOwner = false, homeCompanyId = null, gveCompanyId = null, stages = [], stats = null }) {
  const router = useRouter();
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
