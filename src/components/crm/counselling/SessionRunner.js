"use client";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, Sparkles, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, RefreshCw } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import SessionCapture from "@/components/crm/counselling/SessionCapture";
import CareerComparisonTable from "@/components/crm/counselling/CareerComparisonTable";

function StepPanel({ stepNumber, title, folders, resourceFileId, resourceName, notes, onSave, saving, disabled, hasResource = true }) {
  const [folderId, setFolderId] = useState("");
  const [files, setFiles] = useState([]);
  const [fileId, setFileId] = useState(resourceFileId || "");
  const [text, setText] = useState(notes || "");

  const loadFiles = useCallback(async (fid) => {
    if (!fid) { setFiles([]); return; }
    const res = await apiFetch(`/api/resources/files?folderId=${fid}`);
    const data = await res.json().catch(() => ({}));
    setFiles(res.ok ? data.files || [] : []);
  }, []);

  useEffect(() => { if (folderId) loadFiles(folderId); }, [folderId, loadFiles]);

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <p className="text-foreground font-medium text-sm">Step {stepNumber} — {title}</p>
      {hasResource && (
        <div className="grid grid-cols-2 gap-2">
          <select value={folderId} onChange={(e) => setFolderId(e.target.value)} disabled={disabled} className="px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer disabled:opacity-60">
            <option value="">{resourceName ? `Current: ${resourceName}` : "Select a folder…"}</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <select value={fileId} onChange={(e) => setFileId(e.target.value)} disabled={disabled || !folderId} className="px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer disabled:opacity-60">
            <option value="">Select a file…</option>
            {files.map((f) => <option key={f.id} value={f.id}>{f.file_name}</option>)}
          </select>
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} rows={3}
        placeholder={hasResource ? "Notes from discussing this resource…" : "The three careers selected in this session…"}
        className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
      {!disabled && (
        <div className="flex justify-end">
          <button type="button" onClick={() => onSave({ resourceFileId: fileId || null, notes: text })} disabled={saving}
            className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save Step {stepNumber}
          </button>
        </div>
      )}
    </div>
  );
}

function AiComparisonPanel({ sessionId, leadName, initialComparisonJson, initialShareToken }) {
  const [comparison, setComparison] = useState(initialComparisonJson ? JSON.parse(initialComparisonJson) : null);
  const [shareToken, setShareToken] = useState(initialShareToken || null);
  const [generating, setGenerating] = useState(false);

  async function generate(regenerate) {
    setGenerating(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${sessionId}/ai-comparison`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to generate the comparison.");
      setComparison(data.comparison);
      setShareToken(data.shareToken);
      toast.success("AI Career Comparison ready.");
    } catch (err) { toast.error(err.message); } finally { setGenerating(false); }
  }

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-foreground text-sm font-medium"><Sparkles className="h-4 w-4 text-indigo-400" /> AI Career Comparison</span>
        <div className="flex items-center gap-2">
          {shareToken && (
            <a href={`/career-comparison/${shareToken}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
              <LinkIcon className="h-3 w-3" /> Shareable link
            </a>
          )}
          <button type="button" onClick={() => generate(!!comparison)} disabled={generating}
            className="btn-brand flex items-center gap-2 px-3 py-1.5 rounded-lg text-white text-xs font-medium disabled:opacity-60 cursor-pointer">
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : comparison ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            {generating ? "Researching…" : comparison ? "Regenerate" : "Generate"}
          </button>
        </div>
      </div>
      {comparison && <CareerComparisonTable comparison={comparison} leadName={leadName} />}
    </div>
  );
}

export default function SessionRunner({ initialSession, attendees, folders, initialMedia }) {
  const [session, setSession] = useState(initialSession);
  const [media, setMedia] = useState(initialMedia);
  const [savingStep, setSavingStep] = useState(null);
  const [completing, setCompleting] = useState(false);
  const active = session.status === "in_progress";

  async function saveStep(step, payload) {
    setSavingStep(step);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${session.id}/step`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save.");
      toast.success(`Step ${step} saved.`);
    } catch (err) { toast.error(err.message); } finally { setSavingStep(null); }
  }

  async function refreshMedia() {
    const res = await apiFetch(`/api/counselling/sessions/${session.id}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok) setMedia(data.media || []);
  }

  async function complete() {
    setCompleting(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${session.id}/complete`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to complete session.");
      setSession((s) => ({ ...s, status: "completed" }));
      toast.success("Session completed.");
    } catch (err) { toast.error(err.message); } finally { setCompleting(false); }
  }

  return (
    <div className="space-y-5">
      <SessionCapture sessionId={session.id} attendeeLeadIds={attendees.map((a) => a.id)} active={active} onCaptured={refreshMedia} />

      <StepPanel stepNumber={1} title="Discuss Resource" folders={folders} resourceFileId={session.step1_resource_file_id} resourceName={session.step1ResourceName} notes={session.step1_notes} onSave={(p) => saveStep(1, p)} saving={savingStep === 1} disabled={!active} />
      <StepPanel stepNumber={2} title="Discuss & Share Print of Resource" folders={folders} resourceFileId={session.step2_resource_file_id} resourceName={session.step2ResourceName} notes={session.step2_notes} onSave={(p) => saveStep(2, p)} saving={savingStep === 2} disabled={!active} />
      <StepPanel stepNumber={3} title="Three Selected Careers" folders={folders} notes={session.step3_notes} onSave={(p) => saveStep(3, p)} saving={savingStep === 3} disabled={!active} hasResource={false} />

      {session.session_type === "individual" && (
        <AiComparisonPanel sessionId={session.id} leadName={session.leadName} initialComparisonJson={session.ai_comparison_json} initialShareToken={session.ai_share_token} />
      )}

      {media.length > 0 && (
        <div>
          <p className="text-foreground font-medium text-sm mb-2">Captured Media</p>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {media.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2 text-foreground">
                  {m.mediaType === "photo" ? <ImageIcon className="h-4 w-4 text-indigo-400" /> : <VideoIcon className="h-4 w-4 text-indigo-400" />}
                  {m.leadName} · {new Date(m.capturedAt).toLocaleTimeString()}
                </span>
                <a href={`/api/public/media/${m.shareToken}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
                  <LinkIcon className="h-3 w-3" /> Open link
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {active && (
        <div className="flex justify-end">
          <button type="button" onClick={complete} disabled={completing} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete Session
          </button>
        </div>
      )}
    </div>
  );
}
