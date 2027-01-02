import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { isSuperAdminAccount, can } from "@/lib/helpers/permissions";
import { canViewAllRecords } from "@/lib/modules/crm/rls";
import { paginate } from "@/lib/helpers/db";
import { claimLead, releaseLead, buildInlineCustomFieldSql, resolveSortColumn, updateLead } from "@/lib/modules/crm/actions/leads";
import { listLeadCustomFields, saveLeadCustomFieldValues } from "@/lib/modules/crm/actions/leadCustomFields";
import { listLeadPipelineStagesDetailed, renameLeadPipelineStage, addLeadPipelineStageAtStart } from "@/lib/modules/crm/actions/leadPipelineStages";
import { hasLeadNoteTypeColumn } from "@/lib/db/schemaFlags";
import { NOT_DELETED } from "@/lib/helpers/db";
import { singleFieldJoin, buildAnalyticsFilterSql, schoolScopeSql, NON_COUNSELLOR_ROLE_SLUGS } from "@/lib/modules/crm/actions/schoolAnalytics";
import { bucketStudentsByBand } from "@/lib/modules/crm/constants/academicBands";
import { summarizeOutcomeRows, JOINED_LABEL, NOT_RECORDED_LABEL, getCareerComparisonsGeneratedCount } from "@/lib/modules/crm/actions/udaanStatistics";
import { resolveDateFilter, getCounsellingProgressSummary } from "@/lib/modules/crm/actions/periodicReports";
import { toCumulativeStageFunnel } from "@/lib/modules/crm/constants/counsellingStages";
import { getFileUrl, deleteFile } from "@/lib/services/StorageService";

// The permanent super-admin account can always switch (unchanged default);
// any other role can be granted the same ability via the "Switch to Child
// Company" (companies.switch) permission in Roles & Permissions.
async function canSwitchCompanies(session) {
  return isSuperAdminAccount(session) || (await can(session, "companies.switch"));
}

// Opening one lead from the combined Leads view (a "peek" — see
// openLeadAcrossCompanies/is_peeking) only needs to be able to see that
// combined view in the first place, not the full "switch into a whole
// child company" privilege that companies.switch grants — that stays a
// separate, higher-trust grant for a deliberate switch via UserMenu or
// Settings -> Schools.
async function canPeekIntoLead(session) {
  return !!session.can_create_child_companies && (await can(session, "leads.view"));
}
import { provisionCompany } from "@/lib/platform/actions/provisioning";

/**
 * Parent company "switch into a child company" — only ever possible once
 * a Platform Operator has already linked a child via the Create Company
 * wizard (parent_company_id). Nothing here is self-service: a company
 * with no children, or a child company itself (grandchildren are
 * disallowed), simply gets an empty list / a 403 on every call below.
 *
 * Gated on the PERMANENT is_super_admin account flag, OR the
 * "companies.switch" permission on whichever role is currently active —
 * so a regular employee can be granted this ability per-role via Roles &
 * Permissions, without needing the literal super-admin account flag.
 */
export async function listChildCompanies(session) {
  if (!(await canSwitchCompanies(session))) return [];
  return listChildCompaniesData(session.company_id);
}

async function listChildCompaniesData(companyId) {
  const [rows] = await pool.query(
    `SELECT id, name, short_name, status, contact_email, contact_phone, address, website
     FROM companies WHERE parent_company_id = ? AND status != 'deleted' ORDER BY name`,
    [companyId]
  );
  return rows;
}

// Re-validates everything server-side — the client's targetCompanyId is
// never trusted on its own, mirroring switchActiveRole's own discipline.
// `isPeek` is just carried through to the caller (the API route hands it
// to reissueSessionWithCompany) — see that function's own comment for
// what it changes.
export async function switchIntoChildCompany(session, targetCompanyId, { isPeek = false } = {}) {
  const allowed = (await canSwitchCompanies(session)) || (isPeek && (await canPeekIntoLead(session)));
  if (!allowed) {
    const e = new Error("You don't have permission to switch into a child company.");
    e.status = 403;
    throw e;
  }
  // No multi-hop: you must be at home to switch into a child. Keeps the
  // identity model to exactly "home, or one child, with one way back" —
  // reissueSessionWithCompany also refuses to overwrite home_* once set,
  // so this check is a second, independent guard against the same thing.
  if (session.home_company_id) {
    const e = new Error("Already viewing a child company — exit first.");
    e.status = 403;
    throw e;
  }

  const [[child]] = await pool.query(
    `SELECT id, name FROM companies WHERE id = ? AND parent_company_id = ? AND status != 'deleted' LIMIT 1`,
    [targetCompanyId, session.company_id]
  );
  if (!child) {
    const e = new Error("That company is not one of your child companies.");
    e.status = 403;
    throw e;
  }

  const [[role]] = await pool.query(
    `SELECT id FROM roles WHERE company_id = ? AND slug = 'super-admin' AND is_deleted = 0 AND status = 'active' LIMIT 1`,
    [targetCompanyId]
  );
  if (!role) {
    const e = new Error("That company has no Super Admin role to switch into.");
    e.status = 500;
    throw e;
  }

  await logActivity({
    userId: session.id, module: "platform", action: "company_switch_in", entityType: "company", entityId: targetCompanyId,
    companyId: session.company_id, description: `${session.name} switched into child company "${child.name}"`,
  });

  return { companyId: child.id, roleId: role.id, roleSlug: "super-admin", isPeek };
}

export async function switchBackToHomeCompany(session) {
  if (!session.home_company_id) {
    const e = new Error("Not currently viewing a child company.");
    e.status = 400;
    throw e;
  }
  await logActivity({
    userId: session.id, module: "platform", action: "company_switch_out", entityType: "company", entityId: session.company_id,
    companyId: session.home_company_id, description: `${session.name} exited back to the home company`,
  });
  return { companyId: session.home_company_id, roleId: session.home_role_id, roleSlug: session.home_role_slug };
}

// Self-service version of the Platform Console's Create Company wizard,
// for a company the Platform Operator has explicitly granted
// can_create_child_companies to (see CanCreateChildrenToggle on the
// Platform Console's company detail page) — reuses the exact same
// provisionCompany() every company signup already goes through, just
// with parentCompanyId forced to this session's own company_id so a
// caller here can never create a child under any company but their own.
// provisionCompany's own validation already rejects a parent that is
// itself a child (no grandchildren), which also means this naturally
// stays disabled while a Super Admin is switched INTO a child session —
// can_create_child_companies is per-company and a freshly-created child
// never has it set.
export async function provisionChildCompany(session, { companyName, shortName, adminName, adminEmail, adminPhone, adminPassword }) {
  if (!isSuperAdminAccount(session)) {
    const e = new Error("Only a Super Admin can create a child company.");
    e.status = 403;
    throw e;
  }
  if (!session.can_create_child_companies) {
    const e = new Error("This company hasn't been granted the ability to create child companies.");
    e.status = 403;
    throw e;
  }
  return provisionCompany({ companyName, shortName, adminName, adminEmail, adminPhone, adminPassword: adminPassword || null, parentCompanyId: session.company_id }, session.id);
}

async function assertOwnChildCompany(session, companyId) {
  if (!isSuperAdminAccount(session) || !session.can_create_child_companies) {
    const e = new Error("Only a Super Admin can manage schools.");
    e.status = 403;
    throw e;
  }
  const [[child]] = await pool.query(
    `SELECT id, name FROM companies WHERE id = ? AND parent_company_id = ? AND status != 'deleted' LIMIT 1`,
    [companyId, session.company_id]
  );
  if (!child) {
    const e = new Error("That company is not one of your schools.");
    e.status = 404;
    throw e;
  }
  return child;
}

const EDITABLE_SCHOOL_FIELDS = {
  name: "name", shortName: "short_name", contactEmail: "contact_email",
  contactPhone: "contact_phone", address: "address", website: "website",
};

/** Settings -> Schools "Edit" action — a school's own identity/contact
 * details only, never its billing/role/data model, which stay fixed the
 * same way provisionCompany() set them up at creation. */
export async function updateChildCompany(session, companyId, fields) {
  await assertOwnChildCompany(session, companyId);
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(EDITABLE_SCHOOL_FIELDS)) {
    if (fields[key] === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(fields[key] || null);
  }
  if (fields.name !== undefined && !String(fields.name).trim()) {
    const e = new Error("School name is required.");
    e.status = 400;
    throw e;
  }
  if (sets.length === 0) return;
  sets.push("updated_by = ?");
  values.push(session.id, companyId);
  await pool.query(`UPDATE companies SET ${sets.join(", ")} WHERE id = ?`, values);
  await logActivity({
    userId: session.id, module: "settings", action: "school_update", entityType: "company", entityId: companyId,
    companyId: session.company_id, description: "Updated a school's details", meta: { fields: Object.keys(fields) },
  });
}

/** Settings -> Schools "Delete" action — a soft delete (status='deleted'),
 * the same enum value listChildCompaniesData/switchIntoChildCompany
 * already filter out everywhere a school list or switch is built. Nothing
 * about the school's own data (leads, users, notes...) is touched or
 * removed — this only takes it out of GVE's own lists/switcher/exports,
 * reversible by a direct DB edit if it was done by mistake. Deliberately
 * never a hard DELETE: 5 real schools' live student records sit behind
 * this id, and "delete" here means "stop using," not "destroy." */
export async function deleteChildCompany(session, companyId, { confirmName } = {}) {
  const child = await assertOwnChildCompany(session, companyId);
  if ((confirmName || "").trim().toLowerCase() !== child.name.trim().toLowerCase()) {
    const e = new Error("Type the school's exact name to confirm deletion.");
    e.status = 400;
    throw e;
  }
  await pool.query(`UPDATE companies SET status = 'deleted', updated_by = ? WHERE id = ?`, [session.id, companyId]);
  await logActivity({
    userId: session.id, module: "settings", action: "school_delete", entityType: "company", entityId: companyId,
    companyId: session.company_id, description: `Deleted school "${child.name}"`, meta: { companyName: child.name },
  });
}

/**
 * The "mixed together" view — one combined read across every child
 * company's own leads/users, aggregated for the parent's own reporting,
 * alongside the existing per-company "switch into" view for drilling
 * into just one at a time. This is the first place in the app that
 * deliberately reads across more than one company_id at once — every
 * other query in this codebase scopes to exactly session.company_id for
 * complete tenant isolation, so this is scoped as narrowly as possible:
 * read-only, and only ever the IDs returned by listChildCompanies (which
 * itself only returns companies whose parent_company_id is THIS
 * session's own company_id) — never an arbitrary company_id list, and
 * never anything from a company that isn't actually this parent's own
 * child. Mirrors the same cross-company aggregation pattern already used
 * for the Platform Operator's own executive dashboard
 * (getPlatformDashboard in src/lib/platform/actions/dashboard.js), just
 * scoped to one parent's children instead of every company on the
 * platform.
 *
 * Deliberately totals the SCHOOLS' own leads/users, not GVE's own —
 * GVE itself is the holding company, not a school with its own leads to
 * roll up alongside them.
 */
