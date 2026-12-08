"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2, X, FolderOpen } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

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

export default function WorkshopDetailView({ workshopSession, initialRoster }) {
  const router = useRouter();
  const [roster, setRoster] = useState(initialRoster);
  const [saving, setSaving] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  function toggle(leadId, field) {
    setRoster((prev) => prev.map((r) => r.leadId === leadId ? { ...r, [field]: r[field] ? 0 : 1 } : r));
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <a href="/workspace/resources" className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300">
          <FolderOpen className="h-3.5 w-3.5" /> Open Introductory Workshop Resources
        </a>
        <button type="button" onClick={() => setShowDelete(true)} className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 cursor-pointer">
          <Trash2 className="h-3.5 w-3.5" /> Delete Workshop
        </button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-4 py-2 border-b border-border text-xs text-muted-foreground font-medium">
          <span>Student</span>
          <span className="w-24 text-center">Student Attended</span>
          <span className="w-24 text-center">Parent Attended</span>
        </div>
        <div className="divide-y divide-border">
          {roster.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-8">No students in this workshop's roster.</p>
          ) : roster.map((r) => (
            <div key={r.leadId} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-2.5 text-sm">
              <span className="text-foreground truncate">{r.name} {r.stage && <span className="text-muted-foreground text-xs">· {r.stage}</span>}</span>
              <span className="w-24 flex justify-center"><input type="checkbox" checked={!!r.studentAttended} onChange={() => toggle(r.leadId, "studentAttended")} className="cursor-pointer h-4 w-4" /></span>
              <span className="w-24 flex justify-center"><input type="checkbox" checked={!!r.parentAttended} onChange={() => toggle(r.leadId, "parentAttended")} className="cursor-pointer h-4 w-4" /></span>
            </div>
          ))}
        </div>
      </div>

      {roster.length > 0 && (
        <div className="flex justify-end">
          <button type="button" onClick={save} disabled={saving} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Attendance
          </button>
        </div>
      )}

      {showDelete && (
        <DeleteWorkshopModal workshopSession={workshopSession} onClose={() => setShowDelete(false)} onDeleted={() => router.push("/workspace/counselling")} />
      )}
    </div>
  );
}
