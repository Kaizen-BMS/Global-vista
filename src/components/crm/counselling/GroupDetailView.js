"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play, Loader2, CheckCircle2, Clock, UserPlus, UserMinus, Trash2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { getBrowserLocation } from "@/components/shared/getBrowserLocation";
import { useBreadcrumbLabel } from "@/lib/helpers/breadcrumbLabel";
import AddGroupMembersModal from "@/components/crm/counselling/AddGroupMembersModal";

const MAX_GROUP_SIZE = 20;

function DeleteGroupModal({ group, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/counselling/groups/${group.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete group.");
      onDeleted();
    } catch (err) { toast.error(err.message); setDeleting(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-background border border-border rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium flex items-center gap-2"><Trash2 className="h-4 w-4 text-red-500" /> Delete Group</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <p className="text-muted-foreground text-sm">Delete "{group.display_name}"? Its past sessions and captured proof stay on record, but the group itself won't be usable for new sessions.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="button" onClick={handleDelete} disabled={deleting} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete Group
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GroupDetailView({ group, members: initialMembers, initialSessions }) {
  const router = useRouter();
  useBreadcrumbLabel(group.display_name);
  const [members, setMembers] = useState(initialMembers);
  const [sessions, setSessions] = useState(initialSessions);
  const [starting, setStarting] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  async function removeMember(leadId) {
    setRemovingId(leadId);
    try {
      const res = await apiFetch(`/api/counselling/groups/${group.id}/members/${leadId}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Failed to remove student."); }
      setMembers((prev) => prev.filter((m) => m.leadId !== leadId));
      toast.success("Student removed from the group.");
    } catch (err) { toast.error(err.message); } finally { setRemovingId(null); }
  }

  async function startSession() {
    setStarting(true);
    try {
      const location = await getBrowserLocation();
      const res = await apiFetch("/api/counselling/sessions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionType: "micro_group", groupId: group.id, locationLat: location?.lat, locationLng: location?.lng }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start session.");
      router.push(`/workspace/counselling/sessions/${data.id}`);
    } catch (err) { toast.error(err.message); setStarting(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-foreground font-medium text-sm">Students ({members.length})</p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setShowAddMembers(true)} disabled={members.length >= MAX_GROUP_SIZE}
            className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            <UserPlus className="h-3.5 w-3.5" /> Add Students
          </button>
          <button type="button" onClick={() => setShowDelete(true)} className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 cursor-pointer">
            <Trash2 className="h-3.5 w-3.5" /> Delete Group
          </button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-1.5">
        {members.map((m) => (
          <div key={m.leadId} className="flex items-center justify-between px-3 py-2 text-sm group">
            <span className="text-foreground">{m.name}</span>
            <span className="flex items-center gap-3">
              {m.class && <span className="text-muted-foreground text-xs">{m.class}</span>}
              <button type="button" onClick={() => removeMember(m.leadId)} disabled={removingId === m.leadId}
                className="text-muted-foreground hover:text-red-400 cursor-pointer opacity-0 group-hover:opacity-100 transition disabled:opacity-60" aria-label="Remove student">
                {removingId === m.leadId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserMinus className="h-3.5 w-3.5" />}
              </button>
            </span>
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
                {s.status === "completed" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : s.capture_ended_at ? <Clock className="h-3.5 w-3.5 text-amber-400" /> : <Clock className="h-3.5 w-3.5 text-indigo-400" />}
                {new Date(s.started_at).toLocaleString()}
              </span>
              <span className="text-muted-foreground text-xs">
                {s.counsellorName} · {s.status === "completed" ? `Completed · ${s.durationMinutes ?? 0} min` : s.capture_ended_at ? "Awaiting completion" : "In progress"}
              </span>
            </button>
          ))}
        </div>
      </div>

      {showAddMembers && (
        <AddGroupMembersModal
          groupId={group.id}
          theme={group.theme}
          stageName={group.stage_name}
          existingLeadIds={members.map((m) => m.leadId)}
          remainingSlots={MAX_GROUP_SIZE - members.length}
          onClose={() => setShowAddMembers(false)}
          onAdded={(added) => { setShowAddMembers(false); setMembers((prev) => [...prev, ...added].sort((a, b) => a.name.localeCompare(b.name))); }}
        />
      )}
      {showDelete && (
        <DeleteGroupModal group={group} onClose={() => setShowDelete(false)} onDeleted={() => router.push("/workspace/counselling")} />
      )}
    </div>
  );
}