export async function getSchoolsOverview(session) {
  // Not re-checked against isSuperAdminAccount here — callers gate that
  // themselves when it matters (Settings -> Schools, which can create/
  // switch, is still super-admin-only at the page level); the dashboard's
  // own "Total Schools" card calls this ungated, same as any other
  // company's own dashboard stats.
  if (!session.can_create_child_companies) {
    const e = new Error("Not authorized.");
    e.status = 403;
    throw e;
  }

  const children = await listChildCompaniesData(session.company_id);
  if (children.length === 0) return { schools: [], totals: { leadCount: 0, userCount: 0 } };

  const childIds = children.map((c) => c.id);
  const [leadRows] = await pool.query(`SELECT company_id, COUNT(*) AS leadCount FROM leads WHERE company_id IN (?) AND is_deleted = 0 GROUP BY company_id`, [childIds]);
  const [userRows] = await pool.query(`SELECT company_id, COUNT(*) AS userCount FROM users WHERE company_id IN (?) AND is_deleted = 0 GROUP BY company_id`, [childIds]);
  const leadByCompany = new Map(leadRows.map((r) => [r.company_id, r.leadCount]));
  const userByCompany = new Map(userRows.map((r) => [r.company_id, r.userCount]));

  const schools = children.map((c) => ({ ...c, leadCount: leadByCompany.get(c.id) || 0, userCount: userByCompany.get(c.id) || 0 }));
  const totals = schools.reduce(
    (acc, s) => ({ leadCount: acc.leadCount + s.leadCount, userCount: acc.userCount + s.userCount }),
    { leadCount: 0, userCount: 0 }
  );
  return { schools, totals };
}

/** Shared by every getAggregated-prefixed function below — same gate,
 * same id list, as listAggregatedSchoolLeads/getSchoolsOverview. Not
 * gated on isSuperAdminAccount — callers are the Dashboard (ungated, same
 * as any other company's own dashboard stats) and the Leads page (already
 * gated on the "leads.view" permission before it ever calls this). */
export async function aggregatedCompanyIds(session) {
  if (!session.can_create_child_companies) {
    const e = new Error("Not authorized.");
    e.status = 403;
    throw e;
  }
  const children = await listChildCompaniesData(session.company_id);
  return [...children.map((c) => c.id), session.company_id];
}

/** Schools only — never GVE's own company_id. Project UDAAN's counselling
 * pipeline (Introductory/Micro Group Workshop/Group Workshop 2/1 to 1
 * Counselling) only exists on a SCHOOL's leads; GVE's own "Direct Leads"
 * sit on its own generic sales pipeline (e.g. stage "New Lead") and were
 * never meant to be counted here. Mixing them in via aggregatedCompanyIds
 * silently inflated "Not Recorded"/total-leads counts without ever
 * showing up in the Counselling stage buckets those totals are supposed
 * to sum to — the exact mismatch that produced a negative "Results
 * Recorded" figure on the Monthly MSR report (997 students by stage vs.
 * 1001 leads actually scanned for an outcome, a 4-lead gap matching GVE's
 * own direct leads exactly). Use this for any school-students-only stat. */
export async function aggregatedSchoolCompanyIds(session) {
  if (!session.can_create_child_companies) {
    const e = new Error("Not authorized.");
    e.status = 403;
    throw e;
  }
  const children = await listChildCompaniesData(session.company_id);
  return children.map((c) => c.id);
}

/** Powers the Filters panel's Stream/Class/Predicted Grade/District/etc.
 * dropdowns on GVE's combined view. Every school is provisioned with the
 * identical Student Information field set (see provisioning.js), so
 * reading just ONE school's own definitions is representative for all of
 * them — the actual filtering (applyCustomFieldFilters-equivalent in
 * listAggregatedSchoolLeads) matches by field_key against whichever
 * school a given lead really belongs to, never this particular school's
 * row ids. Returns [] for a GVE account with no schools yet. */
export async function getAggregatedStudentInfoFields(session) {
  if (!session.can_create_child_companies) return [];
  const children = await listChildCompaniesData(session.company_id);
  if (!children.length) return [];
  return listLeadCustomFields({ company_id: children[0].id }, { activeOnly: true });
}

/** The aggregated-view counterpart to an inline custom-field-column save
 * (Predicted Grade, Previous Year Percentage, …) — resolves the LEAD's
 * OWN school's field by KEY (never GVE's own, which doesn't have one)
 * and writes under that school's own company_id, exactly as if that
 * school's own staff had set it. GVE never knows a specific school's
 * field id up front the way that school's own session already does. */
export async function updateCustomFieldValueAggregated(session, leadId, fieldKey, value, actorId) {
  const allowedIds = await aggregatedCompanyIds(session);
  const [[lead]] = await pool.query(`SELECT company_id FROM leads WHERE id = ? AND is_deleted = 0`, [leadId]);
  if (!lead || !allowedIds.includes(lead.company_id)) { const e = new Error("Not one of your schools."); e.status = 403; throw e; }
  const [[field]] = await pool.query(
    `SELECT id FROM lead_custom_fields WHERE company_id = ? AND field_key = ? AND is_deleted = 0 LIMIT 1`,
    [lead.company_id, fieldKey]
  );
  if (!field) { const e = new Error(`This field isn't set up for this school.`); e.status = 400; throw e; }
  await saveLeadCustomFieldValues({ ...session, company_id: lead.company_id }, leadId, { [field.id]: value }, actorId, { skipRequiredCheck: true });
}

/** Same shape as updateCustomFieldValueAggregated, for a BUILT-IN column
 * (e.g. Gender) instead of a custom field — no per-school field id to
 * resolve, just impersonate the lead's own company_id and reuse updateLead
 * directly. The caller (the API route) is responsible for only ever
 * passing an allowlisted fieldKey here. */
export async function updateLeadBuiltinFieldAggregated(session, leadId, fieldKey, value, actorId) {
  const allowedIds = await aggregatedCompanyIds(session);
  const [[lead]] = await pool.query(`SELECT company_id FROM leads WHERE id = ? AND is_deleted = 0`, [leadId]);
  if (!lead || !allowedIds.includes(lead.company_id)) { const e = new Error("Not one of your schools."); e.status = 403; throw e; }
  await updateLead({ ...session, company_id: lead.company_id }, leadId, { [fieldKey]: value }, actorId);
}

/** The Settings > Schools counterpart to a school's own Kanban/Stage Tabs
 * pipeline — lets GVE view and rename a SPECIFIC school's stages without
 * switching into it, the same "resolve the target school, impersonate
 * just its company_id" shape as updateCustomFieldValueAggregated above.
 * `is_child_company: true` is added to the impersonated session because
 * renameLeadPipelineStage itself gates on it (a school-only feature),
 * same guard addLeadPipelineStage already has. */
export async function getAggregatedPipelineStages(session, schoolId) {
  const allowedIds = await aggregatedCompanyIds(session);
  const id = Number(schoolId);
  if (!allowedIds.includes(id)) { const e = new Error("Not one of your schools."); e.status = 403; throw e; }
  return listLeadPipelineStagesDetailed({ company_id: id });
}

export async function renamePipelineStageAggregated(session, schoolId, stageId, name, actorId) {
  const allowedIds = await aggregatedCompanyIds(session);
  const id = Number(schoolId);
  if (!allowedIds.includes(id)) { const e = new Error("Not one of your schools."); e.status = 403; throw e; }
  await renameLeadPipelineStage({ ...session, company_id: id, is_child_company: true }, stageId, name, actorId);
}

/**
 * Every school is provisioned with the identical pipeline stage set
 * (Group Workshop 1, …) and GVE manages them as one shared pipeline, not
 * school-by-school — this reads the representative first school's own
 * list (same "they're all identical" assumption getAggregatedStudentInfoFields
 * already relies on for Student Information fields) to render GVE's
 * Settings > Schools pipeline manager.
 */
export async function getUniformPipelineStages(session) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const children = await listChildCompaniesData(session.company_id);
  if (!children.length) return [];
  return listLeadPipelineStagesDetailed({ company_id: children[0].id });
}

/**
 * Renames the stage named `oldName` to `newName` in EVERY school at once
 * — one rename action from GVE's own settings instead of repeating it
 * per school. A school that doesn't have a stage by that exact name
 * (already renamed, or has otherwise diverged) is reported as an error
 * for that school rather than silently skipped, but never blocks the
 * rest from succeeding.
 */
export async function renamePipelineStageForAllSchools(session, oldName, newName, actorId) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const children = await listChildCompaniesData(session.company_id);
  const errors = [];
  for (const child of children) {
    try {
      const [[stage]] = await pool.query(`SELECT id FROM lead_pipeline_stages WHERE company_id=? AND name=? AND is_deleted=0`, [child.id, oldName]);
      if (!stage) { errors.push({ companyId: child.id, name: child.name, message: `No stage named "${oldName}".` }); continue; }
      await renameLeadPipelineStage({ ...session, company_id: child.id, is_child_company: true }, stage.id, newName, actorId);
    } catch (err) { errors.push({ companyId: child.id, name: child.name, message: err.message }); }
  }
  return { errors };
}

/** Adds a new first stage (see addLeadPipelineStageAtStart's own comment)
 * to EVERY school at once — e.g. a genuine "New Lead" intake stage ahead
 * of a workshop-based pipeline that otherwise has nowhere for a
 * brand-new, not-yet-contacted student to sit. Same per-school
 * error-collection shape as the rename above — a school that already has
 * a stage by that name is reported, not fatal to the rest. */
export async function addPipelineStageAtStartForAllSchools(session, name, actorId) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const children = await listChildCompaniesData(session.company_id);
  const errors = [];
  for (const child of children) {
    try { await addLeadPipelineStageAtStart({ ...session, company_id: child.id, is_child_company: true }, name, actorId); }
    catch (err) { errors.push({ companyId: child.id, name: child.name, message: err.message }); }
  }
  return { errors };
}

/**
 * Runs an existing single-company lead action (claimLead, releaseLead —
 * neither does anything but read `session.company_id`/`session.name`)
 * once per lead, with `session` faked to carry THAT LEAD's real owning
 * company_id instead of GVE's own, exactly as if a school's own employee
 * had performed it. Every id is checked against aggregatedCompanyIds
 * first (never a caller-supplied company list) and anything outside it
 * is reported as an error for that id rather than silently touched. Only
 * ever called with a single id (per-row Take Lead/Release) — the actual
 * BULK versions below (status/note) use a real batch query instead of
 * looping this per lead, since N leads here would mean N round trips.
 */
async function runPerLeadAggregated(session, ids, fn) {
  const allowedIds = await aggregatedCompanyIds(session);
  const uniqueIds = [...new Set((ids || []).map(Number).filter(Boolean))];
  if (!uniqueIds.length) return { okCount: 0, errors: [] };
  const [rows] = await pool.query(`SELECT id, company_id FROM leads WHERE id IN (?) AND is_deleted = 0`, [uniqueIds]);
  const byId = new Map(rows.map((r) => [r.id, r.company_id]));
  let okCount = 0;
  const errors = [];
  for (const id of uniqueIds) {
    const companyId = byId.get(id);
    if (!companyId || !allowedIds.includes(companyId)) { errors.push({ id, message: "Not one of your schools." }); continue; }
    try { await fn({ ...session, company_id: companyId }, id); okCount++; }
    catch (err) { errors.push({ id, message: err.message }); }
  }
  return { okCount, errors };
}

/** The aggregated-view counterpart to claimLead — "Take Lead" on a row
 * from GVE's combined Leads list, which usually belongs to a school, not
 * GVE itself. */
export async function claimLeadAggregated(session, id, userId) {
  const { okCount, errors } = await runPerLeadAggregated(session, [id], (scoped, leadId) => claimLead(scoped, leadId, userId));
  if (!okCount) { const e = new Error(errors[0]?.message || "Failed to claim this lead."); e.status = 409; throw e; }
}

