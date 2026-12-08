"use client";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

const MAX_GROUP_SIZE = 20;

// Same theme-filtered picker as CreateGroupModal, minus the theme choice
// itself (fixed to the group's own) and minus anyone already a member.
export default function AddGroupMembersModal({ groupId, theme, existingLeadIds, remainingSlots, onClose, onAdded }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/counselling/candidates?theme=${theme}`);
      const data = await res.json().catch(() => ({}));
      const all = res.ok ? data.students || [] : [];
      setStudents(all.filter((s) => !existingLeadIds.includes(s.id)));
    } finally { setLoading(false); }
  }, [theme, existingLeadIds]);

  useEffect(() => { loadCandidates(); }, [loadCandidates]);

  function toggle(id) {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < remainingSlots ? [...prev, id] : prev);
  }

  async function submit() {
    if (selected.length === 0) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/counselling/groups/${groupId}/members`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadIds: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to add students.");
      toast.success(`${selected.length} student(s) added.`);
      onAdded(students.filter((s) => selected.includes(s.id)).map((s) => ({ leadId: s.id, name: s.name, class: s.class })));
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-background border border-border rounded-xl shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium">Add Students</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-muted-foreground text-xs">Up to {remainingSlots} more (max {MAX_GROUP_SIZE} total)</p>
            <p className="text-xs text-foreground">{selected.length} / {remainingSlots}</p>
          </div>
          <div className="border border-border rounded-lg divide-y divide-border max-h-64 overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 text-muted-foreground animate-spin" /></div>
            ) : students.length === 0 ? (
              <p className="text-muted-foreground text-xs text-center py-6">No more students with this stream to add.</p>
            ) : students.map((s) => (
              <label key={s.id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/40">
                <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)} className="cursor-pointer" />
                <span className="text-foreground">{s.name}</span>
                {s.class && <span className="text-muted-foreground text-xs">{s.class}</span>}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="button" onClick={submit} disabled={saving || selected.length === 0} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Add
          </button>
        </div>
      </div>
    </div>
  );
}
