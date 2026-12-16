"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Presentation, Plus, Loader2, FolderOpen, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { getBrowserLocation } from "@/components/shared/getBrowserLocation";
import { INTRODUCTORY_STAGE } from "@/lib/modules/crm/constants/counsellingStages";

// Formats a server epoch ms into the string a <input type="datetime-local">
// expects, using the BROWSER's own timezone offset — the same offset
// that will be used to parse the string back into a Date when the form
// submits, so the round-trip lands on the same instant it started from.
function toDatetimeLocalValue(ms) {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function NewWorkshopModal({ onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Pre-fills with the SERVER's current time (never the device's own
  // clock) the moment the modal opens — "time aur date auto fetch kare
  // current ki net se" — the counsellor can still edit it for a workshop
  // scheduled ahead, this is only the default.
  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch("/api/counselling/server-time");
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.serverTime) setScheduledAt(toDatetimeLocalValue(data.serverTime));
      } catch { /* leave blank — the counsellor can still type a date manually */ }
    })();
  }, []);

  async function submit(e) {
    e.preventDefault();
    if (!title.trim() || !scheduledAt) return;
    setSaving(true);
    try {
      const location = await getBrowserLocation();
      const res = await apiFetch("/api/workshops/sessions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), stageName: INTRODUCTORY_STAGE, scheduledAt, notes: notes.trim() || null, locationLat: location?.lat, locationLng: location?.lng }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create workshop.");
      toast.success(`"${title}" created.`);
      onCreated(data.id);
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-sm bg-background border border-border rounded-xl shadow-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium">New Introductory Workshop</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Workshop title" className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
        <p className="text-muted-foreground text-xs">Invites every student currently on the &quot;{INTRODUCTORY_STAGE}&quot; stage.</p>
        <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes (optional)" className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="submit" disabled={saving || !title.trim() || !scheduledAt} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create
          </button>
        </div>
      </form>
    </div>
  );
}

export default function IntroductoryWorkshopTab() {
  const router = useRouter();
  const [sessions, setSessions] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [sort, setSort] = useState("newest");
  const [statusFilter, setStatusFilter] = useState("");

  const load = useCallback(async () => {
    const res = await apiFetch("/api/workshops/sessions");
    const data = await res.json().catch(() => ({}));
    setSessions(res.ok ? data.sessions || [] : []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const visibleSessions = (() => {
    let list = sessions || [];
    if (statusFilter === "completed") list = list.filter((s) => s.completed_at);
    else if (statusFilter === "in_progress") list = list.filter((s) => !s.completed_at);
    list = [...list].sort((a, b) => sort === "newest"
      ? new Date(b.scheduled_at) - new Date(a.scheduled_at)
      : new Date(a.scheduled_at) - new Date(b.scheduled_at));
    return list;
  })();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <a href="/workspace/resources" className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300">
          <FolderOpen className="h-3.5 w-3.5" /> Open Introductory Workshop Resources
        </a>
        <button type="button" onClick={() => setShowNew(true)} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer">
          <Plus className="h-4 w-4" /> New Workshop
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
          <option value="">All Statuses</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}
          className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-foreground text-xs cursor-pointer">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {sessions === null ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>
        ) : visibleSessions.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-10">No Introductory Workshops yet. Create one to get started.</p>
        ) : visibleSessions.map((s) => (
          <button key={s.id} type="button" onClick={() => router.push(`/workspace/counselling/workshops/${s.id}`)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-muted/40 transition cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <Presentation className="h-4 w-4 text-indigo-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-foreground text-sm font-medium truncate">{s.title}</p>
                <p className="text-muted-foreground text-xs">{s.stage_name ? `${s.stage_name} · ` : ""}{new Date(s.scheduled_at).toLocaleString()} · {s.recordedCount} attendance record(s)</p>
              </div>
            </div>
            <span className={`text-xs shrink-0 ${s.completed_at ? "text-emerald-400" : "text-amber-400"}`}>{s.completed_at ? "Completed" : "In progress"}</span>
          </button>
        ))}
      </div>

      {showNew && (
        <NewWorkshopModal onClose={() => setShowNew(false)} onCreated={(id) => { setShowNew(false); router.push(`/workspace/counselling/workshops/${id}`); }} />
      )}
    </div>
  );
}