/** The aggregated-view counterpart to releaseLead. */
export async function releaseLeadAggregated(session, id, userId, { force = false } = {}) {
  const { okCount, errors } = await runPerLeadAggregated(session, [id], (scoped, leadId) => releaseLead(scoped, leadId, userId, { force }));
  if (!okCount) { const e = new Error(errors[0]?.message || "Failed to release this lead."); e.status = 409; throw e; }
}

/** The aggregated-view counterpart to bulkUpdateStatus — Hold/Deny from
 * the combined Leads list's bulk toolbar, across however many schools
 * the selection actually spans. A real batch UPDATE (not a per-lead loop
 * through runPerLeadAggregated) — status is a plain column with nothing
 * else per-lead-specific to vary, so this is 2 queries total (1 UPDATE +
 * 1 logActivity) no matter how many leads are selected, same shape the
 * plain (non-aggregated) bulkUpdateStatus already uses. */
export async function bulkUpdateStatusAggregated(session, ids, status, actorId) {
  const allowedIds = await aggregatedCompanyIds(session);
  const uniqueIds = [...new Set((ids || []).map(Number).filter(Boolean))];
  if (!uniqueIds.length) return { errors: [] };
  const [result] = await pool.query(
    `UPDATE leads SET status = ?, updated_by = ? WHERE id IN (?) AND company_id IN (?) AND is_deleted = 0`,
    [status, actorId, uniqueIds, allowedIds]
  );
  await logActivity({
    userId: actorId, module: "leads", action: "bulk_status_change", entityType: "lead", companyId: session.company_id,
    description: `Bulk status update to ${status} for ${result.affectedRows} leads across schools`, meta: { ids: uniqueIds, status },
  });
  const skipped = uniqueIds.length - result.affectedRows;
  return { errors: skipped > 0 ? [{ message: `${skipped} lead(s) were outside your network.` }] : [] };
}

/** The aggregated-view counterpart to bulkAddLeadNote — one multi-row
 * INSERT instead of looping addLeadNote per id (each note still carries
 * its OWN lead's real company_id, resolved and validated the same way
 * runPerLeadAggregated does), so this is 3 queries total (validate,
 * insert, log) no matter how many leads are selected. */
export async function bulkAddLeadNoteAggregated(session, ids, content, actorId) {
  const trimmed = content?.trim();
  if (!trimmed) { const e = new Error("Note content is required."); e.status = 400; throw e; }
  const allowedIds = await aggregatedCompanyIds(session);
  const uniqueIds = [...new Set((ids || []).map(Number).filter(Boolean))];
  if (!uniqueIds.length) return { addedCount: 0, skippedCount: 0 };

  const [rows] = await pool.query(`SELECT id, company_id FROM leads WHERE id IN (?) AND is_deleted = 0`, [uniqueIds]);
  const validRows = rows.filter((r) => allowedIds.includes(r.company_id));
  if (!validRows.length) return { addedCount: 0, skippedCount: uniqueIds.length };

  const withType = await hasLeadNoteTypeColumn();
  const columns = withType
    ? ["company_id", "lead_id", "content", "visibility", "type", "is_pinned", "created_by"]
    : ["company_id", "lead_id", "content", "visibility", "is_pinned", "created_by"];
  const values = validRows.map((r) => (withType
    ? [r.company_id, r.id, trimmed, "public", "general", 0, actorId]
    : [r.company_id, r.id, trimmed, "public", 0, actorId]));

  await pool.query(`INSERT INTO lead_notes (${columns.join(", ")}) VALUES ?`, [values]);
  await logActivity({
    userId: actorId, module: "leads", action: "bulk_note_add", entityType: "lead", companyId: session.company_id,
    description: `Bulk note added to ${validRows.length} leads across schools`, meta: { ids: validRows.map((r) => r.id) },
  });
  return { addedCount: validRows.length, skippedCount: uniqueIds.length - validRows.length };
}

/** Mirrors getLeadDashboardStats's exact shape (src/lib/modules/crm/
 * actions/dashboard.js) — just `company_id IN (?)` instead of `= ?`, no
 * getVisibleLeadFilter (that's a single-company RLS primitive; GVE's own
 * view here is deliberately the "sees everything across its own schools"
 * one, same as every other getAggregated* function). */
export async function getAggregatedLeadDashboardStats(session) {
  const ids = await aggregatedCompanyIds(session);
  if (!ids.length) return { totalLeads: 0, newLeads: 0, converted: 0, todaysFollowups: 0, myLeads: 0, unassignedLeads: 0, conversionRate: 0 };

  // Was 6 separate round trips — same collapse as getLeadDashboardStats
  // (see that function's own comment): every leads-table-only COUNT(*)
  // becomes one conditional-SUM query, todaysFollowups stays separate
  // since it alone joins lead_followups.
  const [[counts]] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN l.status = 'New' THEN 1 ELSE 0 END), 0) AS newLeads,
       COALESCE(SUM(CASE WHEN l.status = 'Converted' THEN 1 ELSE 0 END), 0) AS converted,
       COALESCE(SUM(CASE WHEN l.assigned_to = ? THEN 1 ELSE 0 END), 0) AS myLeads,
       COALESCE(SUM(CASE WHEN l.assigned_to IS NULL THEN 1 ELSE 0 END), 0) AS unassignedLeads
     FROM leads l WHERE l.is_deleted=0 AND l.company_id IN (?)`,
    [session.id, ids]
  );
  const [[todaysFollowups]] = await pool.query(
    `SELECT COUNT(*) AS total FROM lead_followups f JOIN leads l ON l.id = f.lead_id AND l.is_deleted=0
     WHERE l.company_id IN (?) AND DATE(f.scheduled_at) = CURDATE() AND f.status = 'Scheduled'`,
    [ids]
  );
  const conversionRate = counts.total > 0 ? Math.round((counts.converted / counts.total) * 1000) / 10 : 0;
  return {
    totalLeads: counts.total, newLeads: counts.newLeads, converted: counts.converted,
    todaysFollowups: todaysFollowups.total, myLeads: counts.myLeads, unassignedLeads: counts.unassignedLeads, conversionRate,
  };
}

/** Mirrors getLeadsBySource — grouped by NAME rather than lead_sources.id,
 * since each school has its own separate lead_sources rows; two schools'
 * same-named source (e.g. both have "Project UDAAN") rolls up into one
 * slice this way instead of appearing twice. */
export async function getAggregatedLeadsBySource(session) {
  const ids = await aggregatedCompanyIds(session);
  if (!ids.length) return [];
  const [rows] = await pool.query(
    `SELECT s.name AS source, COUNT(l.id) AS count
     FROM leads l JOIN lead_sources s ON s.id = l.lead_source_id
     WHERE l.is_deleted=0 AND l.company_id IN (?)
     GROUP BY s.name ORDER BY count DESC`,
    [ids]
  );
  return rows;
}

/** Same reasoning as getAggregatedLeadsBySource, for Service. */
export async function getAggregatedLeadsByService(session) {
  const ids = await aggregatedCompanyIds(session);
  if (!ids.length) return [];
  const [rows] = await pool.query(
    `SELECT sv.name AS service, COUNT(l.id) AS count
     FROM leads l JOIN services sv ON sv.id = l.service_id
     WHERE l.is_deleted=0 AND l.company_id IN (?)
     GROUP BY sv.name ORDER BY count DESC`,
    [ids]
  );
  return rows;
}

/** Mirrors listDistinctTags — same `IN (ids)` scoping every getAggregated-
 * prefixed function here uses, since leads.tags is free text with no
 * per-company collision concern (unlike source/service names above). */
export async function getAggregatedDistinctTags(session) {
  const ids = await aggregatedCompanyIds(session);
  if (!ids.length) return [];
  const [rows] = await pool.query(
    `SELECT DISTINCT tags FROM leads l WHERE l.company_id IN (?) AND l.is_deleted = 0 AND l.tags IS NOT NULL AND l.tags != ''`,
    [ids]
  );
  const set = new Set();
  for (const row of rows) {
    for (const t of (row.tags || "").split(",")) { const trimmed = t.trim(); if (trimmed) set.add(trimmed); }
  }
  return Array.from(set).sort();
}

/** Mirrors getLeadsByStage — `stage` is a plain string column on `leads`
 * itself (not a per-company lookup table), so no name-collision concern
 * like source/service above. */
export async function getAggregatedLeadsByStage(session) {
  const ids = await aggregatedCompanyIds(session);
  if (!ids.length) return [];
  const [rows] = await pool.query(
    `SELECT l.stage, COUNT(*) AS count FROM leads l WHERE l.is_deleted=0 AND l.company_id IN (?) GROUP BY l.stage`,
    [ids]
  );
  return rows;
}

/**
 * The combined lead LIST across every school — what GVE's own
 * /workspace/lead-management page renders INSTEAD OF listLeads() when
 * `session.can_create_child_companies` (there's no separate "Leads
 * Overview" page anymore; this is just what "Leads" means for GVE).
 * Reuses the exact same gate, same `listChildCompanies` id source, and
 * the same "only ever the ids this parent's own children resolve to"
 * discipline as `getSchoolsOverview` above — never a caller-supplied
 * company_id list. GVE's OWN leads (company_id = session.company_id) are
 * folded into the same scope so a prospect that approaches GVE directly
 * — not through any school — still shows up here, labeled "Independent"
 * (school_name is null for those rows; the UI renders the badge).
 * `schoolId` narrows to one specific child company, or the sentinel
 * "independent" for just GVE's own rows; omitted/null means every school
 * + GVE's own, combined. This query itself never writes anything —
 * opening a specific lead switches the whole session into its owning
 * school first (see OpenLeadLink-style logic in LeadsTable.js), it isn't
 * a second read-only view bolted on top.
 */
export async function listAggregatedSchoolLeads(session, {
  schoolId = null, search = null, stage = null, priority = null, assignedTo = null, tag = null, gender = null,
  sourceName = null, serviceName = null, createdFrom = null, createdTo = null,
  customFieldFilters = null,
  sort = "created_at", dir = "DESC",
  page = 1, pageSize = 20,
} = {}) {
  // Not gated on isSuperAdminAccount — the Leads page (its only caller
  // besides the Dashboard's own ungated "Recent Leads" widget) already
  // requires "leads.view" before reaching here, same as every other role
  // that's allowed onto that page for a regular company.
  if (!session.can_create_child_companies) {
    const e = new Error("Not authorized.");
    e.status = 403;
    throw e;
  }

  const children = await listChildCompaniesData(session.company_id);
  const childIds = children.map((c) => c.id);

  let ids;
  if (schoolId === "independent") ids = [session.company_id];
  else if (schoolId) {
    const requested = Number(schoolId);
    if (!childIds.includes(requested)) { const e = new Error("That company is not one of your schools."); e.status = 403; throw e; }
    ids = [requested];
  } else ids = [...childIds, session.company_id];

  if (ids.length === 0) return { leads: [], total: 0, page: 1, pageSize, schools: children };

  const where = [`l.company_id IN (?)`, `l.is_deleted = 0`];
  const params = [ids];
  // Below Super Admin/Admin/Management, the "mine + unassigned" rule
  // applies ONLY to GVE's own Direct Leads (l.company_id = GVE's own) —
  // those get worked/distributed among GVE's own employees exactly like
  // any other company's own Leads page restricts its employees. A
  // SCHOOL's leads are a different company's own staff's work entirely;
  // a GVE employee reviewing/overseeing a school needs to see ALL of
  // that school's leads regardless of who it's assigned to there, so
  // every row whose company_id isn't GVE's own stays fully visible.
  if (!canViewAllRecords(session)) {
    where.push(`(l.company_id != ? OR l.assigned_to = ? OR l.assigned_to IS NULL)`);
    params.push(session.company_id, session.id);
  }
  // Every school shares the identical stage names (see
  // getUniformPipelineStages, which is what populates this filter's own
  // options), so a plain name match is safe here the same way it is for
  // a single school's own listLeads.
  if (stage) { where.push("l.stage = ?"); params.push(stage); }
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  // A specific named counsellor isn't offered here (unlike a single
  // company's own LeadFilters) — "assigned to" a user id only means
  // something within ONE company, and a school's own employees never
  // show up in GVE's own assignable-users list. "Me" / "Unassigned" are
  // the two sentinels that still mean the same thing across every school.
  if (assignedTo === "unassigned") where.push("l.assigned_to IS NULL");
  else if (assignedTo === "me") { where.push("l.assigned_to = ?"); params.push(session.id); }
  if (tag) { where.push("(l.tags = ? OR l.tags LIKE ? OR l.tags LIKE ? OR l.tags LIKE ?)"); params.push(tag, `${tag},%`, `%,${tag}`, `%,${tag},%`); }
  if (gender) { where.push("l.gender = ?"); params.push(gender); }
  if (createdFrom) { where.push("l.created_at >= ?"); params.push(createdFrom); }
  if (createdTo) { where.push("l.created_at <= ?"); params.push(`${createdTo} 23:59:59`); }
  // Matched by NAME, not lead_sources.id/services.id — each school has its
  // own separate rows in those tables (same reasoning as
  // getAggregatedLeadsBySource/Service above), so an id only ever means
  // something within one company.
  if (sourceName) { where.push("s.name = ?"); params.push(sourceName); }
  if (serviceName) { where.push("sv.name = ?"); params.push(serviceName); }
  // { [field_key]: value } — Stream/Class/Predicted Grade/District/etc.
  // Each school keeps its own separate lead_custom_fields row (same
  // field_key, own id), but this EXISTS clause only ever needs field_key
  // + l.id, so it reaches whichever school a given row actually belongs
  // to without caring which row id that is. Same clause shape
  // applyCustomFieldFilters (leads.js) uses for a single company.
  if (customFieldFilters) {
    for (const [key, value] of Object.entries(customFieldFilters)) {
      if (!value) continue;
      where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id WHERE v.lead_id = l.id AND f.field_key = ? AND v.value LIKE ?)`);
      params.push(key, `%${value}%`);
    }
  }
  if (search) {
    // Matches the school's own name too (co.name, joined below) and the
    // lead number, not just name/phone/email — "search by anything" on
    // the combined view, same field set listLeads's own search already
    // covers plus school name.
    where.push(`(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.lead_number LIKE ? OR co.name LIKE ?)`);
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const { limit, offset, page: p, pageSize: size } = paginate({ page, pageSize });

  // l.* (not a hand-picked field list) so this lines up with listLeads's
  // own row shape — LeadsTable.js renders whichever columns are present
  // regardless of which query produced them, and shouldn't need a second,
  // narrower set of column defs just because the rows came from here.
  // The source/service JOINs are INNER on purpose (every lead always has
  // both); companies is LEFT (a lead can't actually lack a company, but
  // LEFT costs nothing and avoids ever hiding a row over it) — all three
  // reused as-is in the COUNT query below so a sourceName/serviceName/
  // school-name search (which reference these aliases) works there too.
  // Predicted Grade / Previous Year Percentage (same buildInlineCustomFieldSql
  // helper listLeads uses) — each join resolves to WHICHEVER school a
  // given row belongs to via l.company_id, so it correctly serves every
  // school at once here instead of just one fixed company.
  const { joinSql: inlineJoin, selectSql: inlineSelect } = buildInlineCustomFieldSql();
  const fromSql = `FROM leads l
     JOIN lead_sources s ON s.id = l.lead_source_id
     JOIN services sv ON sv.id = l.service_id
     LEFT JOIN companies co ON co.id = l.company_id
     ${inlineJoin}`;
  // Same sortKey -> expression map listLeads uses (shared, see
  // resolveSortColumn's own comment), plus this view's own "school_name"
  // alias — inline custom fields are always safe to sort by here since
  // the join above is unconditional, unlike listLeads's schools-only one.
  const sortExpr = resolveSortColumn(sort, { extra: { school_name: "school_name" } });
  const sortDir = dir === "ASC" ? "ASC" : "DESC";
  const [rows] = await pool.query(
    `SELECT l.*, s.name AS source_name, sv.name AS service_name, u.name AS assigned_name, cu.name AS created_by_name,
            (CASE WHEN l.company_id = ? THEN NULL ELSE co.name END) AS school_name
            ${inlineSelect}
     ${fromSql}
     LEFT JOIN users u ON u.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     ${whereSql}
     ORDER BY ${sortExpr} ${sortDir}
     LIMIT ? OFFSET ?`,
    [session.company_id, ...params, limit, offset]
  );
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, params);

  return { leads: rows, total, page: p, pageSize: size, schools: children };
}

