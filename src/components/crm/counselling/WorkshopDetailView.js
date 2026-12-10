"use client";
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2, X, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, Play, Pause, CheckCircle2 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { useBreadcrumbLabel } from "@/lib/helpers/breadcrumbLabel";
import SessionCapture from "@/components/crm/counselling/SessionCapture";
import ResourceSelectionPanel from "@/components/crm/counselling/ResourceSelectionPanel";

function DeleteWorkshopModal({ workshopSession, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/workshops/sessions/${workshopSession.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete workshop.");
      onDeleted();
    } catch (err) { toast.error(err.message); setDeleting(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-background border border-border rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium flex items-center gap-2"><Trash2 className="h-4 w-4 text-red-500" /> Delete Workshop</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <p className="text-muted-foreground text-sm">Delete "{workshopSession.title}"? Its recorded attendance stays on record.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="button" onClick={handleDelete} disabled={deleting} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WorkshopDetailView({ workshopSession: initialWorkshopSession, initialRoster, initialMedia = [], initialResourcesUsed = [] }) {
  const router = useRouter();
  const [workshopSession, setWorkshopSession] = useState(initialWorkshopSession);
  useBreadcrumbLabel(workshopSession.title);
  const [roster, setRoster] = useState(initialRoster);
  const [saving, setSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [classFilter, setClassFilter] = useState(""); // "" | "11" | "12"
  const [capturing, setCapturing] = useState(false);
  const [media, setMedia] = useState(initialMedia);
  const [resourcesUsed, setResourcesUsed] = useState(initialResourcesUsed);
  const done = !!workshopSession.completed_at;

  const refreshMedia = useCallback(async () => {
    const res = await apiFetch(`/api/workshops/sessions/${workshopSession.id}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok) setMedia(data.media || []);
  }, [workshopSession.id]);

  async function deleteMedia(mediaId) {
    try {
      const res = await apiFetch(`/api/workshops/sessions/${workshopSession.id}/media/${mediaId}`, { method: "DELETE" });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error || "Failed to delete."); }
      toast.success("Deleted.");
      refreshMedia();
    } catch (err) { toast.error(err.message); }
  }

  const visibleRoster = classFilter ? roster.filter((r) => String(r.class || "").includes(classFilter)) : roster;
  const allStudentAttended = visibleRoster.length > 0 && visibleRoster.every((r) => r.studentAttended);
  const allParentAttended = visibleRoster.length > 0 && visibleRoster.every((r) => r.parentAttended);

  function toggle(leadId, field) {
    setRoster((prev) => prev.map((r) => r.leadId === leadId ? { ...r, [field]: r[field] ? 0 : 1 } : r));
  }

  function toggleAll(field, checked) {
    const visibleIds = new Set(visibleRoster.map((r) => r.leadId));
    setRoster((prev) => prev.map((r) => visibleIds.has(r.leadId) ? { ...r, [field]: checked ? 1 : 0 } : r));
  }

  async function save() {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/workshops/sessions/${workshopSession.id}/attendance`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: roster.map((r) => ({ leadId: r.leadId, studentAttended: r.studentAttended, parentAttended: r.parentAttended })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save attendance.");
      toast.success("Attendance saved.");
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  async function complete() {
    setCompleting(true);
    try {
      const res = await apiFetch(`/api/workshops/sessions/${workshopSession.id}/complete`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to complete workshop.");
      setCapturing(false);
      setWorkshopSession((s) => ({ ...s, completed_at: new Date().toISOString() }));
      toast.success("Workshop marked completed.");
    } catch (err) { toast.error(err.message); } finally { setCompleting(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {workshopSession.location_lat != null && workshopSession.location_lng != null && (
            <a href={`https://www.google.com/maps?q=${workshopSession.location_lat},${workshopSession.location_lng}`} target="_blank" rel="noreferrer"
              className="text-xs text-indigo-400 hover:text-indigo-300">📍 Workshop location</a>
          )}
          {done && (
            <span className="flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Completed {new Date(workshopSession.completed_at).toLocaleString()}
            </span>
          )}
        </div>
        <button type="button" onClick={() => setShowDelete(true)} className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 cursor-pointer">
          <Trash2 className="h-3.5 w-3.5" /> Delete Workshop
        </button>
      </div>

      {/* Attendance comes first in the flow — resources, presentation
          capture, and the summary all follow once the roster is recorded. */}
      <div>
        <p className="text-foreground font-medium text-sm mb-2">Attendance</p>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            {[{ v: "", label: "All" }, { v: "11", label: "11th" }, { v: "12", label: "12th" }].map((f) => (
              <button key={f.v} type="button" onClick={() => setClassFilter(f.v)}
                className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${classFilter === f.v ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-muted-foreground text-xs">{visibleRoster.length} of {roster.length} student{roster.length === 1 ? "" : "s"}</p>
        </div>

        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="grid grid-cols-[1fr_auto_auto] gap-6 px-4 py-2.5 border-b border-border text-xs text-muted-foreground font-medium">
            <span>Student</span>
            <span className="w-28 flex flex-col items-center gap-1">
              Student Attended
              <input type="checkbox" checked={allStudentAttended} onChange={(e) => toggleAll("studentAttended", e.target.checked)} disabled={done} title="Mark all attended" className="cursor-pointer h-4 w-4 disabled:opacity-50" />
            </span>
            <span className="w-28 flex flex-col items-center gap-1">
              Parent Attended
              <input type="checkbox" checked={allParentAttended} onChange={(e) => toggleAll("parentAttended", e.target.checked)} disabled={done} title="Mark all attended" className="cursor-pointer h-4 w-4 disabled:opacity-50" />
            </span>
          </div>
          <div className="divide-y divide-border">
            {visibleRoster.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-8">No students match this filter.</p>
            ) : visibleRoster.map((r) => (
              <div key={r.leadId} className="grid grid-cols-[1fr_auto_auto] items-center gap-6 px-4 py-3 text-sm">
                <span className="text-foreground truncate">{r.name} <span className="text-muted-foreground text-xs">· {r.class ? `${r.class} · ` : ""}{r.stage}</span></span>
                <span className="w-28 flex justify-center"><input type="checkbox" checked={!!r.studentAttended} onChange={() => toggle(r.leadId, "studentAttended")} disabled={done} className="cursor-pointer h-4 w-4 disabled:opacity-50" /></span>
                <span className="w-28 flex justify-center"><input type="checkbox" checked={!!r.parentAttended} onChange={() => toggle(r.leadId, "parentAttended")} disabled={done} className="cursor-pointer h-4 w-4 disabled:opacity-50" /></span>
              </div>
            ))}
          </div>
        </div>

        {roster.length > 0 && !done && (
          <div className="flex justify-end mt-2">
            <button type="button" onClick={save} disabled={saving} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Attendance
            </button>
          </div>
        )}
      </div>

      <ResourceSelectionPanel sessionId={workshopSession.id} workshopType="introductory" resourcesUsed={resourcesUsed} onUsed={setResourcesUsed}
        recordUrl={`/api/workshops/sessions/${workshopSession.id}/resources`} disabled={done} />

      {/* The presentation runs in another window during the workshop, so
          this is the only way to prove it actually happened — same
          server-timestamped auto-capture as a counselling session, just
          not attributed to any one student since the roster can be the
          whole school. */}
      {!done && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-foreground font-medium text-sm">Session Proof (Photo/Video)</p>
            <button type="button" onClick={() => setCapturing((c) => !c)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-xs font-medium cursor-pointer">
              {capturing ? <><Pause className="h-3.5 w-3.5" /> Stop Capture</> : <><Play className="h-3.5 w-3.5" /> Start Capture</>}
            </button>
          </div>
          <SessionCapture sessionId={workshopSession.id} uploadUrl={`/api/workshops/sessions/${workshopSession.id}/media`} active={capturing} paused={false} onCaptured={refreshMedia} />
        </>
      )}

      {media.length > 0 && (
        <div>
          <p className="text-foreground font-medium text-sm mb-2">Captured Media</p>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {media.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2 text-foreground">
                  {m.mediaType === "video" ? <VideoIcon className="h-4 w-4 text-indigo-400" /> : <ImageIcon className="h-4 w-4 text-indigo-400" />}
                  {new Date(m.capturedAt).toLocaleString()}
                </span>
                <span className="flex items-center gap-3 shrink-0">
                  <a href={m.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
                    <LinkIcon className="h-3 w-3" /> Open
                  </a>
                  <button type="button" onClick={() => deleteMedia(m.id)} className="text-muted-foreground hover:text-red-400 cursor-pointer" aria-label="Delete">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!done && (
        <div className="flex justify-end">
          <button type="button" onClick={complete} disabled={completing} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete Workshop
          </button>
        </div>
      )}

      {showDelete && (
        <DeleteWorkshopModal workshopSession={workshopSession} onClose={() => setShowDelete(false)} onDeleted={() => router.push("/workspace/counselling")} />
      )}
    </div>
  );
}
