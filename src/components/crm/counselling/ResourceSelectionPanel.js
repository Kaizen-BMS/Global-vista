"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, FolderOpen, ExternalLink } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

/**
 * Replaces the old one-resource-per-step dropdowns: the counsellor can now
 * tick as many Resources files as needed for this session and open every
 * one of them in its own browser window with a single click — matching
 * "resources selection jo multiple ho sakta hai aur utne windows me open
 * hoga." Each window is pre-opened synchronously (before the async file
 * lookups resolve) so popup blockers don't eat any of them.
 */
export default function ResourceSelectionPanel({ sessionId, workshopType, resourcesUsed, onUsed, recordUrl, disabled }) {
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState([]);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await apiFetch(`/api/resources/candidates?workshopType=${workshopType}`);
      const data = await res.json().catch(() => ({}));
      setFiles(res.ok ? data.files || [] : []);
    })();
  }, [workshopType]);

  function toggle(id) {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  async function openSelected() {
    if (selected.length === 0) return;
    setOpening(true);
    // Open every window up front, synchronously, inside the click handler —
    // doing this after the awaited fetches below would get each one
    // blocked as a non-user-initiated popup.
    const windows = selected.map(() => window.open("about:blank", "_blank"));
    try {
      await Promise.all(selected.map(async (id, i) => {
        const res = await apiFetch(`/api/resources/files/${id}`);
        const data = await res.json().catch(() => ({}));
        const w = windows[i];
        if (res.ok && w) w.location.href = data.viewerUrl || data.url;
        else if (w) w.close();
      }));
      const res = await apiFetch(recordUrl, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceFileIds: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to record opened resources.");
      onUsed(data.resourcesUsed || []);
      setSelected([]);
      toast.success(`Opened ${selected.length} resource${selected.length === 1 ? "" : "s"}.`);
    } catch (err) { toast.error(err.message); } finally { setOpening(false); }
  }

  const usedIds = new Set((resourcesUsed || []).map((r) => r.id));

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <p className="text-foreground font-medium text-sm flex items-center gap-2"><FolderOpen className="h-4 w-4" /> Resources</p>
      {files.length === 0 ? (
        <p className="text-muted-foreground text-sm">No Resources material tagged for this workshop type yet.</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border max-h-56 overflow-y-auto">
          {files.map((f) => (
            <label key={f.id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/40">
              <input type="checkbox" checked={selected.includes(f.id)} onChange={() => toggle(f.id)} disabled={disabled} className="cursor-pointer h-4 w-4" />
              <span className="flex-1 text-foreground truncate">{f.file_name}</span>
              <span className="text-muted-foreground text-xs shrink-0">{f.access_type === "printable" ? "Printable" : "View only"}</span>
              {usedIds.has(f.id) && <span className="text-emerald-400 text-xs shrink-0">Opened</span>}
            </label>
          ))}
        </div>
      )}
      {!disabled && (
        <div className="flex justify-end">
          <button type="button" onClick={openSelected} disabled={opening || selected.length === 0}
            className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
            Open Selected{selected.length > 0 ? ` (${selected.length})` : ""}
          </button>
        </div>
      )}
    </div>
  );
}