/** Every lead id matching the current filters across every school + GVE
 * itself, no pagination (capped at a safety ceiling) — backs the
 * combined Leads page's "Select all N matching" for GVE, same role
 * listAllLeadIds (leads.js) plays for a single company's own Leads page.
 * Without this, "select all matching" on the combined view would
 * silently resolve through the single-company id-list instead and only
 * ever find GVE's own Direct Leads. Mirrors listAggregatedSchoolLeads's
 * own filter-building exactly, just ids only, no row data/pagination. */
export async function listAllAggregatedLeadIds(session, {
  schoolId = null, search = null, stage = null, priority = null, assignedTo = null, tag = null,
  sourceName = null, serviceName = null, createdFrom = null, createdTo = null,
  customFieldFilters = null,
} = {}) {
  if (!session.can_create_child_companies) {
    const e = new Error("Not authorized.");
    e.status = 403;
    throw e;
  }
  const children = await listChildCompaniesData(session.company_id);
  const childIds = children.map((c) => c.id);

  let ids;
  if (schoolId === "independent") ids = [session.company_id];
  else if (schoolId) {
    const requested = Number(schoolId);
    if (!childIds.includes(requested)) { const e = new Error("That company is not one of your schools."); e.status = 403; throw e; }
    ids = [requested];
  } else ids = [...childIds, session.company_id];
  if (ids.length === 0) return [];

  const where = [`l.company_id IN (?)`, `l.is_deleted = 0`];
  const params = [ids];
  if (stage) { where.push("l.stage = ?"); params.push(stage); }
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  if (assignedTo === "unassigned") where.push("l.assigned_to IS NULL");
  else if (assignedTo === "me") { where.push("l.assigned_to = ?"); params.push(session.id); }
  if (tag) { where.push("(l.tags = ? OR l.tags LIKE ? OR l.tags LIKE ? OR l.tags LIKE ?)"); params.push(tag, `${tag},%`, `%,${tag}`, `%,${tag},%`); }
  if (createdFrom) { where.push("l.created_at >= ?"); params.push(createdFrom); }
  if (createdTo) { where.push("l.created_at <= ?"); params.push(`${createdTo} 23:59:59`); }
  if (sourceName) { where.push("s.name = ?"); params.push(sourceName); }
  if (serviceName) { where.push("sv.name = ?"); params.push(serviceName); }
  if (customFieldFilters) {
    for (const [key, value] of Object.entries(customFieldFilters)) {
      if (!value) continue;
      where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id WHERE v.lead_id = l.id AND f.field_key = ? AND v.value LIKE ?)`);
      params.push(key, `%${value}%`);
    }
  }
  if (search) {
    where.push(`(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.lead_number LIKE ? OR co.name LIKE ?)`);
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await pool.query(
    `SELECT l.id FROM leads l
     JOIN lead_sources s ON s.id = l.lead_source_id
     JOIN services sv ON sv.id = l.service_id
     LEFT JOIN companies co ON co.id = l.company_id
     ${whereSql} LIMIT 10000`,
    params
  );
  return rows.map((r) => r.id);
}

// =====================================================================
// Project UDAAN Insights — Owner (GVE) side. Every function here mirrors
// its single-company counterpart in schoolAnalytics.js, scoped
// `company_id IN (ids)` via aggregatedCompanyIds instead of a single
// company — same convention every other getAggregated* function in this
// file already follows. GVE's own id is excluded from "school" breakdowns
// (it isn't a school) by using listChildCompaniesData's child list for
// per-school grouping, while still including GVE's own id in the raw
// `ids` passed to aggregatedCompanyIds-gated permission checks.
// =====================================================================

export async function getAggregatedStudentDemographics(session, filters = {}) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [ids, ...filterParams];

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM leads l WHERE ${whereSql}`, params);
  const [byClass] = await pool.query(`SELECT COALESCE(cfv_class.value,'Not Set') AS label, COUNT(*) AS count FROM leads l ${singleFieldJoin("class")} WHERE ${whereSql} GROUP BY COALESCE(cfv_class.value,'Not Set') ORDER BY label`, params);
  const [byStream] = await pool.query(`SELECT COALESCE(cfv_stream.value,'Not Set') AS label, COUNT(*) AS count FROM leads l ${singleFieldJoin("stream")} WHERE ${whereSql} GROUP BY COALESCE(cfv_stream.value,'Not Set') ORDER BY label`, params);
  const [bySchool] = await pool.query(
    `SELECT l.company_id AS companyId, co.name AS schoolName, COUNT(*) AS count
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id WHERE ${whereSql} GROUP BY l.company_id, co.name ORDER BY count DESC`,
    params
  );
  return { total, byClass, byStream, bySchool };
}

export async function getAggregatedAcademicProfiling(session, filters = {}) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [ids, ...filterParams];

  const [rows] = await pool.query(
    `SELECT l.company_id AS companyId, cfv_predicted_grade.value AS predictedGrade, cfv_previous_year_percentage.value AS previousYearPercentage
     FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")} WHERE ${whereSql}`,
    params
  );
  return {
    totalStudents: rows.length,
    byPredictedGrade: bucketStudentsByBand(rows, { extractLabel: (r) => r.predictedGrade }),
    byPreviousPercentage: bucketStudentsByBand(rows, { extractPercentage: (r) => r.previousYearPercentage }),
  };
}

export async function getAggregatedAcademicPerformanceComparison(session, filters = {}) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [ids, ...filterParams];

  function groupAndBand(rows, groupKey) {
    const groups = new Map();
    for (const row of rows) {
      const g = row[groupKey] || "Not Set";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(row);
    }
    return [...groups.entries()].map(([group, groupRows]) => ({ group, total: groupRows.length, bands: bucketStudentsByBand(groupRows, { extractLabel: (r) => r.predictedGrade }) }));
  }

  const [byClassRows] = await pool.query(`SELECT COALESCE(cfv_class.value,'Not Set') AS groupLabel, cfv_predicted_grade.value AS predictedGrade FROM leads l ${singleFieldJoin("class")} ${singleFieldJoin("predicted_grade")} WHERE ${whereSql}`, params);
  const [byStreamRows] = await pool.query(`SELECT COALESCE(cfv_stream.value,'Not Set') AS groupLabel, cfv_predicted_grade.value AS predictedGrade FROM leads l ${singleFieldJoin("stream")} ${singleFieldJoin("predicted_grade")} WHERE ${whereSql}`, params);
  const [bySchoolRows] = await pool.query(`SELECT COALESCE(co.name,'Direct') AS groupLabel, cfv_predicted_grade.value AS predictedGrade FROM leads l LEFT JOIN companies co ON co.id=l.company_id ${singleFieldJoin("predicted_grade")} WHERE ${whereSql}`, params);
  const [bySubjectRows] = await pool.query(
    `SELECT lsg.subject_name AS groupLabel, lsg.predicted_grade AS predictedGrade
     FROM lead_subject_grades lsg JOIN leads l ON l.id = lsg.lead_id
     WHERE lsg.company_id IN (?) AND lsg.is_active = 1 AND l.${NOT_DELETED} ${filterWhere.length ? "AND " + filterWhere.join(" AND ") : ""}`,
    [ids, ...filterParams]
  );

  return { byClass: groupAndBand(byClassRows, "groupLabel"), byStream: groupAndBand(byStreamRows, "groupLabel"), bySchool: groupAndBand(bySchoolRows, "groupLabel"), bySubject: groupAndBand(bySubjectRows, "groupLabel") };
}

