"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, ArrowRight, Building2, Contact2, Users, Pencil, Trash2, X } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import { Kpi } from "@/components/workspace/dashboard/KpiGrid";
import ModalFocusTrap from "@/components/shared/ModalFocusTrap";

const EDIT_FIELDS = [
  { key: "name", label: "School Name", required: true },
  { key: "shortName", dbKey: "short_name", label: "Short Name" },
  { key: "contactEmail", dbKey: "contact_email", label: "Contact Email", type: "email" },
  { key: "contactPhone", dbKey: "contact_phone", label: "Contact Phone" },
  { key: "address", dbKey: "address", label: "Address" },
  { key: "website", dbKey: "website", label: "Website" },
];

function EditSchoolModal({ school, onClose, onSaved }) {
  const [form, setForm] = useState(() =>
    Object.fromEntries(EDIT_FIELDS.map((f) => [f.key, school[f.dbKey || f.key] || ""]))
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) { toast.error("School name is required."); return; }
    setSaving(true);
    try {
      const res = await apiFetch(`/api/core/companies/children/${school.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update school.");
      toast.success(`"${form.name}" updated.`);
      onSaved();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <ModalFocusTrap>
        <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-label={`Edit ${school.name}`} className="relative w-full max-w-md bg-background border border-border rounded-xl shadow-2xl">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <p className="text-foreground font-medium">Edit School</p>
            <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
          </div>
          <div className="px-5 py-4 space-y-3 max-h-[60vh] overflow-y-auto">
            {EDIT_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="text-muted-foreground text-xs mb-1 block">{f.label}{f.required && " *"}</label>
                <input
                  type={f.type || "text"} required={f.required} value={form[f.key]}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-60 cursor-pointer">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save Changes
            </button>
          </div>
        </form>
      </ModalFocusTrap>
    </div>
  );
}

function DeleteSchoolModal({ school, onClose, onDeleted }) {
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const matches = confirmName.trim().toLowerCase() === school.name.trim().toLowerCase();

  async function handleDelete() {
    if (!matches) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/core/companies/children/${school.id}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete school.");
      toast.success(`"${school.name}" deleted.`);
      onDeleted();
    } catch (err) { toast.error(err.message); } finally { setDeleting(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <ModalFocusTrap>
        <div role="dialog" aria-modal="true" aria-label={`Delete ${school.name}`} className="relative w-full max-w-md bg-background border border-border rounded-xl shadow-2xl">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <p className="text-foreground font-medium flex items-center gap-2"><Trash2 className="h-4 w-4 text-red-500" /> Delete School</p>
            <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
          </div>
          <div className="px-5 py-4 space-y-3">
            <p className="text-muted-foreground text-sm">
              This removes <span className="text-foreground font-medium">{school.name}</span> from your Schools list, switcher, and combined reporting.
              Its own leads, users, and notes are kept exactly as they are — nothing is destroyed, and this can be reversed if it was a mistake.
            </p>
            <p className="text-muted-foreground text-xs">Type <span className="text-foreground font-mono">{school.name}</span> to confirm.</p>
            <input
              value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={school.name}
              className="w-full px-3 py-2 rounded-lg bg-muted border border-border text-foreground text-sm"
            />
          </div>
          <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground cursor-pointer">Cancel</button>
            <button
              type="button" onClick={handleDelete} disabled={!matches || deleting}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium bg-red-600 hover:bg-red-500 disabled:opacity-50 cursor-pointer"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete School
            </button>
          </div>
        </div>
      </ModalFocusTrap>
    </div>
  );
}

/**
 * The "mixed together" combined view (aggregate KPI tiles across every
 * school) plus the per-school breakdown table, each row able to jump
 * straight into that one school's own dashboard — the "switch between
 * and view individually" half of the same request, right next to the
 * combined numbers instead of needing the separate avatar menu for it.
 */
export default function SchoolsOverview({ schools, totals }) {
  const [switchingId, setSwitchingId] = useState(null);
  const [editingSchool, setEditingSchool] = useState(null);
  const [deletingSchool, setDeletingSchool] = useState(null);
  const router = useRouter();

  async function switchTo(companyId, companyName) {
    setSwitchingId(companyId);
    try {
      const res = await apiFetch("/api/core/session/switch-company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to switch.");
      toast.success(`Switched to ${companyName}.`);
      router.push("/workspace/dashboard");
      router.refresh();
    } catch (err) { toast.error(err.message); } finally { setSwitchingId(null); }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Kpi label="Schools" value={schools.length} icon="building" accent="indigo" />
        <Kpi label="Leads (all schools combined)" value={totals.leadCount.toLocaleString()} icon="contact" accent="blue" />
        <Kpi label="Employees (all schools combined)" value={totals.userCount.toLocaleString()} icon="users" accent="green" />
      </div>

      {schools.length > 0 && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left bg-muted/30">
                <th className="py-2.5 px-4 font-medium text-muted-foreground text-xs uppercase tracking-wide">School</th>
                <th className="py-2.5 px-4 font-medium text-muted-foreground text-xs uppercase tracking-wide">Status</th>
                <th className="py-2.5 px-4 font-medium text-muted-foreground text-xs uppercase tracking-wide">Leads</th>
                <th className="py-2.5 px-4 font-medium text-muted-foreground text-xs uppercase tracking-wide">Employees</th>
                <th className="py-2.5 px-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {schools.map((s) => (
                <tr key={s.id} className="hover:bg-muted/20 transition-colors">
                  <td className="py-2.5 px-4 text-foreground font-medium">{s.name}</td>
                  <td className="py-2.5 px-4 text-muted-foreground">{s.status}</td>
                  <td className="py-2.5 px-4 text-foreground tabular-nums">{s.leadCount.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-foreground tabular-nums">{s.userCount.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <button
                        type="button" onClick={() => setEditingSchool(s)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button" onClick={() => setDeletingSchool(s)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-red-400 transition cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                      <button
                        type="button" onClick={() => switchTo(s.id, s.name)} disabled={switchingId !== null}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition cursor-pointer disabled:opacity-50"
                      >
                        {switchingId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />} View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingSchool && (
        <EditSchoolModal
          school={editingSchool} onClose={() => setEditingSchool(null)}
          onSaved={() => { setEditingSchool(null); router.refresh(); }}
        />
      )}
      {deletingSchool && (
        <DeleteSchoolModal
          school={deletingSchool} onClose={() => setDeletingSchool(null)}
          onDeleted={() => { setDeletingSchool(null); router.refresh(); }}
        />
      )}
    </div>
  );
}
