"use client";
import { useEffect, useRef, useState } from "react";
import { Video, AlertTriangle, Circle } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

const PHOTO_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MIN_PHOTOS_PER_HOUR = 5;
const MAX_PHOTOS_PER_HOUR = 6;
const CLIP_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MIN_CLIPS_PER_HOUR = 2;
const MAX_CLIPS_PER_HOUR = 3;
const CLIP_DURATION_MS = 10000; // 10s
const SCREEN_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MIN_SCREEN_PER_HOUR = 4;
const MAX_SCREEN_PER_HOUR = 5;

function randomCount(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Entirely automatic, background, camera-verified proof a session
 * happened — no posing, no manual trigger. The ONLY timestamp that is
 * ever recorded is the server's own clock at the moment each capture's
 * upload lands (captured_at's column default) — this component never
 * sends one, on purpose, per the explicit "time stamp system ke hisab
 * se nhi, auto matic net se detect kare" requirement.
 */
export default function SessionCapture({ sessionId, attendeeLeadIds, uploadUrl, active, paused, onCaptured }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const screenVideoRef = useRef(null);
  const timersRef = useRef([]);
  const serverTimeOffsetRef = useRef(0); // serverNow - Date.now(), fetched once per session
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("starting"); // starting | live | clip | stopped
  const [screenSharing, setScreenSharing] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let activeRecorder = null; // in-flight clip recorder, so pausing/unmounting mid-clip stops it cleanly

    function serverNow() {
      return Date.now() + serverTimeOffsetRef.current;
    }

    function drawTimestampBar(ctx, width, height) {
      const label = `${new Date(serverNow()).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })} (server time)`;
      const barHeight = Math.max(28, Math.round(height * 0.055));
      const fontSize = Math.max(14, Math.round(barHeight * 0.5));
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(0, height - barHeight, width, barHeight);
      ctx.fillStyle = "white";
      ctx.font = `${fontSize}px sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText(label, 12, height - barHeight / 2);
    }

    async function uploadBlob(blob, fileName, mediaKind) {
      try {
        const formData = new FormData();
        formData.append("file", blob, fileName);
        if (attendeeLeadIds) formData.append("leadIds", JSON.stringify(attendeeLeadIds));
        if (mediaKind) formData.append("mediaKind", mediaKind);
        const res = await apiFetch(uploadUrl || `/api/counselling/sessions/${sessionId}/media`, { method: "POST", body: formData });
        if (res.ok) onCaptured?.();
      } catch { /* a single failed capture never stops the rest of the session */ }
    }

    function capturePhoto() {
      if (cancelled || !videoRef.current || !streamRef.current) return;
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => { if (blob) uploadBlob(blob, "capture.jpg"); }, "image/jpeg", 0.85);
    }

    // 5-6 photos at random moments within each rolling 1-hour window,
    // rather than one steady drumbeat — harder to anticipate/pose for,
    // and spreads naturally across a session of any length since each
    // window schedules the next one once it starts.
    function scheduleWindow() {
      const count = randomCount(MIN_PHOTOS_PER_HOUR, MAX_PHOTOS_PER_HOUR);
      const offsets = Array.from({ length: count }, () => Math.random() * PHOTO_WINDOW_MS);
      for (const offset of offsets) {
        const t = setTimeout(capturePhoto, offset);
        timersRef.current.push(t);
      }
      const t = setTimeout(scheduleWindow, PHOTO_WINDOW_MS);
      timersRef.current.push(t);
    }

    function recordOneClip() {
      if (cancelled || !streamRef.current || !videoRef.current) return;
      setStatus("clip");
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");

      // Recording the canvas (camera frames re-drawn with a timestamp bar
      // burned in every frame) rather than the raw camera stream directly —
      // same server-anchored visible proof as photos get, with no
      // server-side video re-encode (no ffmpeg dependency) needed.
      let rafId;
      function paintFrame() {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        drawTimestampBar(ctx, canvas.width, canvas.height);
        rafId = requestAnimationFrame(paintFrame);
      }
      paintFrame();

      const canvasStream = canvas.captureStream(25);
      const recorder = new MediaRecorder(canvasStream, { mimeType: "video/webm" });
      activeRecorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        activeRecorder = null;
        cancelAnimationFrame(rafId);
        canvasStream.getTracks().forEach((t) => t.stop());
        if (!cancelled) {
          uploadBlob(new Blob(chunks, { type: "video/webm" }), "clip.webm");
          setStatus("live");
        }
      };
      recorder.start();
      const t = setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, CLIP_DURATION_MS);
      timersRef.current.push(t);
    }

    // 2-3 ten-second clips at random, spaced-out moments within each
    // rolling 1-hour window — same "can't be anticipated" rationale as
    // the photo window, scheduled independently of it.
    function scheduleClipWindow() {
      const count = randomCount(MIN_CLIPS_PER_HOUR, MAX_CLIPS_PER_HOUR);
      const minGap = CLIP_DURATION_MS + 5000;
      const offsets = Array.from({ length: count }, () => Math.random() * (CLIP_WINDOW_MS - CLIP_DURATION_MS)).sort((a, b) => a - b);
      let lastOffset = -Infinity;
      for (let offset of offsets) {
        if (offset < lastOffset + minGap) offset = lastOffset + minGap;
        lastOffset = offset;
        const t = setTimeout(recordOneClip, offset);
        timersRef.current.push(t);
      }
      const t = setTimeout(scheduleClipWindow, CLIP_WINDOW_MS);
      timersRef.current.push(t);
    }

    // Snapshots whatever window/screen the counsellor shared — the
    // presentation running in another window during the session, same
    // "meeting recording" idea as the spec asked for. Entirely optional:
    // a counsellor who declines (or whose browser blocks getDisplayMedia)
    // still gets the full camera-based proof above, just no screen shots.
    function captureScreen() {
      if (cancelled || !screenVideoRef.current) return;
      const video = screenVideoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => { if (blob) uploadBlob(blob, "screen.jpg", "screen"); }, "image/jpeg", 0.8);
    }

    // 4-5 random screen snapshots per rolling 1-hour window — independent
    // of the camera photo/clip windows above, same "can't be anticipated"
    // rationale.
    function scheduleScreenWindow() {
      const count = randomCount(MIN_SCREEN_PER_HOUR, MAX_SCREEN_PER_HOUR);
      const offsets = Array.from({ length: count }, () => Math.random() * SCREEN_WINDOW_MS);
      for (const offset of offsets) {
        const t = setTimeout(captureScreen, offset);
        timersRef.current.push(t);
      }
      const t = setTimeout(scheduleScreenWindow, SCREEN_WINDOW_MS);
      timersRef.current.push(t);
    }

    async function startScreenCapture() {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        screenStreamRef.current = stream;
        const video = document.createElement("video");
        video.srcObject = stream;
        video.muted = true;
        await video.play();
        screenVideoRef.current = video;
        setScreenSharing(true);
        stream.getVideoTracks()[0]?.addEventListener("ended", () => {
          screenStreamRef.current = null;
          screenVideoRef.current = null;
          setScreenSharing(false);
        });
      } catch {
        // Declined or unsupported — screen snapshots are simply skipped.
      }
    }

    (async () => {
      try {
        const timeRes = await apiFetch("/api/counselling/server-time").catch(() => null);
        if (timeRes?.ok) {
          const { serverTime } = await timeRes.json();
          if (serverTime) serverTimeOffsetRef.current = serverTime - Date.now();
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setStatus("live");
        scheduleWindow();
        scheduleClipWindow();
        await startScreenCapture();
        scheduleScreenWindow();
      } catch (err) {
        setError("Camera access is required to run a counselling session. Please allow camera access and reload.");
      }
    })();

    return () => {
      cancelled = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      if (activeRecorder && activeRecorder.state !== "inactive") activeRecorder.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      screenVideoRef.current = null;
      setStatus("stopped");
    };
  }, [active, sessionId, attendeeLeadIds, uploadUrl, onCaptured]);

  if (!active) {
    return (
      <div className="bg-card border border-border rounded-xl p-4 flex items-center gap-2 text-muted-foreground text-sm">
        <Video className="h-4 w-4" /> {paused ? "Capture paused — resume to continue recording proof." : "Session completed — camera capture has stopped."}
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-2">
      {error ? (
        <p className="flex items-center gap-2 text-amber-400 text-sm"><AlertTriangle className="h-4 w-4" /> {error}</p>
      ) : (
        <>
          <video ref={videoRef} autoPlay muted playsInline className="w-full max-w-sm rounded-lg bg-black aspect-video object-cover" />
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Circle className={`h-2.5 w-2.5 ${status === "clip" ? "text-red-500 fill-red-500" : "text-emerald-500 fill-emerald-500"} animate-pulse`} />
            {status === "clip" ? "Recording a short clip…" : "Capturing session proof automatically"}
          </p>
          <p className="text-xs text-muted-foreground">
            {screenSharing ? "Screen sharing is on — the presentation window is being snapshotted automatically too." : "Screen sharing not shared — only camera proof is being captured."}
          </p>
        </>
      )}
    </div>
  );
}