/** "All 5 schools, absolute numbers and percentages" — composes the
 * school-wise breakdowns above with counsellor counts rather than
 * re-deriving the EAV joins a third time. */
export async function getSchoolComparison(session, filters = {}) {
  const children = await listChildCompaniesData(session.company_id);
  if (!children.length) return { schools: [], totals: { totalStudents: 0, counsellorCount: 0 } };
  const childIds = children.map((c) => c.id);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);

  const [studentCounts] = await pool.query(
    `SELECT l.company_id AS companyId, COUNT(*) AS total FROM leads l WHERE l.company_id IN (?) AND l.${NOT_DELETED} ${filterWhere.length ? "AND " + filterWhere.join(" AND ") : ""} GROUP BY l.company_id`,
    [childIds, ...filterParams]
  );
  const [counsellorCounts] = await pool.query(`SELECT company_id AS companyId, COUNT(*) AS cnt FROM users WHERE company_id IN (?) AND is_deleted=0 AND status='active' GROUP BY company_id`, [childIds]);
  const [gradeRows] = await pool.query(
    `SELECT l.company_id AS companyId, cfv_predicted_grade.value AS predictedGrade FROM leads l ${singleFieldJoin("predicted_grade")} WHERE l.company_id IN (?) AND l.${NOT_DELETED} ${filterWhere.length ? "AND " + filterWhere.join(" AND ") : ""}`,
    [childIds, ...filterParams]
  );

  const studentByCompany = new Map(studentCounts.map((r) => [r.companyId, r.total]));
  const counsellorByCompany = new Map(counsellorCounts.map((r) => [r.companyId, r.cnt]));
  const totalStudentsAll = studentCounts.reduce((sum, r) => sum + r.total, 0);

  const schools = children.map((c) => {
    const totalStudents = studentByCompany.get(c.id) || 0;
    const counsellorCount = counsellorByCompany.get(c.id) || 0;
    const gradeRowsForSchool = gradeRows.filter((r) => r.companyId === c.id);
    return {
      companyId: c.id,
      schoolName: c.name,
      totalStudents,
      totalStudentsPct: totalStudentsAll ? Math.round((totalStudents / totalStudentsAll) * 1000) / 10 : 0,
      counsellorCount,
      studentToCounsellorRatio: counsellorCount ? Math.round((totalStudents / counsellorCount) * 10) / 10 : null,
      bandDistribution: bucketStudentsByBand(gradeRowsForSchool, { extractLabel: (r) => r.predictedGrade }),
    };
  });

  return { schools, totals: { totalStudents: totalStudentsAll, counsellorCount: counsellorCounts.reduce((sum, r) => sum + r.cnt, 0) } };
}

export async function getAggregatedCounsellorAllocation(session, filters = {}) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const { sql: scopeSql, params: scopeParams } = schoolScopeSql(filters, "u");

  const [counsellorRows] = await pool.query(
    `SELECT u.id, u.name, u.company_id AS companyId, co.name AS schoolName
     FROM users u LEFT JOIN companies co ON co.id = u.company_id LEFT JOIN roles r ON r.id = u.role_id
     WHERE u.company_id IN (?) AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?)) ${scopeSql}`,
    [ids, NON_COUNSELLOR_ROLE_SLUGS, ...scopeParams]
  );
  const assignedWhereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, `l.assigned_to IS NOT NULL`, ...filterWhere].join(" AND ");
  const [countRows] = await pool.query(`SELECT l.assigned_to AS userId, COUNT(*) AS cnt FROM leads l WHERE ${assignedWhereSql} GROUP BY l.assigned_to`, [ids, ...filterParams]);
  const [classRows] = await pool.query(
    `SELECT l.assigned_to AS userId, COALESCE(cfv_class.value, 'Not Set') AS label, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("class")} WHERE ${assignedWhereSql}
     GROUP BY l.assigned_to, COALESCE(cfv_class.value, 'Not Set')`,
    [ids, ...filterParams]
  );
  const countByUser = new Map(countRows.map((r) => [r.userId, r.cnt]));
  const classByUser = new Map();
  for (const r of classRows) {
    if (!classByUser.has(r.userId)) classByUser.set(r.userId, []);
    classByUser.get(r.userId).push({ label: r.label, count: r.count });
  }

  const counsellors = counsellorRows
    .map((u) => ({ id: u.id, name: u.name, companyId: u.companyId, schoolName: u.schoolName, studentsAssigned: countByUser.get(u.id) || 0, byClass: classByUser.get(u.id) || [] }))
    .sort((a, b) => b.studentsAssigned - a.studentsAssigned);
  const totalStudents = counsellors.reduce((sum, c) => sum + c.studentsAssigned, 0);

  return { counsellors, counsellorCount: counsellors.length, totalStudents, studentToCounsellorRatio: counsellors.length ? Math.round((totalStudents / counsellors.length) * 10) / 10 : null };
}

export async function getAggregatedCounsellorPerformance(session, { counsellorId, schoolIds } = {}) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const extra = counsellorId ? "AND u.id = ?" : "";
  const { sql: scopeSql, params: scopeParams } = schoolScopeSql({ schoolIds }, "u");
  const params = [ids, ids, NON_COUNSELLOR_ROLE_SLUGS, ...scopeParams];
  if (counsellorId) params.push(counsellorId);

  const [counsellors] = await pool.query(
    `SELECT u.id, u.name, u.company_id AS companyId, co.name AS schoolName,
       COALESCE(SUM(f.status='Completed'), 0) AS sessionsCompleted,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at >= NOW()), 0) AS pendingSessions,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at < NOW()), 0) AS overdueSessions,
       COUNT(DISTINCT CASE WHEN f.status='Completed' THEN f.lead_id END) AS studentsCounselled
     FROM users u
     LEFT JOIN companies co ON co.id = u.company_id
     LEFT JOIN roles r ON r.id = u.role_id
     LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id IN (?)
     WHERE u.company_id IN (?) AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?)) ${scopeSql} ${extra}
     GROUP BY u.id, u.name, u.company_id, co.name ORDER BY sessionsCompleted DESC`,
    params
  );
  return { counsellors };
}

export async function getAggregatedWorkshopAttendanceSummary(session) {
  const children = await listChildCompaniesData(session.company_id);
  if (!children.length) return { bySchool: [], overall: { sessionCount: 0, invited: 0, studentsAttended: 0, parentsAttended: 0 } };
  const childIds = children.map((c) => c.id);

  const [rows] = await pool.query(
    `SELECT ws.company_id AS companyId, co.name AS schoolName,
       COUNT(DISTINCT ws.id) AS sessionCount,
       COUNT(wa.id) AS invited,
       COALESCE(SUM(wa.student_attended), 0) AS studentsAttended,
       COALESCE(SUM(wa.parent_attended), 0) AS parentsAttended
     FROM workshop_sessions ws
     LEFT JOIN companies co ON co.id = ws.company_id
     LEFT JOIN workshop_attendance wa ON wa.workshop_session_id = ws.id
     WHERE ws.company_id IN (?) AND ws.is_deleted = 0
     GROUP BY ws.company_id, co.name`,
    [childIds]
  );
  const overall = rows.reduce(
    (acc, r) => ({ sessionCount: acc.sessionCount + Number(r.sessionCount), invited: acc.invited + Number(r.invited), studentsAttended: acc.studentsAttended + Number(r.studentsAttended), parentsAttended: acc.parentsAttended + Number(r.parentsAttended) }),
    { sessionCount: 0, invited: 0, studentsAttended: 0, parentsAttended: 0 }
  );
  return { bySchool: rows, overall };
}

export async function getAggregatedProjectMilestoneProgress(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT pm.company_id AS companyId, co.name AS schoolName, pm.status, COUNT(*) AS count
     FROM project_milestones pm LEFT JOIN companies co ON co.id = pm.company_id
     WHERE pm.company_id IN (?) AND pm.is_deleted = 0
     GROUP BY pm.company_id, co.name, pm.status`,
    [ids]
  );
  const byCompany = new Map();
  for (const r of rows) {
    if (!byCompany.has(r.companyId)) byCompany.set(r.companyId, { companyId: r.companyId, schoolName: r.schoolName, total: 0, pending: 0, inProgress: 0, completed: 0, delayed: 0 });
    const entry = byCompany.get(r.companyId);
    entry.total += r.count;
    if (r.status === "Pending") entry.pending = r.count;
    else if (r.status === "In Progress") entry.inProgress = r.count;
    else if (r.status === "Completed") entry.completed = r.count;
    else if (r.status === "Delayed") entry.delayed = r.count;
  }
  const schools = [...byCompany.values()].map((s) => ({ ...s, completionPct: s.total ? Math.round((s.completed / s.total) * 1000) / 10 : 0 }));
  return { schools };
}

/** GVE's own /workspace/counselling page has no groups of its own (every
 * group belongs to a school's company_id) — without this, GVE would see
 * an empty page there instead of a combined view across every school, the
 * same gap Leads/Insights already solved via this exact aggregation
 * pattern. Read-only: opening a specific group still peeks into that
 * school first (see openPathAcrossCompanies), rather than creating a
 * parallel GVE-side write path. */
export async function getAggregatedCounsellingGroups(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT g.id, g.company_id AS companyId, co.name AS schoolName, g.theme, g.stage_name AS stageName, g.sequence_number, g.display_name, g.created_at,
            (SELECT COUNT(*) FROM counselling_group_members m WHERE m.group_id = g.id) AS memberCount,
            (SELECT COUNT(*) FROM counselling_sessions s WHERE s.group_id = g.id AND s.status = 'completed') AS completedSessions
     FROM counselling_groups g LEFT JOIN companies co ON co.id = g.company_id
     WHERE g.company_id IN (?) AND g.is_deleted = 0 ORDER BY g.created_at DESC`,
    [ids]
  );
  return rows;
}

/** "Kitne bacche counselling me honge" — a headline total GVE can trust:
 * distinct students across every school's Micro Groups (a student counted
 * once even if, in principle, they ended up in more than one), plus the
 * group count the per-group list below it already shows individually. */
export async function getAggregatedCounsellingStats(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [[{ totalStudents }]] = await pool.query(
    `SELECT COUNT(DISTINCT m.lead_id) AS totalStudents
     FROM counselling_group_members m JOIN counselling_groups g ON g.id = m.group_id
     WHERE g.company_id IN (?) AND g.is_deleted = 0`,
    [ids]
  );
  const [[{ totalGroups }]] = await pool.query(
    `SELECT COUNT(*) AS totalGroups FROM counselling_groups WHERE company_id IN (?) AND is_deleted = 0`,
    [ids]
  );
  return { totalStudents, totalGroups };
}

/**
 * Every camera-verified photo/clip captured across every school's
 * counselling sessions AND Introductory Workshops, in one combined list —
 * this is the "folder" GVE couldn't find anywhere before. `companyIds`
 * narrows to a multi-select subset of schools when given, otherwise every
 * school GVE owns. counselling_session_media fans out one row per
 * attendee (so a Micro-Group capture shares one file_url across many
 * rows) — grouped by file_url here so the same physical photo/clip shows
 * once, not once per student in the room.
 */
