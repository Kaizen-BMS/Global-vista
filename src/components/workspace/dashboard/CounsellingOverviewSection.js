"use client";
import { useState } from "react";
import AdminSessionOverview from "@/components/crm/counselling/AdminSessionOverview";

/** GVE dashboard's own copy of Counselling's "Admin Dashboard" tab — same
 * component, same data, same click-through into the real session. Lives
 * here too so GVE doesn't have to leave the main Dashboard to see it. */
export default function CounsellingOverviewSection({ homeCompanyId, gveCompanyId }) {
  const [workshopType, setWorkshopType] = useState("introductory");
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        {[{ k: "introductory", label: "Introductory Workshop" }, { k: "micro_group", label: "Micro-Group Workshop" }].map((t) => (
          <button key={t.k} type="button" onClick={() => setWorkshopType(t.k)}
            className={`px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${workshopType === t.k ? "bg-indigo-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <AdminSessionOverview workshopType={workshopType} homeCompanyId={homeCompanyId} gveCompanyId={gveCompanyId} />
    </div>
  );
}
