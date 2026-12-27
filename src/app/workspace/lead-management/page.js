import Link from "next/link";
import { Plus, Upload, Download } from "lucide-react";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { listLeads, listDistinctTags } from "@/lib/modules/crm/actions/leads";
import { listAggregatedSchoolLeads, getAggregatedLeadsBySource, getAggregatedLeadsByService, getAggregatedDistinctTags, getAggregatedStudentInfoFields, getUniformPipelineStages } from "@/lib/actions/companySwitch";
import { getLeadPipelineStages } from "@/lib/modules/crm/actions/leadPipelineStages";
import { getLeadsByStage } from "@/lib/modules/crm/actions/dashboard";
import { listLeadSources, listServices } from "@/lib/actions/leadMeta";
import { listUsers } from "@/lib/actions/users";
import { listLeadCustomFields } from "@/lib/modules/crm/actions/leadCustomFields";
import { attachProfileCompletion } from "@/lib/modules/crm/actions/leadFieldLayout";
import { isImportExportAllowed } from "@/lib/platform/tenant";
import { getCrmTerms } from "@/lib/helpers/crmTerms";
import ForbiddenState from "@/components/shared/ForbiddenState";
import LeadFilters from "@/components/crm/leads/LeadFilters";
import StageTabs from "@/components/crm/leads/StageTabs";
import LeadsTable from "@/components/crm/leads/LeadsTable";
import LeadViewToggle from "@/components/crm/leads/LeadViewToggle";
import Pagination from "@/components/shared/Pagination";
import ScrollRestorer from "@/components/crm/leads/ScrollRestorer";

// Only lists column funnel-icon filters with no visible indicator anywhere
// else on the page — Stage (StageTabs' highlighted tab), Assigned To (its
// own tab row), and search/school (their own inputs) are already visible,
// so they're deliberately left out here. This is exactly what made
// "Students (76)" vs. a selected stage tab showing "(94)" look like an
// unexplained mismatch.
function buildActiveFilterSummary(sp, { sources, services, customFields }) {
  const parts = [];
  const get = (k) => sp?.[k];
  if (get("priority")) parts.push(`Priority: ${get("priority")}`);
  if (get("country")) parts.push(`Country: ${get("country")}`);
  if (get("gender")) parts.push(`Gender: ${get("gender")}`);
  if (get("tag")) parts.push(`Tag: ${get("tag")}`);
  if (get("sourceId")) {
    const name = sources.find((s) => String(s.id) === String(get("sourceId")))?.name || get("sourceId");
    parts.push(`Source: ${name}`);
  }
  if (get("serviceId")) {
    const name = services.find((s) => String(s.id) === String(get("serviceId")))?.name || get("serviceId");
    parts.push(`Service: ${name}`);
  }
  if (get("createdFrom") || get("createdTo")) parts.push(`Created: ${get("createdFrom") || "…"} – ${get("createdTo") || "…"}`);
  if (get("followupFrom") || get("followupTo")) parts.push(`Follow-up: ${get("followupFrom") || "…"} – ${get("followupTo") || "…"}`);
  for (const [key, value] of Object.entries(sp || {})) {
    if (!key.startsWith("cf_") || !value) continue;
    const field = customFields.find((f) => f.field_key === key.slice(3));
    parts.push(`${field?.label || key.slice(3)}: ${value}`);
  }
  return parts;
}