export async function getAggregatedSessionMedia(session, { companyIds = null } = {}) {
  const allowedIds = await aggregatedSchoolCompanyIds(session);
  const ids = companyIds?.length ? companyIds.filter((id) => allowedIds.includes(id)) : allowedIds;
  if (!ids.length) return [];

  const [counsellingRows] = await pool.query(
    `SELECT MIN(m.id) AS id, m.company_id AS companyId, co.name AS schoolName, m.session_id AS sessionId,
            s.session_type AS sessionType, COALESCE(g.display_name, l.name) AS subjectLabel,
            m.media_type AS mediaType, m.file_url AS fileUrl, m.captured_at AS capturedAt
     FROM counselling_session_media m
     JOIN counselling_sessions s ON s.id = m.session_id
     LEFT JOIN counselling_groups g ON g.id = s.group_id
     LEFT JOIN leads l ON l.id = s.lead_id
     JOIN companies co ON co.id = m.company_id
     WHERE m.company_id IN (?)
     GROUP BY m.file_url, m.company_id, m.session_id, s.session_type, g.display_name, l.name, m.media_type, m.captured_at
     ORDER BY m.captured_at DESC LIMIT 200`,
    [ids]
  );

  const [workshopRows] = await pool.query(
    `SELECT wm.id, wm.company_id AS companyId, co.name AS schoolName, wm.workshop_session_id AS sessionId,
            'introductory' AS sessionType, ws.title AS subjectLabel,
            wm.media_type AS mediaType, wm.file_url AS fileUrl, wm.captured_at AS capturedAt
     FROM workshop_session_media wm
     JOIN workshop_sessions ws ON ws.id = wm.workshop_session_id
     JOIN companies co ON co.id = wm.company_id
     WHERE wm.company_id IN (?)
     ORDER BY wm.captured_at DESC LIMIT 200`,
    [ids]
  );

  const combined = [...counsellingRows, ...workshopRows].sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)).slice(0, 300);
  const items = [];
  for (const r of combined) {
    items.push({
      id: `${r.sessionType}:${r.id}`, schoolName: r.schoolName, sessionType: r.sessionType, subjectLabel: r.subjectLabel,
      mediaType: r.mediaType, capturedAt: r.capturedAt, url: await getFileUrl(r.fileUrl, 600, "inline"),
    });
  }
  return items;
}

/**
 * Full (un-LIMITed) set of every captured photo/video across both media
 * tables, for the "download everything as a ZIP" export — grouped by
 * file_url the same way getAggregatedSessionMedia is, so a Micro-Group
 * capture's fanned-out per-attendee rows still produce one file in the
 * archive, not one copy per student in the room.
 */
export async function listAllSessionMediaForExport(session, { companyIds = null } = {}) {
  const allowedIds = await aggregatedSchoolCompanyIds(session);
  const ids = companyIds?.length ? companyIds.filter((id) => allowedIds.includes(id)) : allowedIds;
  if (!ids.length) return [];

  // sessionLabel groups the ZIP one level further than just School/Day —
  // each session (a Micro Group's own run, or one individual's own
  // session) gets its own subfolder, so two sessions captured on the same
  // day never get their photos/clips mixed into one pile.
  const [counsellingRows] = await pool.query(
    `SELECT co.name AS schoolName, m.file_url AS fileUrl, m.captured_at AS capturedAt, m.session_id AS sessionId,
            COALESCE(cg.display_name, CONCAT('Individual - ', l.name)) AS sessionLabel
     FROM counselling_session_media m
     JOIN companies co ON co.id = m.company_id
     JOIN counselling_sessions cs ON cs.id = m.session_id
     LEFT JOIN counselling_groups cg ON cg.id = cs.group_id
     LEFT JOIN leads l ON l.id = cs.lead_id
     WHERE m.company_id IN (?)
     GROUP BY m.file_url, co.name, m.captured_at, m.session_id, sessionLabel`,
    [ids]
  );
  const [workshopRows] = await pool.query(
    `SELECT co.name AS schoolName, wm.file_url AS fileUrl, wm.captured_at AS capturedAt, wm.workshop_session_id AS sessionId,
            ws.title AS sessionLabel
     FROM workshop_session_media wm
     JOIN companies co ON co.id = wm.company_id
     JOIN workshop_sessions ws ON ws.id = wm.workshop_session_id
     WHERE wm.company_id IN (?)`,
    [ids]
  );
  return [...counsellingRows, ...workshopRows];
}

/**
 * Project UDAAN "Career Choices" report — every school student's intake
 * career_choice_1/2/3 + preferred_study_location (Phase 0 custom fields),
 * for the Excel download next to Session Media on GVE's Counselling page.
 * Schools only (see aggregatedSchoolCompanyIds) — GVE's own direct leads
 * never went through this intake.
 */
export async function getAggregatedCareerChoicesReport(session, { companyIds = null } = {}) {
  const allowedIds = await aggregatedSchoolCompanyIds(session);
  const ids = companyIds?.length ? companyIds.filter((id) => allowedIds.includes(id)) : allowedIds;
  if (!ids.length) return [];

  const [rows] = await pool.query(
    `SELECT l.id, co.name AS schoolName, l.name AS studentName,
            cfv_class.value AS class_, cfv_stream.value AS stream,
            cfv_career_choice_1.value AS career1, cfv_career_choice_2.value AS career2, cfv_career_choice_3.value AS career3,
            cfv_preferred_study_location.value AS preferredLocation,
            cfv_predicted_grade.value AS predictedGrade
     FROM leads l
     JOIN companies co ON co.id = l.company_id
     ${singleFieldJoin("class")}
     ${singleFieldJoin("stream")}
     ${singleFieldJoin("career_choice_1")}
     ${singleFieldJoin("career_choice_2")}
     ${singleFieldJoin("career_choice_3")}
     ${singleFieldJoin("preferred_study_location")}
     ${singleFieldJoin("predicted_grade")}
     WHERE l.company_id IN (?) AND l.${NOT_DELETED}
     ORDER BY co.name, l.name`,
    [ids]
  );
  return rows;
}

/**
 * GVE-only delete for the combined Session Media browser above. The media
 * row belongs to a SCHOOL's own company_id, not GVE's (session.company_id
 * here is GVE itself) — deleteSessionMediaCapture/deleteWorkshopMediaItem
 * can't be reused as-is since both scope their WHERE to the acting
 * session's own company_id. compositeId is the "sessionType:rawId" shape
 * getAggregatedSessionMedia hands back (rawId is MIN(m.id) for a
 * counselling capture's fanned-out attendee rows, or the row id directly
 * for a workshop capture).
 */
export async function deleteAggregatedSessionMedia(session, compositeId) {
  const ids = await aggregatedSchoolCompanyIds(session); // throws 403 if this account isn't GVE
  const [sessionType, rawId] = String(compositeId).split(":");
  const mediaId = Number(rawId);
  if (!mediaId) { const e = new Error("Invalid media id."); e.status = 400; throw e; }

  if (sessionType === "introductory") {
    const [[row]] = await pool.query(`SELECT file_url FROM workshop_session_media WHERE id = ? AND company_id IN (?)`, [mediaId, ids]);
    if (!row) { const e = new Error("Media not found."); e.status = 404; throw e; }
    await pool.query(`DELETE FROM workshop_session_media WHERE id = ?`, [mediaId]);
    deleteFile(row.file_url).catch((err) => console.error("Workshop media delete failed:", err.message));
  } else {
    const [[row]] = await pool.query(`SELECT session_id, file_url, company_id FROM counselling_session_media WHERE id = ? AND company_id IN (?)`, [mediaId, ids]);
    if (!row) { const e = new Error("Media not found."); e.status = 404; throw e; }
    await pool.query(`DELETE FROM counselling_session_media WHERE session_id = ? AND file_url = ? AND company_id = ?`, [row.session_id, row.file_url, row.company_id]);
    deleteFile(row.file_url).catch((err) => console.error("Session media delete failed:", err.message));
  }
}

/**
 * The "Admin Side Dashboard" hierarchical browser: every school's sessions
 * for one workshop type (introductory or micro_group), flat rows the UI
 * groups and collapses per school itself. Session Stage is deliberately
 * just Exit/Complete (collapsing Micro-Group's in-progress vs
 * exited-awaiting-careers distinction into one "Exit" bucket) to match
 * what this view is meant to show at a glance.
 */
export async function getAggregatedSessionOverview(session, workshopType) {
  const ids = await aggregatedSchoolCompanyIds(session);
  if (workshopType === "introductory") {
    const [rows] = await pool.query(
      `SELECT ws.id, ws.company_id AS companyId, co.name AS schoolName, ws.title AS subjectLabel,
              ws.scheduled_at AS startedAt, ws.completed_at AS completedAt,
              TIMESTAMPDIFF(MINUTE, ws.scheduled_at, ws.completed_at) AS durationMinutes,
              (SELECT COUNT(*) FROM workshop_attendance wa WHERE wa.workshop_session_id = ws.id AND wa.student_attended = 1) AS presentCount,
              (SELECT COUNT(*) FROM workshop_attendance wa WHERE wa.workshop_session_id = ws.id) AS totalCount
       FROM workshop_sessions ws JOIN companies co ON co.id = ws.company_id
       WHERE ws.company_id IN (?) AND ws.is_deleted = 0
       ORDER BY co.name ASC, ws.scheduled_at DESC`,
      [ids]
    );
    return rows;
  }
  // "individual" sessions have no group — fall back to the student's own
  // name so the overview row still reads sensibly, matching how GVE
  // already sees Micro-Group and Introductory sessions here.
  const [rows] = await pool.query(
    `SELECT s.id, s.company_id AS companyId, co.name AS schoolName, COALESCE(g.display_name, l.name) AS subjectLabel,
            s.started_at AS startedAt, s.completed_at AS completedAt,
            TIMESTAMPDIFF(MINUTE, s.started_at, COALESCE(s.completed_at, s.capture_ended_at)) AS durationMinutes,
            (SELECT COUNT(*) FROM counselling_session_attendance a WHERE a.session_id = s.id AND a.attended = 1) AS presentCount,
            (SELECT COUNT(*) FROM counselling_session_attendance a WHERE a.session_id = s.id) AS totalCount
     FROM counselling_sessions s JOIN companies co ON co.id = s.company_id
     LEFT JOIN counselling_groups g ON g.id = s.group_id
     LEFT JOIN leads l ON l.id = s.lead_id
     WHERE s.company_id IN (?) AND s.session_type = ?
     ORDER BY co.name ASC, s.started_at DESC`,
    [ids, workshopType === "individual" ? "individual" : "micro_group"]
  );
  return rows;
}

