"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play, Loader2, CheckCircle2, Clock } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

export default function GroupDetailView({ group, members, initialSessions }) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initialSessions);
  const [starting, setStarting] = useState(false);

  async function startSession() {
    setStarting(true);
    try {
      const res = await apiFetch("/api/counselling/sessions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionType: "micro_group", groupId: group.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start session.");
      router.push(`/workspace/counselling/sessions/${data.id}`);
    } catch (err) { toast.error(err.message); setStarting(false); }
  }

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border rounded-xl p-1.5">
        {members.map((m) => (
          <div key={m.leadId} className="flex items-center justify-between px-3 py-2 text-sm">
            <span className="text-foreground">{m.name}</span>
            {m.class && <span className="text-muted-foreground text-xs">{m.class}</span>}
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button type="button" onClick={startSession} disabled={starting} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
          {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start New Session
        </button>
      </div>

      <div>
        <p className="text-foreground font-medium text-sm mb-2">Past Sessions</p>
        <div className="bg-card border border-border rounded-xl divide-y divide-border">
          {sessions.length === 0 ? (
            <p className="text-muted-foreground text-xs text-center py-6">No sessions run yet.</p>
          ) : sessions.map((s) => (
            <button key={s.id} type="button" onClick={() => router.push(`/workspace/counselling/sessions/${s.id}`)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition cursor-pointer">
              <span className="flex items-center gap-2 text-sm text-foreground">
                {s.status === "completed" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Clock className="h-3.5 w-3.5 text-amber-400" />}
                {new Date(s.started_at).toLocaleString()}
              </span>
              <span className="text-muted-foreground text-xs">{s.counsellorName} · {s.status === "completed" ? "Completed" : "In progress"}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
