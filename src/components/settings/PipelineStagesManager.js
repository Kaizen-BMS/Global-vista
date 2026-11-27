"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Pencil, Check, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

/**
 * Lets GVE rename a specific school's own pipeline stages (Group Workshop
 * 1, Micro Group Session, …) without switching into that school — the
 * Settings > Schools counterpart to a school's own Kanban "Add Stage".
 * Renaming cascades every lead currently on that stage to the new name
 * server-side (see renameLeadPipelineStage), so nothing gets stranded.
 */
export default function PipelineStagesManager({ schools = [] }) {
  const [schoolId, setSchoolId] = useState("");
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [savingId, setSavingId] = useState(null);

  async function loadStages(id) {
    setSchoolId(id);
    setStages([]);
    cancelEdit();
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/settings/schools/${id}/pipeline-stages`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to load stages.");
      setStages(data.stages || []);
    } catch (err) { toast.error(err.message); } finally { setLoading(false); }
  }

  function startEdit(stage) { setEditingId(stage.id); setEditValue(stage.name); }
  function cancelEdit() { setEditingId(null); setEditValue(""); }

  async function saveEdit(stage) {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === stage.name) { cancelEdit(); return; }
    setSavingId(stage.id);
    try {
      const res = await apiFetch(`/api/settings/schools/${schoolId}/pipeline-stages`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stageId: stage.id, name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to rename stage.");
      setStages((prev) => prev.map((s) => (s.id === stage.id ? { ...s, name: trimmed } : s)));
      toast.success(`Stage renamed to "${trimmed}".`);
      cancelEdit();
    } catch (err) { toast.error(err.message); } finally { setSavingId(null); }
  }

  return (
    <div className="bg-card border border-border rounded-xl p-5">
      <h2 className="text-foreground font-medium mb-1">Pipeline Stages</h2>
      <p className="text-muted-foreground text-sm mb-4 max-w-2xl">
        Pick a school to rename its own admissions stages. Every student currently on a renamed stage moves to the new name automatically.
      </p>
      <select
        value={schoolId}
        onChange={(e) => loadStages(e.target.value)}
        className="px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer mb-4"
      >
        <option value="">Select a school…</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>

      {loading && (
        <p className="text-muted-foreground text-sm flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading stages…</p>
      )}

      {!loading && schoolId && stages.length > 0 && (
        <div className="space-y-2 max-w-md">
          {stages.map((stage) => (
            <div key={stage.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/40 border border-border">
              {editingId === stage.id ? (
                <>
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") saveEdit(stage); if (e.key === "Escape") cancelEdit(); }}
                    className="flex-1 min-w-0 px-2 py-1 rounded-md bg-card border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button type="button" onClick={() => saveEdit(stage)} disabled={savingId === stage.id} className="p-1.5 rounded-md bg-indigo-600 text-white disabled:opacity-60 cursor-pointer shrink-0">
                    {savingId === stage.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button type="button" onClick={cancelEdit} className="p-1.5 rounded-md text-muted-foreground hover:text-foreground cursor-pointer shrink-0">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex-1 min-w-0 truncate text-foreground text-sm">{stage.name}</span>
                  <button type="button" onClick={() => startEdit(stage)} className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition shrink-0">
                    <Pencil className="h-3.5 w-3.5" /> Rename
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && schoolId && stages.length === 0 && (
        <p className="text-muted-foreground text-sm">This school has no custom stages yet.</p>
      )}
    </div>
  );
}