export async function getAggregatedProjectUdaanStats(session, filters = {}) {
  // Schools only — GVE's own direct leads were never part of Project UDAAN's
  // outcome tracking (see aggregatedSchoolCompanyIds for the full story).
  const ids = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [ids, ...filterParams];

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM leads l WHERE ${whereSql}`, params);

  const [byOutcome] = await pool.query(
    `SELECT COALESCE(cfv_final_outcome.value, '${NOT_RECORDED_LABEL}') AS label, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("final_outcome")} WHERE ${whereSql}
     GROUP BY COALESCE(cfv_final_outcome.value, '${NOT_RECORDED_LABEL}') ORDER BY label`,
    params
  );
  const joined = byOutcome.find((r) => r.label === JOINED_LABEL)?.count || 0;
  const recorded = byOutcome.filter((r) => r.label !== NOT_RECORDED_LABEL).reduce((s, r) => s + r.count, 0);
  const joinedPct = recorded > 0 ? Math.round((joined / recorded) * 1000) / 10 : null;

  const [genderRows] = await pool.query(
    `SELECT COALESCE(l.gender, 'Not Set') AS groupLabel, COALESCE(cfv_final_outcome.value, '${NOT_RECORDED_LABEL}') AS outcome, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("final_outcome")} WHERE ${whereSql} GROUP BY groupLabel, outcome`,
    params
  );
  const [streamRows] = await pool.query(
    `SELECT COALESCE(cfv_stream.value, 'Not Set') AS groupLabel, COALESCE(cfv_final_outcome.value, '${NOT_RECORDED_LABEL}') AS outcome, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("stream")} ${singleFieldJoin("final_outcome")} WHERE ${whereSql} GROUP BY groupLabel, outcome`,
    params
  );
  const [schoolRows] = await pool.query(
    `SELECT l.company_id AS companyId, co.name AS groupLabel, COALESCE(cfv_final_outcome.value, '${NOT_RECORDED_LABEL}') AS outcome, COUNT(*) AS count
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id ${singleFieldJoin("final_outcome")} WHERE ${whereSql} GROUP BY l.company_id, co.name, outcome`,
    params
  );
  const careerComparisonsGenerated = await getCareerComparisonsGeneratedCount(ids);

  return {
    total, joined, recorded, joinedPct, byOutcome, careerComparisonsGenerated,
    byGender: summarizeOutcomeRows(genderRows, "groupLabel"),
    byStream: summarizeOutcomeRows(streamRows, "groupLabel"),
    bySchool: summarizeOutcomeRows(schoolRows, "groupLabel"),
  };
}

export async function getAggregatedProjectImpactSummary(session, filters = {}) {
  const schoolIds = await aggregatedSchoolCompanyIds(session);
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id IN (?)`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");

  const [stageFunnel, academicProfiling, workshopSummary, milestoneProgress] = await Promise.all([
    pool.query(`SELECT l.stage, COUNT(*) AS count FROM leads l WHERE ${whereSql} GROUP BY l.stage`, [schoolIds, ...filterParams]).then(([r]) => r),
    getAggregatedAcademicProfiling(session, filters),
    getAggregatedWorkshopAttendanceSummary(session),
    getAggregatedProjectMilestoneProgress(session),
  ]);

  const milestoneTotals = milestoneProgress.schools.reduce((acc, s) => ({ total: acc.total + s.total, completed: acc.completed + s.completed }), { total: 0, completed: 0 });
  // Derived from stageFunnel's OWN rows, never academicProfiling's total —
  // that query scopes by aggregatedCompanyIds (includes GVE's own direct
  // leads), which would silently disagree with a schools-only stageFunnel
  // and reintroduce the same kind of mismatch described above.
  const stageFunnelTotal = stageFunnel.reduce((s, r) => s + Number(r.count), 0);

  return {
    stageFunnel: toCumulativeStageFunnel(stageFunnel, stageFunnelTotal),
    totalStudents: stageFunnelTotal,
    workshopAttendanceRate: workshopSummary.overall.invited ? Math.round((workshopSummary.overall.studentsAttended / workshopSummary.overall.invited) * 1000) / 10 : 0,
    parentAttendanceRate: workshopSummary.overall.invited ? Math.round((workshopSummary.overall.parentsAttended / workshopSummary.overall.invited) * 1000) / 10 : 0,
    milestoneCompletionPct: milestoneTotals.total ? Math.round((milestoneTotals.completed / milestoneTotals.total) * 1000) / 10 : 0,
  };
}

// These three alerts are all Project-UDAAN-student-specific — scoped to
// schools only (never GVE's own direct leads/staff), same reasoning as
// aggregatedSchoolCompanyIds above.
export async function getAggregatedMissingAcademicDataAlert(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT l.company_id AS companyId, co.name AS schoolName, COUNT(*) AS count
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id
     ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")}
     WHERE l.company_id IN (?) AND l.${NOT_DELETED} AND (
       cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
       cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '' OR
       EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = ''))
     )
     GROUP BY l.company_id, co.name`,
    [ids]
  );
  return { bySchool: rows, count: rows.reduce((sum, r) => sum + r.count, 0) };
}

/** Same scope/condition as getAggregatedMissingAcademicDataAlert, but the
 * actual students, each tagged with its school for the drill-down modal. */
export async function getAggregatedMissingAcademicDataLeads(session, { schoolIds } = {}) {
  const ids = schoolIds?.length ? schoolIds : await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.phone, l.company_id AS companyId, co.name AS schoolName,
       (cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '') AS missingPredictedGrade,
       (cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '') AS missingPreviousPct,
       EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = '')) AS missingSubjectGrade
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id
     ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")}
     WHERE l.company_id IN (?) AND l.${NOT_DELETED} AND (
       cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
       cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '' OR
       EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = ''))
     )
     ORDER BY co.name ASC, l.name ASC`,
    [ids]
  );
  return rows;
}

export async function getAggregatedFollowupAlertsByCounsellor(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [counsellors] = await pool.query(
    `SELECT u.id, u.name, u.company_id AS companyId, co.name AS schoolName,
       COALESCE(SUM(f.status='Scheduled'), 0) AS pendingCount,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at < NOW()), 0) AS overdueCount
     FROM users u
     LEFT JOIN companies co ON co.id = u.company_id
     LEFT JOIN roles r ON r.id = u.role_id
     LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id IN (?)
     WHERE u.company_id IN (?) AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?))
     GROUP BY u.id, u.name, u.company_id, co.name
     HAVING pendingCount > 0
     ORDER BY overdueCount DESC`,
    [ids, ids, NON_COUNSELLOR_ROLE_SLUGS]
  );
  const totals = counsellors.reduce((acc, c) => ({ pending: acc.pending + Number(c.pendingCount), overdue: acc.overdue + Number(c.overdueCount) }), { pending: 0, overdue: 0 });
  return { counsellors, ...totals };
}

/** Concrete pending/overdue follow-up rows behind
 * getAggregatedFollowupAlertsByCounsellor's totals, each tagged with its
 * school and the counsellor who logged it. */
export async function getAggregatedFollowupAlertLeads(session, { type, schoolIds } = {}) {
  const ids = schoolIds?.length ? schoolIds : await aggregatedSchoolCompanyIds(session);
  const overdueOnly = type === "overdue";
  const [rows] = await pool.query(
    `SELECT f.id, f.lead_id AS leadId, l.name AS leadName, l.company_id AS companyId, co.name AS schoolName,
       f.type, f.scheduled_at AS scheduledAt, u.id AS counsellorId, u.name AS counsellorName
     FROM lead_followups f
     JOIN leads l ON l.id = f.lead_id
     LEFT JOIN companies co ON co.id = l.company_id
     LEFT JOIN users u ON u.id = f.created_by
     WHERE f.company_id IN (?) AND f.status = 'Scheduled' ${overdueOnly ? "AND f.scheduled_at < NOW()" : ""}
     ORDER BY f.scheduled_at ASC`,
    [ids]
  );
  return rows;
}

export async function getAggregatedIncompleteCareerPlansAlert(session) {
  const ids = await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT l.company_id AS companyId, co.name AS schoolName, COUNT(*) AS count
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id
     ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("stream")}
     WHERE l.company_id IN (?) AND l.${NOT_DELETED} AND (
       cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
       cfv_stream.value IS NULL OR cfv_stream.value = '' OR
       NOT EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id)
     )
     GROUP BY l.company_id, co.name`,
    [ids]
  );
  return { bySchool: rows, count: rows.reduce((sum, r) => sum + r.count, 0) };
}

/** Same scope/condition as getAggregatedIncompleteCareerPlansAlert, but the
 * actual students, each tagged with its school for the drill-down modal. */
export async function getAggregatedIncompleteCareerPlansLeads(session, { schoolIds } = {}) {
  const ids = schoolIds?.length ? schoolIds : await aggregatedSchoolCompanyIds(session);
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.phone, l.company_id AS companyId, co.name AS schoolName,
       (cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '') AS missingPredictedGrade,
       (cfv_stream.value IS NULL OR cfv_stream.value = '') AS missingStream,
       NOT EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id) AS neverAttendedWorkshop
     FROM leads l LEFT JOIN companies co ON co.id = l.company_id
     ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("stream")}
     WHERE l.company_id IN (?) AND l.${NOT_DELETED} AND (
       cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
       cfv_stream.value IS NULL OR cfv_stream.value = '' OR
       NOT EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id)
     )
     ORDER BY co.name ASC, l.name ASC`,
    [ids]
  );
  return rows;
}

// ---------------------------------------------------------------------
// Owner-authored Project Milestones — "apply to all schools at once",
// exact mirror of renamePipelineStageForAllSchools/
// addPipelineStageAtStartForAllSchools (see those for the established
// per-school error-collection convention).
// ---------------------------------------------------------------------

