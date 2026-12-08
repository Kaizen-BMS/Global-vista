"use client";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Folder, FolderOpen, Image as ImageIcon, Video as VideoIcon, Loader2, ChevronLeft, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import EmptyState from "@/components/shared/EmptyState";

function FolderWindow({ leadId, folder, onClose }) {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch(`/api/leads/${leadId}/media-folders/${folder.sessionId}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to open folder.");
        setItems(data.items || []);
      } catch (err) { toast.error(err.message); setItems([]); } finally { setLoading(false); }
    })();
  }, [leadId, folder.sessionId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      {/* Styled like a normal OS folder window: title bar, back/close, icon grid */}
      <div className="relative w-full max-w-2xl bg-background border border-border rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border bg-muted/40">
          <span className="flex items-center gap-2 text-sm font-medium text-foreground min-w-0">
            <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" /> <span className="truncate">{folder.folderName}</span>
          </span>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-4 max-h-[70vh] overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 text-muted-foreground animate-spin" /></div>
          ) : items.length === 0 ? (
            <EmptyState icon={Folder} title="This folder is empty" />
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {items.map((item) => (
                <button key={item.id} type="button" onClick={() => item.mediaType === "photo" ? setPreview(item) : window.open(item.url, "_blank", "noopener,noreferrer")}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-lg hover:bg-muted/40 transition cursor-pointer text-center">
                  {item.mediaType === "photo" ? (
                    <img src={item.url} alt="" className="h-16 w-16 object-cover rounded-md border border-border" />
                  ) : (
                    <div className="h-16 w-16 flex items-center justify-center rounded-md border border-border bg-muted">
                      <VideoIcon className="h-6 w-6 text-indigo-400" />
                    </div>
                  )}
                  <span className="text-muted-foreground text-[10px]">{new Date(item.capturedAt).toLocaleTimeString()}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setPreview(null)}>
          <div className="absolute inset-0 bg-black/85" />
          <img src={preview.url} alt="" className="relative max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  );
}

export default function LeadMediaFolders({ leadId, folders: initialFolders }) {
  const [folders] = useState(initialFolders);
  const [openFolder, setOpenFolder] = useState(null);

  if (folders.length === 0) {
    return <EmptyState icon={Folder} title="No session photos or videos yet" description="Folders appear here once a counselling session captures media for this student." />;
  }

  return (
    <div className="space-y-1.5">
      {folders.map((f) => (
        <button key={f.sessionId} type="button" onClick={() => setOpenFolder(f)}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/40 transition cursor-pointer text-left">
          <span className="flex items-center gap-2.5 text-sm text-foreground min-w-0">
            <Folder className="h-4 w-4 text-amber-400 shrink-0" /> <span className="truncate">{f.folderName}</span>
          </span>
          <span className="text-muted-foreground text-xs shrink-0 flex items-center gap-2">
            {f.photoCount > 0 && <span className="flex items-center gap-1"><ImageIcon className="h-3 w-3" /> {f.photoCount}</span>}
            {f.videoCount > 0 && <span className="flex items-center gap-1"><VideoIcon className="h-3 w-3" /> {f.videoCount}</span>}
          </span>
        </button>
      ))}
      {openFolder && <FolderWindow leadId={leadId} folder={openFolder} onClose={() => setOpenFolder(null)} />}
    </div>
  );
}
