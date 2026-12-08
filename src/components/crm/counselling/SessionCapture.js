"use client";
import { useEffect, useRef, useState } from "react";
import { Video, AlertTriangle, Circle } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

const PHOTO_INTERVAL_MIN_MS = 20000;
const PHOTO_INTERVAL_MAX_MS = 30000;
const CLIP_DURATION_MS = 30000;
const CLIP_COUNT = 3;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Entirely automatic, background, camera-verified proof a session
 * happened — no posing, no manual trigger. The ONLY timestamp that is
 * ever recorded is the server's own clock at the moment each capture's
 * upload lands (captured_at's column default) — this component never
 * sends one, on purpose, per the explicit "time stamp system ke hisab
 * se nhi, auto matic net se detect kare" requirement.
 */
export default function SessionCapture({ sessionId, attendeeLeadIds, active, onCaptured }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timersRef = useRef([]);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("starting"); // starting | live | clip | stopped

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    async function uploadBlob(blob, fileName) {
      try {
        const formData = new FormData();
        formData.append("file", blob, fileName);
        formData.append("leadIds", JSON.stringify(attendeeLeadIds));
        const res = await apiFetch(`/api/counselling/sessions/${sessionId}/media`, { method: "POST", body: formData });
        if (res.ok) onCaptured?.();
      } catch { /* a single failed capture never stops the rest of the session */ }
    }

    function schedulePhoto() {
      const delay = randomBetween(PHOTO_INTERVAL_MIN_MS, PHOTO_INTERVAL_MAX_MS);
      const t = setTimeout(() => {
        if (cancelled || !videoRef.current || !streamRef.current) return;
        const video = videoRef.current;
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => { if (blob) uploadBlob(blob, "capture.jpg"); }, "image/jpeg", 0.85);
        schedulePhoto();
      }, delay);
      timersRef.current.push(t);
    }

    function recordClip(clipsLeft) {
      if (clipsLeft <= 0 || cancelled || !streamRef.current) return;
      setStatus("clip");
      const recorder = new MediaRecorder(streamRef.current, { mimeType: "video/webm" });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        if (!cancelled) {
          uploadBlob(new Blob(chunks, { type: "video/webm" }), "clip.webm");
          setStatus("live");
        }
        const gap = randomBetween(20000, 45000);
        const t = setTimeout(() => recordClip(clipsLeft - 1), gap);
        timersRef.current.push(t);
      };
      recorder.start();
      const t = setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, CLIP_DURATION_MS);
      timersRef.current.push(t);
    }

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setStatus("live");
        schedulePhoto();
        const firstClip = setTimeout(() => recordClip(CLIP_COUNT), randomBetween(15000, 30000));
        timersRef.current.push(firstClip);
      } catch (err) {
        setError("Camera access is required to run a counselling session. Please allow camera access and reload.");
      }
    })();

    return () => {
      cancelled = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setStatus("stopped");
    };
  }, [active, sessionId, attendeeLeadIds, onCaptured]);

  if (!active) {
    return (
      <div className="bg-card border border-border rounded-xl p-4 flex items-center gap-2 text-muted-foreground text-sm">
        <Video className="h-4 w-4" /> Session completed — camera capture has stopped.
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
        </>
      )}
    </div>
  );
}
