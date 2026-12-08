"use client";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Folder, FolderPlus, ChevronLeft, FileText, FileAudio, FileVideo, FileImage, File, UploadCloud, Trash2, Eye, Loader2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { formatBytes } from "@/lib/helpers/formatBytes";

const WORKSHOP_TYPES = [
  { value: "", label: "General" },
  { value: "introductory", label: "Introductory Workshop" },
  { value: "micro_group", label: "Micro-Group Workshop" },
  { value: "individual", label: "Individual Counselling" },
];

const FILE_ICON = { pdf: FileText, ppt: FileText, audio: FileAudio, video: FileVideo, image: FileImage, other: File };

function NewFolderModal({ parentFolderId, initialWorkshopType = "", onClose, onCreated }) {
  const [name, setName] = useState("");
  const [workshopType, setWorkshopType] = useState(initialWorkshopType);
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch("/api/resources/folders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), parentFolderId, workshopType: workshopType || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create folder.");
      toast.success(`Folder "${name}" created.`);
      onCreated();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-sm bg-background border border-border rounded-xl shadow-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-foreground font-medium">New Folder</p>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Folder name" className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
        {!parentFolderId && (
          <select value={workshopType} onChange={(e) => setWorkshopType(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm cursor-pointer">
            {WORKSHOP_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
          <button type="submit" disabled={saving || !name.trim()} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ResourcesBrowser({ initialFolders, canManage }) {
  const [folders, setFolders] = useState(initialFolders);
  const [openFolder, setOpenFolder] = useState(null); // {id, name}
  const [files, setFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [stepTag, setStepTag] = useState("");

  const topLevel = folders.filter((f) => !f.parent_folder_id);
  const subFolders = openFolder ? folders.filter((f) => f.parent_folder_id === openFolder.id) : [];

  const refreshFolders = useCallback(async () => {
    const res = await apiFetch("/api/resources/folders");
    const data = await res.json().catch(() => ({}));
    if (res.ok) setFolders(data.folders || []);
  }, []);

  const loadFiles = useCallback(async (folderId) => {
    setLoadingFiles(true);
    try {
      const res = await apiFetch(`/api/resources/files?folderId=${folderId}`);
      const data = await res.json().catch(() => ({}));
      setFiles(res.ok ? data.files || [] : []);
    } finally { setLoadingFiles(false); }
  }, []);

  useEffect(() => { if (openFolder) loadFiles(openFolder.id); }, [openFolder, loadFiles]);

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !openFolder) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folderId", openFolder.id);
      if (stepTag.trim()) formData.append("stepTag", stepTag.trim());
      const res = await apiFetch("/api/resources/files", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed.");
      toast.success(`"${file.name}" uploaded.`);
      setStepTag("");
      loadFiles(openFolder.id);
    } catch (err) { toast.error(err.message); } finally { setUploading(false); e.target.value = ""; }
  }

  // Resources material is view-only — opens in a new tab via a signed
  // "inline" URL, never triggers a save-to-disk download.
  async function handleView(fileId) {
    try {
      const res = await apiFetch(`/api/resources/files/${fileId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to open file.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) { toast.error(err.message); }
  }

  async function handleDeleteFile(fileId) {
    try {
      const res = await apiFetch(`/api/resources/files/${fileId}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Delete failed."); }
      toast.success("File deleted.");
      loadFiles(openFolder.id);
    } catch (err) { toast.error(err.message); }
  }

  async function handleDeleteFolder(folderId) {
    try {
      const res = await apiFetch(`/api/resources/folders/${folderId}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Delete failed."); }
      toast.success("Folder deleted.");
      if (openFolder?.id === folderId) setOpenFolder(null);
      refreshFolders();
    } catch (err) { toast.error(err.message); }
  }

  function FolderRow({ f }) {
    const Icon = Folder;
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg hover:bg-muted/40 transition cursor-pointer group" onClick={() => setOpenFolder({ id: f.id, name: f.name })}>
        <span className="flex items-center gap-2 text-sm text-foreground truncate"><Icon className="h-4 w-4 text-indigo-400 shrink-0" /> {f.name}</span>
        {canManage && (
          <button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteFolder(f.id); }} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-400 cursor-pointer transition">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (!openFolder) {
    return (
      <div className="space-y-6">
        {WORKSHOP_TYPES.map((t) => {
          const group = topLevel.filter((f) => (f.workshop_type || "") === t.value);
          if (group.length === 0 && !canManage) return null;
          return (
            <div key={t.value}>
              <div className="flex items-center justify-between mb-2">
                <p className="text-foreground font-medium text-sm">{t.label}</p>
                {canManage && (
                  <button type="button" onClick={() => setShowNewFolder(t.value)} className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer">
                    <FolderPlus className="h-3.5 w-3.5" /> New Folder
                  </button>
                )}
              </div>
              <div className="bg-card border border-border rounded-xl p-1.5">
                {group.length === 0 ? <p className="text-muted-foreground text-xs px-3 py-3">No folders yet.</p> : group.map((f) => <FolderRow key={f.id} f={f} />)}
              </div>
            </div>
          );
        })}
        {showNewFolder !== false && (
          <NewFolderModal
            parentFolderId={null}
            initialWorkshopType={showNewFolder}
            onClose={() => setShowNewFolder(false)}
            onCreated={() => { setShowNewFolder(false); refreshFolders(); }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => setOpenFolder(null)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground cursor-pointer">
        <ChevronLeft className="h-4 w-4" /> All Folders
      </button>
      <div className="flex items-center justify-between">
        <h2 className="text-foreground font-medium">{openFolder.name}</h2>
        {canManage && (
          <button type="button" onClick={() => setShowNewFolder(true)} className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer">
            <FolderPlus className="h-3.5 w-3.5" /> New Subfolder
          </button>
        )}
      </div>

      {subFolders.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-1.5">
          {subFolders.map((f) => <FolderRow key={f.id} f={f} />)}
        </div>
      )}

      {canManage && (
        <div className="bg-card border border-dashed border-border rounded-xl p-4 flex items-center gap-3">
          <input value={stepTag} onChange={(e) => setStepTag(e.target.value)} placeholder="Step tag (optional, e.g. Micro Group Step 1)" className="flex-1 px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm" />
          <label className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />} Upload
            <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
          </label>
        </div>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {loadingFiles ? (
          <div className="flex justify-center py-8"><Loader2 className="h-4 w-4 text-muted-foreground animate-spin" /></div>
        ) : files.length === 0 ? (
          <p className="text-muted-foreground text-xs text-center py-8">No files in this folder yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {files.map((f) => {
              const Icon = FILE_ICON[f.file_type] || File;
              return (
                <div key={f.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-foreground text-sm truncate">{f.file_name}</p>
                      <p className="text-muted-foreground text-[11px]">{formatBytes(f.file_size)}{f.step_tag ? ` · ${f.step_tag}` : ""}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button type="button" onClick={() => handleView(f.id)} className="text-muted-foreground hover:text-indigo-400 cursor-pointer" aria-label="View"><Eye className="h-4 w-4" /></button>
                    {canManage && <button type="button" onClick={() => handleDeleteFile(f.id)} className="text-muted-foreground hover:text-red-400 cursor-pointer" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showNewFolder && (
        <NewFolderModal
          parentFolderId={openFolder.id}
          onClose={() => setShowNewFolder(false)}
          onCreated={() => { setShowNewFolder(false); refreshFolders(); }}
        />
      )}
    </div>
  );
}
