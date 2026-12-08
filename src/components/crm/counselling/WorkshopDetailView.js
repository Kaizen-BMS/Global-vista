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
  const [classFilter, setClassFilter] = useState(""); // "" | "11" | "12"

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

      <div className="flex items-center justify-between">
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
            <input type="checkbox" checked={allStudentAttended} onChange={(e) => toggleAll("studentAttended", e.target.checked)} title="Mark all attended" className="cursor-pointer h-4 w-4" />
          </span>
          <span className="w-28 flex flex-col items-center gap-1">
            Parent Attended
            <input type="checkbox" checked={allParentAttended} onChange={(e) => toggleAll("parentAttended", e.target.checked)} title="Mark all attended" className="cursor-pointer h-4 w-4" />
          </span>
        </div>
        <div className="divide-y divide-border">
          {visibleRoster.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-8">No students match this filter.</p>
          ) : visibleRoster.map((r) => (
            <div key={r.leadId} className="grid grid-cols-[1fr_auto_auto] items-center gap-6 px-4 py-3 text-sm">
              <span className="text-foreground truncate">{r.name} <span className="text-muted-foreground text-xs">· {r.class ? `${r.class} · ` : ""}{r.stage}</span></span>
              <span className="w-28 flex justify-center"><input type="checkbox" checked={!!r.studentAttended} onChange={() => toggle(r.leadId, "studentAttended")} className="cursor-pointer h-4 w-4" /></span>
              <span className="w-28 flex justify-center"><input type="checkbox" checked={!!r.parentAttended} onChange={() => toggle(r.leadId, "parentAttended")} className="cursor-pointer h-4 w-4" /></span>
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
