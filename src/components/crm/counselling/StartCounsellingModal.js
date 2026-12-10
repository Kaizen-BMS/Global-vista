"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { getBrowserLocation } from "@/components/shared/getBrowserLocation";
import { THEMES } from "@/components/crm/counselling/CreateGroupModal";

/**
 * Started right from the (stage-filtered) Leads list's own bulk-select
 * toolbar — a counsellor ticks the students they're about to counsel and
 * starts the session from there, instead of re-finding each one by name
 * on the separate Counselling page.
 */
export default function StartCounsellingModal({ leadIds, onClose }) {
  const router = useRouter();
  const [theme, setTheme] = useState("");
  const [busy, setBusy] = useState(false);

  async function createGroup() {
    if (!theme) return;
    setBusy(true);
    try {
      const res = await apiFetch("/api/counselling/groups", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme, leadIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create the group.");
      toast.success(`"${data.displayName}" created.`);
      router.push(`/workspace/counselling/groups/${data.id}`);
    } catch (err) { toast.error(err.message); setBusy(false); }
  }

  async function startIndividual() {
    setBusy(true);
    try {
      const location = await getBrowserLocation();
      const res = await apiFetch("/api/counselling/sessions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionType: "individual", leadId: leadIds[0], locationLat: location?.lat, locationLng: location?.lng }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start the session.");
      router.push(`/workspace/counselling/sessions/${data.id}`);
    } catch (err) { toast.error(err.message); setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-background border border-border rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium">Start Counselling — {leadIds.length} student{leadIds.length === 1 ? "" : "s"} selected</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        {leadIds.length === 1 && (
          <button type="button" onClick={startIndividual} disabled={busy}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-sm font-medium disabled:opacity-60 cursor-pointer">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Start Individual Counselling Session
          </button>
        )}

        <div className="space-y-2">
          <p className="text-muted-foreground text-xs">Or create a Micro Group Workshop with the selected student{leadIds.length === 1 ? "" : "s"}:</p>
          <select value={theme} onChange={(e) => setTheme(e.target.value)} disabled={busy} className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer disabled:opacity-60">
            <option value="">Select a theme…</option>
            {THEMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <button type="button" onClick={createGroup} disabled={busy || !theme}
            className="w-full btn-brand flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create Micro Group Workshop
          </button>
        </div>
      </div>
    </div>
  );
}
