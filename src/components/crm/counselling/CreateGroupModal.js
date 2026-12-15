"use client";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

export const THEMES = [
  { value: "medical", label: "Medical" },
  { value: "non_medical", label: "Non-Medical" },
  { value: "commerce", label: "Commerce" },
  { value: "arts", label: "Arts" },
];
const MAX_GROUP_SIZE = 20;

// "Just like WhatsApp Group creation": theme first, then a capped
// multi-select of students — the group's name is entirely computed
// server-side, never typed here. `stageName` fixes which round (Micro
// Group Workshop or Group Workshop 2) this modal creates for — the
// caller picks it based on which tab opened the modal, not the user.
export default function CreateGroupModal({ stageName, title, onClose, onCreated }) {
  const [theme, setTheme] = useState("");
  const [students, setStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [selected, setSelected] = useState([]);
  const [classFilter, setClassFilter] = useState(""); // "" | "11" | "12"
  const [saving, setSaving] = useState(false);

  const visibleStudents = classFilter ? students.filter((s) => String(s.class || "").includes(classFilter)) : students;

  function classIds(cls) {
    return students.filter((s) => String(s.class || "").includes(cls)).map((s) => s.id);
  }

  function isClassFullySelected(cls) {
    const ids = classIds(cls);
    return ids.length > 0 && ids.every((id) => selected.includes(id));
  }

  function toggleClassSelection(cls, checked) {
    const ids = classIds(cls);
    setSelected((prev) => checked
      ? [...new Set([...prev, ...ids])].slice(0, MAX_GROUP_SIZE)
      : prev.filter((id) => !ids.includes(id)));
  }

  const loadCandidates = useCallback(async (t) => {
    setLoadingStudents(true);
    setSelected([]);
    try {
      const res = await apiFetch(`/api/counselling/candidates?theme=${t}&stageName=${encodeURIComponent(stageName)}`);
      const data = await res.json().catch(() => ({}));
      setStudents(res.ok ? data.students || [] : []);
    } finally { setLoadingStudents(false); }
  }, [stageName]);

  useEffect(() => { if (theme) loadCandidates(theme); }, [theme, loadCandidates]);

  function toggle(id) {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < MAX_GROUP_SIZE ? [...prev, id] : prev);
  }

  async function submit() {
    if (!theme || selected.length === 0) return;
    setSaving(true);
    try {
      const res = await apiFetch("/api/counselling/groups", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme, stageName, leadIds: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create group.");
      toast.success(`"${data.displayName}" created.`);
      onCreated();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-background border border-border rounded-xl shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium">{title || `New ${stageName}`}</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <select value={theme} onChange={(e) => setTheme(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer">
          <option value="">Select a theme…</option>
          {THEMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>

        {theme && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-muted-foreground text-xs">Select up to {MAX_GROUP_SIZE} students</p>
              <p className="text-xs text-foreground">{selected.length} / {MAX_GROUP_SIZE}</p>
            </div>
            <div className="flex items-center gap-1.5 mb-2">
              {[{ v: "", label: "All" }, { v: "11", label: "11th" }, { v: "12", label: "12th" }].map((f) => (
                <button key={f.v} type="button" onClick={() => setClassFilter(f.v)}
                  className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${classFilter === f.v ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                  {f.label}
                </button>
              ))}
              <span className="flex-1" />
              <div onClick={() => toggleClassSelection("11", !isClassFullySelected("11"))} className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer select-none">
                <input type="checkbox" checked={isClassFullySelected("11")} readOnly className="pointer-events-none cursor-pointer h-3.5 w-3.5" />
                All 11th
              </div>
              <div onClick={() => toggleClassSelection("12", !isClassFullySelected("12"))} className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer select-none">
                <input type="checkbox" checked={isClassFullySelected("12")} readOnly className="pointer-events-none cursor-pointer h-3.5 w-3.5" />
                All 12th
              </div>
            </div>
            <div className="border border-border rounded-lg divide-y divide-border max-h-64 overflow-y-auto">
              {loadingStudents ? (
                <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 text-muted-foreground animate-spin" /></div>
              ) : visibleStudents.length === 0 ? (
                <p className="text-muted-foreground text-xs text-center py-6">No students match this filter.</p>
              ) : visibleStudents.map((s) => (
                <div key={s.id} onClick={() => toggle(s.id)} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/40 select-none">
                  <input type="checkbox" checked={selected.includes(s.id)} readOnly className="pointer-events-none cursor-pointer" />
                  <span className="text-foreground">{s.name}</span>
                  {s.class && <span className="text-muted-foreground text-xs">{s.class}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="button" onClick={submit} disabled={saving || !theme || selected.length === 0} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create Group
          </button>
        </div>
      </div>
    </div>
  );
}