export async function createProjectMilestoneForAllSchools(session, { title, description, dueDate }, actorId) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }
  const children = await listChildCompaniesData(session.company_id);
  const templateKey = `milestone-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const errors = [];
  for (const child of children) {
    try {
      const [[{ maxOrder }]] = await pool.query(`SELECT COALESCE(MAX(display_order), -1) AS maxOrder FROM project_milestones WHERE company_id=?`, [child.id]);
      await pool.query(
        `INSERT INTO project_milestones (company_id, template_key, title, description, due_date, display_order, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?)`,
        [child.id, templateKey, trimmedTitle, description || null, dueDate || null, Number(maxOrder) + 1, actorId, actorId]
      );
    } catch (err) { errors.push({ companyId: child.id, name: child.name, message: err.message }); }
  }
  return { templateKey, errors };
}

export async function updateProjectMilestoneTemplateForAllSchools(session, templateKey, { title, description, dueDate }, actorId) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const ids = await aggregatedSchoolCompanyIds(session);
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }
  await pool.query(
    `UPDATE project_milestones SET title=?, description=?, due_date=?, updated_by=? WHERE template_key=? AND company_id IN (?)`,
    [trimmedTitle, description || null, dueDate || null, actorId, templateKey, ids]
  );
}

export async function deleteProjectMilestoneTemplateForAllSchools(session, templateKey, actorId) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const ids = await aggregatedSchoolCompanyIds(session);
  await pool.query(`UPDATE project_milestones SET is_deleted=1, updated_by=? WHERE template_key=? AND company_id IN (?)`, [actorId, templateKey, ids]);
}

/** Representative-school read (same assumption as getUniformPipelineStages)
 * for the Settings > Schools milestones-authoring UI's own list — every
 * school's own template-sourced milestones are identical until a school's
 * own Principal edits their row's status, which this read never shows
 * (status itself is intentionally per-school, read via each school's own
 * listProjectMilestones instead). */
export async function getUniformProjectMilestones(session) {
  if (!session.can_create_child_companies) { const e = new Error("Not authorized."); e.status = 403; throw e; }
  const children = await listChildCompaniesData(session.company_id);
  if (!children.length) return [];
  const [rows] = await pool.query(
    `SELECT id, template_key, title, description, due_date FROM project_milestones WHERE company_id=? AND is_deleted=0 ORDER BY display_order ASC, id ASC`,
    [children[0].id]
  );
  return rows;
}

// ---------------------------------------------------------------------
// Daily Summary / Monthly MSR — Owner (combined, or one-or-more schools
// via schoolIds) counterparts of periodicReports.js. Live-calculated,
// same date/month SQL shape as the single-company versions, just IN
// (ids) instead of a single company_id, with schoolIds narrowing
// additively (an invalid/unauthorized id safely yields zero rows,
// never a security hole — same reasoning buildAnalyticsFilterSql's
// schoolIds documents).
// ---------------------------------------------------------------------

export async function getAggregatedDailySummaryReport(session, { date, schoolIds } = {}) {
  // Schools only — every metric here (new students, sessions, workshops,
  // milestones, academic data) is Project UDAAN's own counselling-pipeline
  // activity, never GVE's own direct-leads sales pipeline.
  const ids = await aggregatedSchoolCompanyIds(session);
  const { expr, param, isToday } = resolveDateFilter(date);
  const scopeSql = schoolIds?.length ? "AND x.company_id IN (?)" : "";
  const scopeParam = schoolIds?.length ? [schoolIds] : [];
  const p = (...extra) => (param !== null ? [...extra, param, ...scopeParam] : [...extra, ...scopeParam]);

  const [
    [[{ newStudents }]],
    [[{ sessionsCompleted }]],
    [[{ sessionsScheduled }]],
    [[{ workshopsHeld }]],
    [[attendance]],
    [[{ milestonesCompleted }]],
    [[{ academicDataUpdates }]],
  ] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS newStudents FROM leads x WHERE x.company_id IN (?) AND x.${NOT_DELETED} AND DATE(x.created_at) = ${expr} ${scopeSql}`, p(ids)),
    pool.query(`SELECT COUNT(*) AS sessionsCompleted FROM lead_followups x WHERE x.company_id IN (?) AND x.status = 'Completed' AND DATE(COALESCE(x.completed_at, x.scheduled_at)) = ${expr} ${scopeSql}`, p(ids)),
    pool.query(`SELECT COUNT(*) AS sessionsScheduled FROM lead_followups x WHERE x.company_id IN (?) AND DATE(x.scheduled_at) = ${expr} ${scopeSql}`, p(ids)),
    pool.query(`SELECT COUNT(*) AS workshopsHeld FROM workshop_sessions x WHERE x.company_id IN (?) AND x.is_deleted = 0 AND DATE(x.scheduled_at) = ${expr} ${scopeSql}`, p(ids)),
    pool.query(
      `SELECT COUNT(*) AS invited, COALESCE(SUM(x.student_attended), 0) AS studentsAttended, COALESCE(SUM(x.parent_attended), 0) AS parentsAttended
       FROM workshop_attendance x WHERE x.company_id IN (?) AND DATE(x.recorded_at) = ${expr} ${scopeSql}`,
      p(ids)
    ),
    pool.query(`SELECT COUNT(*) AS milestonesCompleted FROM project_milestones x WHERE x.company_id IN (?) AND x.is_deleted = 0 AND DATE(x.completed_at) = ${expr} ${scopeSql}`, p(ids)),
    pool.query(
      `SELECT COUNT(DISTINCT lead_id) AS academicDataUpdates FROM (
         SELECT v.lead_id, f.company_id FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id
           WHERE f.company_id IN (?) AND f.field_key IN ('predicted_grade', 'previous_year_percentage') AND DATE(v.updated_at) = ${expr}
         UNION
         SELECT lsg.lead_id, lsg.company_id FROM lead_subject_grades lsg WHERE lsg.company_id IN (?) AND DATE(lsg.updated_at) = ${expr}
       ) x WHERE 1=1 ${scopeSql}`,
      param !== null ? [ids, param, ids, param, ...scopeParam] : [ids, ids, ...scopeParam]
    ),
  ]);

  const alerts = isToday
    ? await (async () => {
        const [missingAcademicAlert, followupAlerts, incompleteCareerPlansAlert] = await Promise.all([
          getAggregatedMissingAcademicDataAlert(session),
          getAggregatedFollowupAlertsByCounsellor(session),
          getAggregatedIncompleteCareerPlansAlert(session),
        ]);
        if (!schoolIds?.length) return { missingAcademicCount: missingAcademicAlert.count, followupAlerts, incompleteCareerPlansCount: incompleteCareerPlansAlert.count };
        // Narrow each whole-aggregate alert down to just the selected school(s).
        const schoolIdStrs = schoolIds.map(String);
        const missingForSchool = missingAcademicAlert.bySchool.filter((r) => schoolIdStrs.includes(String(r.companyId)));
        const careerForSchool = incompleteCareerPlansAlert.bySchool.filter((r) => schoolIdStrs.includes(String(r.companyId)));
        const counsellorsForSchool = followupAlerts.counsellors.filter((c) => schoolIdStrs.includes(String(c.companyId)));
        const scopedFollowupTotals = counsellorsForSchool.reduce((acc, c) => ({ pending: acc.pending + Number(c.pendingCount), overdue: acc.overdue + Number(c.overdueCount) }), { pending: 0, overdue: 0 });
        return {
          missingAcademicCount: missingForSchool.reduce((sum, r) => sum + r.count, 0),
          followupAlerts: { counsellors: counsellorsForSchool, ...scopedFollowupTotals },
          incompleteCareerPlansCount: careerForSchool.reduce((sum, r) => sum + r.count, 0),
        };
      })()
    : null;

  return {
    date: isToday ? new Date().toISOString().slice(0, 10) : date,
    isToday,
    newStudents, sessionsCompleted, sessionsScheduled, workshopsHeld, milestonesCompleted, academicDataUpdates,
    workshopAttendance: attendance,
    alerts,
  };
}

export async function getAggregatedMonthlyMsrReport(session, { year, month, schoolIds } = {}) {
  // Schools only — every metric in this report (new students, sessions,
  // workshops, milestones, academic data, counselling-stage progress) is
  // Project UDAAN's own counselling-pipeline activity, never GVE's own
  // direct-leads sales pipeline (see aggregatedSchoolCompanyIds for the
  // full "Results Recorded: -3" story this was discovered from).
  const ids = await aggregatedSchoolCompanyIds(session);
  const now = new Date();
  const y = Number(year) || now.getFullYear();
  const m = Number(month) || now.getMonth() + 1;
  const scopeSql = schoolIds?.length ? "AND x.company_id IN (?)" : "";
  const scopeParam = schoolIds?.length ? [schoolIds] : [];

  const [
    [[{ newStudents }]],
    [[{ sessionsCompleted }]],
    [[{ sessionsScheduled }]],
    [[workshops]],
    [[{ milestonesCompleted }]],
    [[{ academicDataUpdates }]],
    [counsellors],
    academicProfiling, counsellorAllocation, milestoneProgress, counsellingProgress,
  ] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS newStudents FROM leads x WHERE x.company_id IN (?) AND x.${NOT_DELETED} AND YEAR(x.created_at) = ? AND MONTH(x.created_at) = ? ${scopeSql}`, [ids, y, m, ...scopeParam]),
    pool.query(`SELECT COUNT(*) AS sessionsCompleted FROM lead_followups x WHERE x.company_id IN (?) AND x.status = 'Completed' AND YEAR(COALESCE(x.completed_at, x.scheduled_at)) = ? AND MONTH(COALESCE(x.completed_at, x.scheduled_at)) = ? ${scopeSql}`, [ids, y, m, ...scopeParam]),
    pool.query(`SELECT COUNT(*) AS sessionsScheduled FROM lead_followups x WHERE x.company_id IN (?) AND YEAR(x.scheduled_at) = ? AND MONTH(x.scheduled_at) = ? ${scopeSql}`, [ids, y, m, ...scopeParam]),
    pool.query(
      `SELECT COUNT(DISTINCT ws.id) AS sessionCount, COUNT(wa.id) AS invited,
         COALESCE(SUM(wa.student_attended), 0) AS studentsAttended, COALESCE(SUM(wa.parent_attended), 0) AS parentsAttended
       FROM workshop_sessions ws LEFT JOIN workshop_attendance wa ON wa.workshop_session_id = ws.id
       WHERE ws.company_id IN (?) AND ws.is_deleted = 0 AND YEAR(ws.scheduled_at) = ? AND MONTH(ws.scheduled_at) = ? ${schoolIds?.length ? "AND ws.company_id IN (?)" : ""}`,
      [ids, y, m, ...scopeParam]
    ),
    pool.query(`SELECT COUNT(*) AS milestonesCompleted FROM project_milestones x WHERE x.company_id IN (?) AND x.is_deleted = 0 AND YEAR(x.completed_at) = ? AND MONTH(x.completed_at) = ? ${scopeSql}`, [ids, y, m, ...scopeParam]),
    pool.query(
      `SELECT COUNT(DISTINCT lead_id) AS academicDataUpdates FROM (
         SELECT v.lead_id, f.company_id FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id
           WHERE f.company_id IN (?) AND f.field_key IN ('predicted_grade', 'previous_year_percentage') AND YEAR(v.updated_at) = ? AND MONTH(v.updated_at) = ?
         UNION
         SELECT lsg.lead_id, lsg.company_id FROM lead_subject_grades lsg WHERE lsg.company_id IN (?) AND YEAR(lsg.updated_at) = ? AND MONTH(lsg.updated_at) = ?
       ) x WHERE 1=1 ${scopeSql}`,
      [ids, y, m, ids, y, m, ...scopeParam]
    ),
    pool.query(
      `SELECT u.id, u.name, u.company_id AS companyId, co.name AS schoolName,
         COALESCE(SUM(f.status = 'Completed' AND YEAR(COALESCE(f.completed_at, f.scheduled_at)) = ? AND MONTH(COALESCE(f.completed_at, f.scheduled_at)) = ?), 0) AS sessionsCompleted
       FROM users u LEFT JOIN companies co ON co.id = u.company_id
       LEFT JOIN roles r ON r.id = u.role_id
       LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id IN (?)
       WHERE u.company_id IN (?) AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?)) ${schoolIds?.length ? "AND u.company_id IN (?)" : ""}
       GROUP BY u.id, u.name, u.company_id, co.name ORDER BY sessionsCompleted DESC`,
      [y, m, ids, ids, NON_COUNSELLOR_ROLE_SLUGS, ...scopeParam]
    ),
    getAggregatedAcademicProfiling(session, schoolIds?.length ? { schoolIds } : {}),
    getAggregatedCounsellorAllocation(session, schoolIds?.length ? { schoolIds } : {}),
    getAggregatedProjectMilestoneProgress(session),
    getCounsellingProgressSummary(schoolIds?.length ? schoolIds : ids, { year: y, month: m }),
  ]);

  const schoolIdStrs = schoolIds?.length ? schoolIds.map(String) : null;
  const scopedMilestones = schoolIdStrs ? milestoneProgress.schools.filter((s) => schoolIdStrs.includes(String(s.companyId))) : milestoneProgress.schools;
  const milestoneTotals = scopedMilestones.reduce((acc, s) => ({ total: acc.total + s.total, completed: acc.completed + s.completed }), { total: 0, completed: 0 });

  return {
    year: y, month: m,
    newStudents, sessionsCompleted, sessionsScheduled, milestonesCompleted, academicDataUpdates,
    workshops,
    counsellors,
    currentStanding: {
      totalStudents: academicProfiling.totalStudents,
      bandDistribution: academicProfiling.byPredictedGrade,
      counsellorCount: counsellorAllocation.counsellorCount,
      studentToCounsellorRatio: counsellorAllocation.studentToCounsellorRatio,
      unallocated: counsellorAllocation.unallocated,
      milestoneCompletionPct: milestoneTotals.total ? Math.round((milestoneTotals.completed / milestoneTotals.total) * 1000) / 10 : 0,
    },
    counsellingProgress,
  };
}