export default async function LeadManagementPage({ searchParams }) {
  const session = await getSession();
  if (!(await can(session, "leads.view"))) return <ForbiddenState />;

  const sp = await searchParams;
  const terms = getCrmTerms(session.is_child_company);
  const isChildCompany = session.is_child_company;
  // GVE sees every school's leads combined here — plus anything that came
  // to GVE directly, labeled Direct Lead — instead of a separate "Leads
  // Overview" page; this IS "Leads" for GVE. See listAggregatedSchoolLeads.
  const isAggregated = !isChildCompany && !!session.can_create_child_companies;
  // ?cf_<field_key>=<value> — one URL param per Student Information
  // filter (Stream/Class/Predicted Grade/District/…), built dynamically
  // in LeadFilters from this same company's own custom field list rather
  // than a hardcoded set, so a field added later is filterable with no
  // code change here. Works for both a school's own Leads page and GVE's
  // combined view (matched by field_key there, never a school-specific
  // row id — see listAggregatedSchoolLeads).
  const customFieldFilters = isChildCompany || isAggregated
    ? Object.fromEntries(Object.entries(sp || {}).filter(([k]) => k.startsWith("cf_")).map(([k, v]) => [k.slice(3), v]))
    : null;

  const [result, stages, stageCountRows, sourceRows, serviceRows, tags, counsellorsResult, canCreate, canAssign, canUpdate, canImportExport, canManageNotes, canManageWorkshops, customFields] = await Promise.all([
    isAggregated
      ? listAggregatedSchoolLeads(session, {
          schoolId: sp?.school || null, search: sp?.q || sp?.search || null, stage: sp?.stage || null, priority: sp?.priority || null,
          assignedTo: sp?.assignedTo || null, tag: sp?.tag || null, gender: sp?.gender || null,
          sourceName: sp?.sourceId || null, serviceName: sp?.serviceId || null,
          createdFrom: sp?.createdFrom || null, createdTo: sp?.createdTo || null,
          customFieldFilters,
          sort: sp?.sort || "created_at", dir: sp?.dir || "DESC",
          page: sp?.page || 1, pageSize: 20,
        })
      : listLeads(session, {
          status: sp?.status || null, stage: sp?.stage || null, priority: sp?.priority || null,
          sourceId: sp?.sourceId || null, serviceId: sp?.serviceId || null, search: sp?.search || null,
          assignedTo: sp?.assignedTo || null, country: sp?.country || null, gender: sp?.gender || null, tag: sp?.tag || null,
          createdFrom: sp?.createdFrom || null, createdTo: sp?.createdTo || null,
          followupFrom: sp?.followupFrom || null, followupTo: sp?.followupTo || null,
          customFieldFilters,
          sort: sp?.sort || "created_at", dir: sp?.dir || "DESC",
          page: sp?.page || 1, pageSize: 20,
        }),
    // GVE's OWN company has no custom pipeline rows of its own (only
    // schools do), so getLeadPipelineStages(session) here would silently
    // fall back to the generic 14-stage CRM default — options that don't
    // match any real value a combined-view row's Stage can actually hold.
    // Every school shares the same real stages, so read the Stage
    // column/filter's options from a representative one instead (same
    // assumption getAggregatedStudentInfoFields already relies on).
    isAggregated
      ? getUniformPipelineStages(session).then((rows) => rows.map((r) => r.name))
      : getLeadPipelineStages(session),
    isChildCompany ? getLeadsByStage(session) : [],
    // For GVE's combined view, Source/Service options are distinct NAMES
    // aggregated across every school (each school has its own separate
    // lead_sources/services rows, so an id only ever means something
    // within one company) — same data getAggregatedLeadsBySource/Service
    // already compute for the dashboard's own pie charts.
    isAggregated ? getAggregatedLeadsBySource(session) : listLeadSources(session),
    isAggregated ? getAggregatedLeadsByService(session) : listServices(session),
    isAggregated ? getAggregatedDistinctTags(session) : listDistinctTags(session),
    listUsers(session, { status: "active", pageSize: 100 }),
    can(session, "leads.create"),
    can(session, "leads.assign"),
    can(session, "leads.update"),
    isImportExportAllowed(session.company_id),
    can(session, "leads.notes.manage"),
    can(session, "workshops.manage"),
    isChildCompany ? listLeadCustomFields(session, { activeOnly: true }) : isAggregated ? getAggregatedStudentInfoFields(session) : [],
  ]);
  // Students-only (schools + GVE's combined view) — the sales-CRM side
  // keeps its own Lead Score concept instead, same scoping as
  // ProfileCompletionBar on the single-lead page.
  if (isChildCompany || isAggregated) await attachProfileCompletion(session, result.leads);
  const stageCounts = Object.fromEntries(stageCountRows.map((r) => [r.stage, r.count]));
  // stageCountRows is grouped with no `stage` filter, so summing it gives
  // the true unconditional total — unlike result.total, which reflects
  // whatever stage tab is currently selected (sp?.stage) and would make
  // "All Students" collapse to the active tab's own count.
  const allStudentsTotal = stageCountRows.reduce((sum, r) => sum + Number(r.count), 0);
  // LeadFilters' Source/Service <option>s read {id, name} — for the
  // aggregated case the "id" submitted back as ?sourceId=/&serviceId= is
  // really the NAME (see sourceName/serviceName above), so the dropdown
  // itself needs no further change, just a {id: name, name} shape here.
  const sources = isAggregated ? sourceRows.map((r) => ({ id: r.source, name: r.source })) : sourceRows;
  const services = isAggregated ? serviceRows.map((r) => ({ id: r.service, name: r.service })) : serviceRows;
  const activeFilterSummary = buildActiveFilterSummary(sp, { sources, services, customFields });

  return (
    <div>
      <ScrollRestorer />
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{terms.plural} ({result.total})</h1>
          {activeFilterSummary.length > 0 && (
            <p className="text-muted-foreground text-xs mt-0.5">Filtered by: {activeFilterSummary.join(" · ")}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <LeadViewToggle active="list" />
          {canImportExport && (
            <>
              <Link href="/workspace/lead-management/import" className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm font-medium transition cursor-pointer">
                <Upload className="h-4 w-4" /> Import
              </Link>
              {isChildCompany && (
                <>
                  <a href="/api/leads/export?format=xlsx" className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm font-medium transition cursor-pointer" title="Export to Excel">
                    <Download className="h-4 w-4" /> Excel
                  </a>
                  <a href="/api/leads/export?format=csv" className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border text-foreground hover:text-foreground text-sm font-medium transition cursor-pointer" title="Export to CSV">
                    <Download className="h-4 w-4" /> CSV
                  </a>
                </>
              )}
            </>
          )}
          {canCreate && (
            <Link href="/workspace/lead-management/new" data-tour-target="students-add-btn" className="btn-brand flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium cursor-pointer hover:-translate-y-0.5">
              <Plus className="h-4 w-4" /> Add {terms.singular}
            </Link>
          )}
        </div>
      </div>

      {isChildCompany && <StageTabs stages={stages} counts={stageCounts} total={allStudentsTotal} canManageStages={!!session.is_peeking} />}
      <LeadFilters
        allowImportExport={canImportExport} isChildCompany={isChildCompany}
        aggregated={isAggregated} schools={result.schools || []}
      />
      <LeadsTable
        leads={result.leads}
        canBulkAssign={canAssign}
        canBulkUpdate={canUpdate}
        canClaim={canUpdate}
        canManageNotes={canManageNotes}
        canManageWorkshops={canManageWorkshops}
        currentUserId={session.id}
        assignableUsers={counsellorsResult.users}
        sources={sources} services={services} tags={tags}
        sortKey={sp?.sort || "created_at"}
        sortDir={sp?.dir || "DESC"}
        isChildCompany={isChildCompany}
        isPeeking={!!session.is_peeking}
        stages={stages}
        customFields={customFields}
        aggregated={isAggregated}
        homeCompanyId={session.home_company_id}
        gveCompanyId={session.company_id}
        totalCount={result.total}
      />
      <Pagination page={result.page} pageSize={result.pageSize} total={result.total} />
    </div>
  );
}
