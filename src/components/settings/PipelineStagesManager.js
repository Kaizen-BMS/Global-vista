"use client";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, Pencil, Check, X, Plus } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

/**
 * Every school is provisioned with the identical pipeline stage set
 * (Group Workshop 1, …), so GVE manages the shared pipeline here as ONE
 * list instead of school-by-school — a rename or a new stage is applied
 * to every school at once (see renamePipelineStageForAllSchools/
 * addPipelineStageAtStartForAllSchools, companySwitch.js). Renaming
 * cascades every lead currently on that stage to the new name, per
 * school, so nothing gets stranded.
 */
export default function PipelineStagesManager() {
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [addingBusy, setAddingBusy] = useState(false);

  useEffect(() => { loadStages(); }, []);

  async function loadStages() {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/settings/schools/pipeline-stages`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to load stages.");
      setStages(data.stages || []);
    } catch (err) { toast.error(err.message); } finally { setLoading(false); }
  }

  function startEdit(stage) { setEditingId(stage.id); setEditValue(stage.name); }
  function cancelEdit() { setEditingId(null); setEditValue(""); }

  function reportErrors(errors, successMessage) {
    if (errors?.length) toast.error(`Applied to most schools, but ${errors.length} failed: ${errors.map((e) => `${e.name} (${e.message})`).join("; ")}`);
    else toast.success(successMessage);
  }

  async function saveEdit(stage) {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === stage.name) { cancelEdit(); return; }
    setSavingId(stage.id);
    try {
      const res = await apiFetch(`/api/settings/schools/pipeline-stages`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldName: stage.name, newName: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to rename stage.");
      setStages((prev) => prev.map((s) => (s.id === stage.id ? { ...s, name: trimmed } : s)));
      reportErrors(data.errors, `Renamed to "${trimmed}" across every school.`);
      cancelEdit();
    } catch (err) { toast.error(err.message); } finally { setSavingId(null); }
  }

  async function submitAdd() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setAddingBusy(true);
    try {
      const res = await apiFetch(`/api/settings/schools/pipeline-stages`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to add stage.");
      reportErrors(data.errors, `"${trimmed}" added as the first stage across every school.`);
      setNewName(""); setAdding(false);
      await loadStages();
    } catch (err) { toast.error(err.message); } finally { setAddingBusy(false); }
  }

  return (
    <div className="bg-card border border-border rounded-xl p-5">
      <h2 className="text-foreground font-medium mb-1">Pipeline Stages</h2>
      <p className="text-muted-foreground text-sm mb-4 max-w-2xl">
        Every school shares the same admissions pipeline. Rename a stage or add a new first stage here — it applies across every school at once, and every student currently on a renamed stage moves to the new name automatically.
      </p>

      {loading && (
        <p className="text-muted-foreground text-sm flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading stages…</p>
      )}

      {!loading && (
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

          {stages.length === 0 && <p className="text-muted-foreground text-sm">No schools with a custom pipeline yet.</p>}

          {adding ? (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/40 border border-border">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") submitAdd(); if (e.key === "Escape") { setAdding(false); setNewName(""); } }}
                placeholder="New first-stage name"
                className="flex-1 min-w-0 px-2 py-1 rounded-md bg-card border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button type="button" onClick={submitAdd} disabled={addingBusy || !newName.trim()} className="p-1.5 rounded-md bg-indigo-600 text-white disabled:opacity-60 cursor-pointer shrink-0">
                {addingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              </button>
              <button type="button" onClick={() => { setAdding(false); setNewName(""); }} className="p-1.5 rounded-md text-muted-foreground hover:text-foreground cursor-pointer shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition cursor-pointer">
              <Plus className="h-3.5 w-3.5" /> Add a first stage (e.g. "New Lead")
            </button>
          )}
        </div>
      )}
    </div>
  );
}
