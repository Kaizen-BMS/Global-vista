"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, Sparkles, Image as ImageIcon, Video as VideoIcon, Link as LinkIcon, RefreshCw, Play, Pause, UserCheck, UserX, ArrowRightCircle, Clock, Trash2, FileCheck2, Download } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { useBreadcrumbLabel } from "@/lib/helpers/breadcrumbLabel";
import SessionCapture from "@/components/crm/counselling/SessionCapture";
import ResourceSelectionPanel from "@/components/crm/counselling/ResourceSelectionPanel";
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
        placeholder={hasResource ? "Notes…" : "Any notes from this session…"}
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

// Matches the UDAAN — Personalised career research generator mockup
// exactly: Class (XI/XII), Stream, Subject combination, Previous marks
// and subject marks, Predicted Class XII marks, then the student's three
// career choices. Pre-filled from the student's own profile (intakeFields,
// the same Student Information custom fields the Students table reads),
// and editing it here saves straight back to those same fields — see
// saveIndividualIntakeFields (counsellingSessions.js) — so this form,
// the Students list, and the lead's own profile never disagree.
function CareerResearchPanel({ sessionId, leadName, intakeFields, initialComparisonJson, initialShareToken }) {
  const [comparison, setComparison] = useState(initialComparisonJson ? JSON.parse(initialComparisonJson) : null);
  const [shareToken, setShareToken] = useState(initialShareToken || null);
  const [generating, setGenerating] = useState(false);
  // Locked once a comparison exists (nothing left to accidentally change
  // out from under an already-generated result) — "Edit" re-opens the
  // fields so Regenerate can actually run with different answers, instead
  // of silently regenerating the exact same thing again.
  const [locked, setLocked] = useState(!!initialComparisonJson);
  const [form, setForm] = useState(() => ({
    class: intakeFields?.class === "11th" ? "11th" : "12th",
    stream: intakeFields?.stream || "",
    subjects: intakeFields?.subjects || "",
    previousMarks: intakeFields?.previousMarks || "",
    predictedMarks: intakeFields?.predictedMarks || "",
    careerChoice1: intakeFields?.careerChoice1 || "",
    careerChoice2: intakeFields?.careerChoice2 || "",
    careerChoice3: intakeFields?.careerChoice3 || "",
  }));

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  function setField(key, value) { setForm((f) => ({ ...f, [key]: value })); }

  async function downloadPdf() {
    setDownloadingPdf(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${sessionId}/ai-comparison/pdf`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to open the PDF.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) { toast.error(err.message); } finally { setDownloadingPdf(false); }
  }

  async function generate(regenerate) {
    if (!form.careerChoice1.trim() || !form.careerChoice2.trim() || !form.careerChoice3.trim()) {
      toast.error("Fill in all three career choices first.");
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${sessionId}/ai-comparison`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate, formValues: form }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to generate the comparison.");
      setComparison(data.comparison);
      setShareToken(data.shareToken);
      setLocked(true);
      toast.success("AI Career Comparison ready.");
    } catch (err) { toast.error(err.message); } finally { setGenerating(false); }
  }

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-foreground text-sm font-medium"><Sparkles className="h-4 w-4 text-indigo-400" /> UDAAN – Personalised career research generator</span>
          <div className="flex items-center gap-3 shrink-0">
            {shareToken && (
              <a href={`/career-comparison/${shareToken}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
                <LinkIcon className="h-3 w-3" /> Shareable link
              </a>
            )}
            {comparison && (
              <button type="button" onClick={downloadPdf} disabled={downloadingPdf}
                className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs cursor-pointer disabled:opacity-60">
                {downloadingPdf ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />} Download PDF
              </button>
            )}
            {locked && (
              <button type="button" onClick={() => setLocked(false)} className="text-xs text-muted-foreground hover:text-foreground cursor-pointer">Edit</button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Class</label>
            <div className="flex items-center gap-4">
              {["11th", "12th"].map((v) => (
                <label key={v} className="flex items-center gap-1.5 text-sm text-foreground cursor-pointer">
                  <input type="radio" name={`class-${sessionId}`} checked={form.class === v} onChange={() => setField("class", v)} disabled={locked} />
                  {v === "11th" ? "XI" : "XII"}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Stream</label>
            <select value={form.stream} onChange={(e) => setField("stream", e.target.value)} disabled={locked}
              className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer disabled:opacity-60">
              <option value="">Select…</option>
              {["Medical", "Non-Medical", "Arts", "Commerce"].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Subject combination</label>
            <input value={form.subjects} onChange={(e) => setField("subjects", e.target.value)} disabled={locked} placeholder="Subjects studied"
              className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
          </div>
          <div />
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Previous marks and subject marks</label>
            <input value={form.previousMarks} onChange={(e) => setField("previousMarks", e.target.value)} disabled={locked} placeholder="e.g. 72%, Biology 80%"
              className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Predicted Class XII marks</label>
            <input value={form.predictedMarks} onChange={(e) => setField("predictedMarks", e.target.value)} disabled={locked} placeholder="e.g. 75%"
              className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
          </div>
        </div>

        <div className="border-t border-border pt-3 space-y-3">
          <p className="text-foreground text-sm font-medium">Student's three career choices</p>
          {[1, 2, 3].map((n) => (
            <div key={n}>
              <label className="block text-xs text-muted-foreground mb-1.5">Career choice {n}</label>
              <input value={form[`careerChoice${n}`]} onChange={(e) => setField(`careerChoice${n}`, e.target.value)} disabled={locked} placeholder="Enter career or profession"
                className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm disabled:opacity-60" />
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={() => generate(!!comparison)} disabled={generating}
            className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : comparison ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            {generating ? "Researching…" : comparison ? "Regenerate" : "Generate Research & Comparison"}
          </button>
        </div>
      </div>
      {comparison && <CareerComparisonTable comparison={comparison} leadName={leadName} />}
    </div>
  );
}

function formatDuration(totalSeconds) {
  if (totalSeconds == null || totalSeconds < 0) return "—";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
}

function AttendancePanel({ sessionId, attendees, initialAttendance, onAttendanceChange, disabled }) {
  const [attendance, setAttendance] = useState(() => {
    const map = {};
    for (const a of attendees) map[a.id] = true;
    for (const row of initialAttendance || []) map[row.leadId] = !!row.attended;
    return map;
  });
  const [busyLeadId, setBusyLeadId] = useState(null);

  async function toggleAttendance(leadId) {
    const next = !attendance[leadId];
    setBusyLeadId(leadId);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${sessionId}/attendance`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, attended: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save attendance.");
      setAttendance((m) => {
        const updated = { ...m, [leadId]: next };
        onAttendanceChange?.(updated);
        return updated;
      });
    } catch (err) { toast.error(err.message); } finally { setBusyLeadId(null); }
  }

  return (
    <div className="bg-card border border-border rounded-xl divide-y divide-border">
      {attendees.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
          <span className="text-foreground">{a.name}</span>
          <button type="button" onClick={() => toggleAttendance(a.id)} disabled={disabled || busyLeadId === a.id}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${attendance[a.id] ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>
            {busyLeadId === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : attendance[a.id] ? <UserCheck className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
            {attendance[a.id] ? "Present" : "Absent"}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Micro-Group: only reachable once the session has been Exited (the live
 * capture phase is over) — the counsellor fills each present student's 3
 * career choices and moves them to their next pipeline stage here, which
 * is what unlocks "Complete Session". Individual: unchanged, single
 * "Move to Next Stage" per attendee, no career-choice requirement. */
function FinalStagePanel({ attendees, attendance, sessionId, sessionType, stageMoved, onStageMoved, disabled }) {
  const requireCareerChoices = sessionType === "micro_group";
  const [choices, setChoices] = useState(() => {
    const map = {};
    for (const a of attendees) map[a.id] = { c1: a.careerChoice1 || "", c2: a.careerChoice2 || "", c3: a.careerChoice3 || "" };
    return map;
  });
  const [savingLeadId, setSavingLeadId] = useState(null);
  const [movingLeadId, setMovingLeadId] = useState(null);

  function setChoice(leadId, key, value) {
    setChoices((m) => ({ ...m, [leadId]: { ...m[leadId], [key]: value } }));
  }

  function choicesFilled(leadId) {
    const c = choices[leadId];
    return !!(c?.c1?.trim() && c?.c2?.trim() && c?.c3?.trim());
  }

  async function putCareerChoices(leadId) {
    const c = choices[leadId];
    const res = await apiFetch(`/api/counselling/leads/${leadId}/career-choices`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ careerChoice1: c.c1, careerChoice2: c.c2, careerChoice3: c.c3 }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to save career choices.");
  }

  async function saveChoices(leadId) {
    setSavingLeadId(leadId);
    try {
      await putCareerChoices(leadId);
      toast.success("Career choices saved.");
    } catch (err) { toast.error(err.message); } finally { setSavingLeadId(null); }
  }

  async function moveToNextStage(leadId) {
    setMovingLeadId(leadId);
    try {
      if (requireCareerChoices) await putCareerChoices(leadId);
      // Always goes through advanceGroupMemberStage (never the generic,
      // manual /stage-move route) — Individual sessions have nowhere
      // further to move to (1 to 1 Counselling is already the last
      // stage), but still need to record stage_moved_at the same way a
      // Micro-Group round does. The generic route is reserved for
      // Global Vista's own manual override, not a real session's flow.
      const res = await apiFetch(`/api/counselling/leads/${leadId}/advance-stage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to move to the next stage.");
      toast.success("Moved to the next stage.");
      onStageMoved?.(leadId);
    } catch (err) { toast.error(err.message); } finally { setMovingLeadId(null); }
  }

  return (
    <div className="bg-card border border-border rounded-xl divide-y divide-border">
      {attendees.map((a) => {
        const present = attendance ? attendance[a.id] !== false : true;
        const moved = !!stageMoved?.[a.id];
        return (
          <div key={a.id} className="px-4 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-foreground">{a.name}{!present && <span className="text-muted-foreground text-xs"> · Absent</span>}</span>
              {moved ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Moved to Next Stage
                </span>
              ) : (
                <button type="button" onClick={() => moveToNextStage(a.id)} disabled={disabled || !present || movingLeadId === a.id || (requireCareerChoices && !choicesFilled(a.id))}
                  title={requireCareerChoices && !choicesFilled(a.id) ? "Fill in all three career choices first" : undefined}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-xs font-medium cursor-pointer disabled:opacity-40">
                  {movingLeadId === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightCircle className="h-3.5 w-3.5" />} Move to Next Stage
                </button>
              )}
            </div>
            {requireCareerChoices && !moved && (
              <div className="flex items-center gap-2">
                <input value={choices[a.id]?.c1 || ""} onChange={(e) => setChoice(a.id, "c1", e.target.value)} placeholder="Career choice 1" disabled={disabled}
                  className="flex-1 px-2 py-1 rounded-lg bg-muted border border-border text-foreground text-xs disabled:opacity-60" />
                <input value={choices[a.id]?.c2 || ""} onChange={(e) => setChoice(a.id, "c2", e.target.value)} placeholder="Career choice 2" disabled={disabled}
                  className="flex-1 px-2 py-1 rounded-lg bg-muted border border-border text-foreground text-xs disabled:opacity-60" />
                <input value={choices[a.id]?.c3 || ""} onChange={(e) => setChoice(a.id, "c3", e.target.value)} placeholder="Career choice 3" disabled={disabled}
                  className="flex-1 px-2 py-1 rounded-lg bg-muted border border-border text-foreground text-xs disabled:opacity-60" />
                <button type="button" onClick={() => saveChoices(a.id)} disabled={disabled || savingLeadId === a.id}
                  className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-xs font-medium cursor-pointer disabled:opacity-60 shrink-0">
                  {savingLeadId === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** One line per fact — attendance, resources opened, media captured —
 * the "sari info list view me ek line me aajaye" recap shown once the
 * live steps are done and before the counsellor locks in career choices
 * and moves the stage. */
function SessionSummaryPanel({ attendees, attendance, resourcesUsed, media }) {
  const lines = [
    ...attendees.map((a) => ({ key: `att-${a.id}`, text: `${a.name} — ${attendance[a.id] ? "Present" : "Absent"}` })),
    ...(resourcesUsed || []).map((r) => ({ key: `res-${r.id}`, text: `Opened "${r.file_name}" — ${new Date(r.opened_at).toLocaleTimeString()}` })),
    ...(media || []).map((m) => ({ key: `media-${m.id}`, text: `${m.mediaType === "video" ? "Video clip" : m.mediaType === "screen" ? "Screen capture" : "Photo"} captured${m.leadName ? ` · ${m.leadName}` : ""} — ${new Date(m.capturedAt).toLocaleTimeString()}` })),
  ];
  if (lines.length === 0) return null;
  return (
    <div>
      <p className="text-foreground font-medium text-sm mb-2 flex items-center gap-2"><FileCheck2 className="h-4 w-4" /> Session Summary</p>
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {lines.map((l) => <div key={l.key} className="px-4 py-2 text-xs text-muted-foreground">{l.text}</div>)}
      </div>
    </div>
  );
}

export default function SessionRunner({ initialSession, attendees, initialAttendance, initialMedia, initialResourcesUsed, intakeFields }) {
  const [session, setSession] = useState(initialSession);
  useBreadcrumbLabel(session.session_type === "micro_group" ? session.groupName : session.leadName);
  const isMicroGroup = session.session_type === "micro_group";
  // Stable across renders — SessionRunner re-renders every second (the
  // duration ticker), and a brand-new array/function identity on every
  // tick was tearing down and restarting SessionCapture's whole effect
  // (camera stream + screen share + every scheduled timer) every second.
  // Camera silently re-grants, but screen sharing has no persisted
  // permission, so its browser picker kept reopening every second.
  const attendeeLeadIds = useMemo(() => attendees.map((a) => a.id), [attendees]);
  const [media, setMedia] = useState(initialMedia);
  const [resourcesUsed, setResourcesUsed] = useState(initialResourcesUsed || []);
  const [attendance, setAttendance] = useState(() => {
    const map = {};
    for (const a of attendees) map[a.id] = true;
    for (const row of initialAttendance || []) map[row.leadId] = !!row.attended;
    return map;
  });
  const [stageMoved, setStageMoved] = useState(() => {
    const map = {};
    for (const row of initialAttendance || []) map[row.leadId] = !!row.stageMovedAt;
    return map;
  });
  const [savingStep, setSavingStep] = useState(null);
  const [completing, setCompleting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [pausedMs, setPausedMs] = useState(0);
  const [pauseStartedAt, setPauseStartedAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  // For Micro-Group, "active"/live capture ends at Exit (capture_ended_at),
  // not at full completion — the counsellor still comes back afterwards to
  // fill career choices and move stages before Complete unlocks. Individual
  // sessions don't have this in-between phase, so this is identical to the
  // old `status === "in_progress"` check for them.
  const active = session.status === "in_progress" && (!isMicroGroup || !session.capture_ended_at);
  const reviewPhase = isMicroGroup && session.status === "in_progress" && !!session.capture_ended_at;
  const sessionDone = session.status === "completed";
  const presentAttendeeIds = attendees.filter((a) => attendance[a.id]).map((a) => a.id);
  const allMoved = presentAttendeeIds.every((id) => stageMoved[id]);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  // Pausing only stopped the camera before — the displayed/live duration
  // kept ticking the whole time since it was computed straight off
  // started_at. Track accumulated paused time and subtract it (plus
  // whatever's elapsed in the CURRENT pause, if one is active) so the
  // counter actually freezes while paused.
  function togglePause() {
    setPaused((p) => {
      const next = !p;
      if (next) {
        setPauseStartedAt(Date.now());
      } else if (pauseStartedAt) {
        setPausedMs((m) => m + (Date.now() - pauseStartedAt));
        setPauseStartedAt(null);
      }
      return next;
    });
  }

  const liveDurationSeconds = useMemo(() => {
    if (!active || !session.started_at) return null;
    const elapsedMs = now - new Date(session.started_at).getTime();
    const totalPausedMs = pausedMs + (paused && pauseStartedAt ? now - pauseStartedAt : 0);
    return Math.floor((elapsedMs - totalPausedMs) / 1000);
  }, [active, session.started_at, now, paused, pausedMs, pauseStartedAt]);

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

  const saveStep3 = useCallback((p, silent) => saveStep(3, p, silent), [saveStep]);

  const refreshMedia = useCallback(async () => {
    const res = await apiFetch(`/api/counselling/sessions/${session.id}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok) setMedia(data.media || []);
  }, [session.id]);

  async function deleteMedia(mediaId) {
    try {
      const res = await apiFetch(`/api/counselling/sessions/${session.id}/media/${mediaId}`, { method: "DELETE" });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error || "Failed to delete."); }
      toast.success("Deleted.");
      refreshMedia();
    } catch (err) { toast.error(err.message); }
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

  async function exitCapture() {
    setExiting(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${session.id}/exit`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to exit session.");
      setSession((s) => ({ ...s, capture_ended_at: new Date().toISOString() }));
      toast.success("Session exited — come back anytime to finish career choices and complete it.");
    } catch (err) { toast.error(err.message); } finally { setExiting(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-muted-foreground text-sm">
          <Clock className="h-4 w-4" />
          {active ? `Running — ${formatDuration(liveDurationSeconds)}` : `Duration — ${formatDuration(session.durationSeconds)}`}
        </span>
        {session.location_lat != null && session.location_lng != null && (
          <a href={`https://www.google.com/maps?q=${session.location_lat},${session.location_lng}`} target="_blank" rel="noreferrer"
            className="text-xs text-indigo-400 hover:text-indigo-300">📍 Session location</a>
        )}
      </div>

      <SessionCapture sessionId={session.id} attendeeLeadIds={attendeeLeadIds} active={active && !paused} paused={paused} onCaptured={refreshMedia} />
      {active && (
        <div className="flex justify-end -mt-3">
          <button type="button" onClick={togglePause}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
            {paused ? <><Play className="h-3.5 w-3.5" /> Resume Capture</> : <><Pause className="h-3.5 w-3.5" /> Pause Capture</>}
          </button>
        </div>
      )}

      <div>
        <p className="text-foreground font-medium text-sm mb-2">Attendance</p>
        <AttendancePanel sessionId={session.id} attendees={attendees} initialAttendance={initialAttendance} onAttendanceChange={setAttendance} disabled={sessionDone} />
      </div>

      <ResourceSelectionPanel sessionId={session.id} workshopType={session.session_type} resourcesUsed={resourcesUsed} onUsed={setResourcesUsed}
        recordUrl={`/api/counselling/sessions/${session.id}/resources`} disabled={!active} />

      <StepPanel stepNumber={3} title="Notes" notes={session.step3_notes} onSave={saveStep3} saving={savingStep === 3} disabled={!active} hasResource={false} />

      {media.length > 0 && (
        <div>
          <p className="text-foreground font-medium text-sm mb-2">Captured Media</p>
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {media.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2 text-foreground">
                  {m.mediaType === "video" ? <VideoIcon className="h-4 w-4 text-indigo-400" /> : <ImageIcon className="h-4 w-4 text-indigo-400" />}
                  {m.leadName} · {new Date(m.capturedAt).toLocaleTimeString()}
                </span>
                <span className="flex items-center gap-3 shrink-0">
                  <a href={`/api/public/media/${m.shareToken}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs">
                    <LinkIcon className="h-3 w-3" /> Open link
                  </a>
                  <button type="button" onClick={() => deleteMedia(m.id)} className="text-muted-foreground hover:text-red-400 cursor-pointer" aria-label="Delete">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <SessionSummaryPanel attendees={attendees} attendance={attendance} resourcesUsed={resourcesUsed} media={media} />

      {session.session_type === "individual" && (
        <CareerResearchPanel sessionId={session.id} leadName={session.leadName} intakeFields={intakeFields} initialComparisonJson={session.ai_comparison_json} initialShareToken={session.ai_share_token} />
      )}

      {(!isMicroGroup || reviewPhase || sessionDone) && (
        <div>
          <p className="text-foreground font-medium text-sm mb-2">Career Choices & Next Stage</p>
          <FinalStagePanel attendees={attendees} attendance={attendance} sessionId={session.id} sessionType={session.session_type}
            stageMoved={stageMoved} onStageMoved={(leadId) => setStageMoved((m) => ({ ...m, [leadId]: true }))} disabled={sessionDone} />
        </div>
      )}

      {active && !isMicroGroup && (
        <div className="flex justify-end">
          <button type="button" onClick={complete} disabled={completing} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete Session
          </button>
        </div>
      )}

      {active && isMicroGroup && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-muted-foreground text-xs">This session is not yet completed.</span>
          <button type="button" onClick={exitCapture} disabled={exiting} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-sm font-medium disabled:opacity-60 cursor-pointer">
            {exiting ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Exit Session
          </button>
        </div>
      )}

      {reviewPhase && (
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={() => window.history.back()} className="px-4 py-2 rounded-lg bg-muted hover:bg-muted/70 text-foreground text-sm font-medium cursor-pointer">
            Exit Session
          </button>
          <button type="button" onClick={complete} disabled={completing || !allMoved} title={!allMoved ? "Every present student must be moved to the next stage first" : undefined}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-40 cursor-pointer">
            {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete Session
          </button>
        </div>
      )}
    </div>
  );
}
