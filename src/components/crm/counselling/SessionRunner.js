"use client";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, Sparkles, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, RefreshCw, Play, Pause } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import SessionCapture from "@/components/crm/counselling/SessionCapture";
import CareerComparisonTable from "@/components/crm/counselling/CareerComparisonTable";

function StepPanel({ stepNumber, title, workshopType, accessType, resourceFileId, resourceName, notes, onSave, saving, disabled, hasResource = true }) {
  // One flat dropdown of candidate files (already filtered server-side to
  // this workshop's type and this step's access type — view_only for
  // "discuss on screen", printable for "print and hand out") instead of
  // folder-then-file: no folder to pick, nothing to duplicate between steps.
  const [files, setFiles] = useState([]);
  const [fileId, setFileId] = useState(resourceFileId ? String(resourceFileId) : "");
  const [text, setText] = useState(notes || "");

  useEffect(() => {
    if (!hasResource) return;
    (async () => {
      const res = await apiFetch(`/api/resources/candidates?workshopType=${workshopType}&accessType=${accessType}`);
      const data = await res.json().catch(() => ({}));
      setFiles(res.ok ? data.files || [] : []);
    })();
  }, [hasResource, workshopType, accessType]);

  // Periodic silent save every 45s while the step is editable, so a
  // crashed tab or a direct cut never loses typed-but-unsaved progress —
  // resuming the session just shows whatever last auto-saved.
  useEffect(() => {
    if (disabled) return;
    const t = setInterval(() => onSave({ resourceFileId: fileId || null, notes: text }, true), 45000);
    return () => clearInterval(t);
  }, [disabled, fileId, text, onSave]);

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <p className="text-foreground font-medium text-sm">Step {stepNumber} — {title}</p>
      {hasResource && (
        <select value={fileId} onChange={(e) => setFileId(e.target.value)} disabled={disabled} className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer disabled:opacity-60">
          <option value="">{resourceName || "Select a resource…"}</option>
          {files.map((f) => <option key={f.id} value={f.id}>{f.file_name}</option>)}
        </select>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} rows={3}
        placeholder={hasResource ? "Notes…" : "The three careers selected in this session…"}
        className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
      {!disabled && (
        <div className="flex justify-end">
          <button type="button" onClick={() => onSave({ resourceFileId: fileId || null, notes: text })} disabled={saving}
            className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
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

export default function SessionRunner({ initialSession, attendees, initialMedia }) {
  const [session, setSession] = useState(initialSession);
  const [media, setMedia] = useState(initialMedia);
  const [savingStep, setSavingStep] = useState(null);
  const [completing, setCompleting] = useState(false);
  const [paused, setPaused] = useState(false);
  const active = session.status === "in_progress";

  const saveStep = useCallback(async (step, payload, silent = false) => {
    if (!silent) setSavingStep(step);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${session.id}/step`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step, ...payload, silent }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save.");
      if (!silent) toast.success(`Step ${step} saved.`);
    } catch (err) { if (!silent) toast.error(err.message); } finally { if (!silent) setSavingStep(null); }
  }, [session.id]);

  const saveStep1 = useCallback((p, silent) => saveStep(1, p, silent), [saveStep]);
  const saveStep2 = useCallback((p, silent) => saveStep(2, p, silent), [saveStep]);
  const saveStep3 = useCallback((p, silent) => saveStep(3, p, silent), [saveStep]);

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
      <SessionCapture sessionId={session.id} attendeeLeadIds={attendees.map((a) => a.id)} active={active && !paused} paused={paused} onCaptured={refreshMedia} />
      {active && (
        <div className="flex justify-end -mt-3">
          <button type="button" onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
            {paused ? <><Play className="h-3.5 w-3.5" /> Resume Capture</> : <><Pause className="h-3.5 w-3.5" /> Pause Capture</>}
          </button>
        </div>
      )}

      <StepPanel stepNumber={1} title="View Resource" workshopType={session.session_type} accessType="view_only" resourceFileId={session.step1_resource_file_id} resourceName={session.step1ResourceName} notes={session.step1_notes} onSave={saveStep1} saving={savingStep === 1} disabled={!active} />
      <StepPanel stepNumber={2} title="Printable Resource" workshopType={session.session_type} accessType="printable" resourceFileId={session.step2_resource_file_id} resourceName={session.step2ResourceName} notes={session.step2_notes} onSave={saveStep2} saving={savingStep === 2} disabled={!active} />
      <StepPanel stepNumber={3} title="Three Selected Careers" notes={session.step3_notes} onSave={saveStep3} saving={savingStep === 3} disabled={!active} hasResource={false} />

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
