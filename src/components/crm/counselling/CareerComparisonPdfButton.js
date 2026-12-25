"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";

export default function CareerComparisonPdfButton({ sessionId }) {
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      const res = await apiFetch(`/api/counselling/sessions/${sessionId}/ai-comparison/pdf`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to open the PDF.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) { toast.error(err.message); } finally { setDownloading(false); }
  }

  return (
    <button type="button" onClick={download} disabled={downloading}
      className="flex items-center gap-1 text-indigo-400 hover:text-indigo-300 text-xs cursor-pointer disabled:opacity-60">
      {downloading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />} Download PDF
    </button>
  );
}
