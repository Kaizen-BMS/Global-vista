"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Building2, Users, Package, Plus, ChevronDown, ChevronRight } from "lucide-react";
import { apiFetch } from "@/components/shared/apiClient";
import CreateCompanyWizard from "@/components/platform/CreateCompanyWizard";
import ReportToolbar from "@/components/shared/ReportToolbar";
import { SkeletonCards } from "@/components/shared/Skeleton";

const STATUS_STYLES = { active: "bg-green-500/10 text-green-400 border-green-500/30", suspended: "bg-orange-500/10 text-orange-400 border-orange-500/30", deleted: "bg-red-500/10 text-red-400 border-red-500/30" };

function CompanyCard({ c, busyId, onToggleSuspend }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 transition hover:border-border hover:-translate-y-0.5">
      <div className="flex items-start justify-between mb-2"><div className="flex items-center gap-2"><Building2 className="h-4 w-4 text-indigo-400" /><p className="text-foreground font-medium">{c.name}</p></div><span className={`text-xs px-2 py-1 rounded-md border ${STATUS_STYLES[c.status]}`}>{c.status}</span></div>
      <div className="flex items-center gap-4 text-muted-foreground text-xs mb-4"><span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{c.user_count}</span><span className="flex items-center gap-1"><Package className="h-3.5 w-3.5" />{c.enabled_module_count}</span></div>
      <div className="flex items-center gap-3 text-sm"><Link href={`/platform/companies/${c.id}`} className="text-indigo-400 hover:text-indigo-300 transition cursor-pointer">Manage</Link><button onClick={() => onToggleSuspend(c)} disabled={busyId === c.id} className="text-muted-foreground hover:text-foreground ml-auto transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">{c.status === "active" ? "Suspend" : "Reactivate"}</button></div>
    </div>
  );
}

// A parent company (one or more other companies point at it via
// parent_company_id) gets its sub-companies nested underneath it,
// collapsible, instead of every company — parent and child alike —
// sitting in one flat, unordered grid where which schools belong to
// which group was impossible to tell at a glance.
function ParentCompanyGroup({ company, subCompanies, busyId, onToggleSuspend }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="sm:col-span-2 lg:col-span-3 bg-background/40 border border-border/60 rounded-2xl p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <CompanyCard c={company} busyId={busyId} onToggleSuspend={onToggleSuspend} />
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 mt-3 px-1 py-1.5 text-muted-foreground hover:text-foreground text-xs cursor-pointer transition">
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.15 }}>
          <ChevronRight className="h-3.5 w-3.5" />
        </motion.span>
        <span className="font-medium">{subCompanies.length} sub-compan{subCompanies.length === 1 ? "y" : "ies"} under {company.name}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="pl-4 sm:pl-6 border-l-2 border-indigo-500/30 ml-2 mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {subCompanies.map((child) => (
                <CompanyCard key={child.id} c={child} busyId={busyId} onToggleSuspend={onToggleSuspend} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function CompaniesPage() {
  const router = useRouter();
  const [data, setData] = useState(null); const [wizardOpen, setWizardOpen] = useState(false); const [busyId, setBusyId] = useState(null);

  useEffect(() => { fetch("/api/platform/companies").then((r) => r.json()).then(setData); }, []);

  async function toggleSuspend(company) {
    setBusyId(company.id);
    const newStatus = company.status === "active" ? "suspended" : "active";
    await apiFetch(`/api/platform/companies/${company.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: newStatus }) });
    toast.success(`Company ${newStatus}.`);
    const fresh = await fetch("/api/platform/companies").then((r) => r.json()); setData(fresh); setBusyId(null);
  }

  // Top-level = no parent — a sub-company never gets its own top-level
  // card, it only ever shows up nested inside its parent's group below.
  const topLevel = data ? data.companies.filter((c) => !c.parent_company_id) : [];
  const childrenOf = (id) => (data ? data.companies.filter((c) => c.parent_company_id === id) : []);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-foreground">Companies</h1>
        <div className="flex items-center gap-2">
          <ReportToolbar exportBase="/api/reports/companies/export" />
          <button onClick={() => setWizardOpen(true)} disabled={!data} className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><Plus className="h-4 w-4" />Create Company</button>
        </div>
      </div>
      {!data ? (
        <SkeletonCards count={6} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {topLevel.map((c) => {
            const children = childrenOf(c.id);
            return children.length > 0 ? (
              <ParentCompanyGroup key={c.id} company={c} subCompanies={children} busyId={busyId} onToggleSuspend={toggleSuspend} />
            ) : (
              <CompanyCard key={c.id} c={c} busyId={busyId} onToggleSuspend={toggleSuspend} />
            );
          })}
        </div>
      )}
      {wizardOpen && data && <CreateCompanyWizard modules={data.modules} plans={data.plans} companies={data.companies} onClose={() => setWizardOpen(false)} />}
    </div>
  );
}
