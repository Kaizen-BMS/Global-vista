import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { createNotification } from "@/lib/actions/notifications";
import { NOT_DELETED, paginate } from "@/lib/helpers/db";
import { getVisibleLeadFilter } from "@/lib/modules/crm/rls";
import { generateLeadNumber } from "@/lib/modules/crm/leadNumber";
import { generateStudentCode } from "@/lib/modules/crm/studentCode";
import { listLeadCustomFields } from "@/lib/modules/crm/actions/leadCustomFields";
import { getLeadPipelineStages } from "@/lib/modules/crm/actions/leadPipelineStages";
import { enforceLeadLimit } from "@/lib/platform/tenant";

// The custom fields shown as actual columns on the Students list itself
// (every other custom field only ever shows on Lead Detail/Bulk Edit/
// Excel) — pulled straight into the row here so LeadsTable.js doesn't
// need a second round trip per row just to know each student's current
// value. General rule: every select/radio custom field that's offered
// as a Filters-panel dropdown (see LeadFilters.js's customFilterFields)
// must also appear as a column here, so a filter's result is actually
// visible — hence Academic Year/District/School alongside the original
// three. Hardcoded, not user input, so safe to inline into SQL directly.
export const INLINE_CUSTOM_FIELD_KEYS = ["predicted_grade", "previous_year_percentage", "class", "stream", "academic_year", "district", "school_name", "career_choice_1", "career_choice_2", "career_choice_3"];

// "school_name" is also the SELECT alias listAggregatedSchoolLeads
// already uses for the real company name shown in GVE's "School" column
// (companySwitch.js) — reusing that bare alias for this custom field
// would silently overwrite that company name with the (usually blank)
// custom-field value when mysql2 collapses duplicate column names.
// Give it a distinct alias here; only this one key needs an override.
const INLINE_ALIAS_OVERRIDES = { school_name: "cf_school_name" };

/** One LEFT JOIN pair + two SELECT columns per key in
 * INLINE_CUSTOM_FIELD_KEYS, aliased by position so multiple keys never
 * collide. Reused as-is by listAggregatedSchoolLeads (companySwitch.js)
 * for GVE's combined view — there, `icf0`'s company_id match against
 * l.company_id resolves to WHICHEVER school a given row belongs to, not
 * a single fixed company. */
export function buildInlineCustomFieldSql() {
  let joinSql = "";
  let selectSql = "";
  INLINE_CUSTOM_FIELD_KEYS.forEach((key, i) => {
    const f = `icf${i}f`, v = `icf${i}v`;
    const alias = INLINE_ALIAS_OVERRIDES[key] || key;
    joinSql += ` LEFT JOIN lead_custom_fields ${f} ON ${f}.company_id = l.company_id AND ${f}.field_key = '${key}' AND ${f}.is_deleted = 0
       LEFT JOIN lead_custom_field_values ${v} ON ${v}.lead_id = l.id AND ${v}.custom_field_id = ${f}.id`;
    selectSql += `, ${f}.id AS ${key}_field_id, ${v}.value AS ${alias}`;
  });
  return { joinSql, selectSql };
}

// What a sort key is allowed to resolve to — real `leads` columns need
// the l. prefix to disambiguate from same-named columns on joined
// tables (users.name, companies.name); every joined/computed column
// already has its own unique SELECT alias, so those are referenced bare
// (MySQL allows ORDER BY a SELECT-list alias). Shared by listLeads and
// listAggregatedSchoolLeads (companySwitch.js) so both support sorting
// by the same full set of columns, including the inline custom fields —
// callers pass their own extra aliases (e.g. aggregated's "school_name")
// on top of this shared base instead of duplicating it.
export const BASE_SORT_COLUMNS = {
  lead_number: "l.lead_number", student_code: "l.student_code", name: "l.name", phone: "l.phone",
  email: "l.email", country: "l.country", status: "l.status", stage: "l.stage", priority: "l.priority",
  created_at: "l.created_at", next_follow_up: "l.next_follow_up", tags: "l.tags",
  source_name: "source_name", service_name: "service_name", assigned_name: "assigned_name", created_by_name: "created_by_name",
};
// `includeInline` gates class/stream/predicted_grade/previous_year_
// percentage/academic_year/district/school_name — only ever safe to sort
// by when the caller's own SELECT actually joined them in
// (buildInlineCustomFieldSql, schools-only for listLeads); otherwise
// those aliases don't exist and MySQL would error. Sort by each one's
// own SELECT alias (INLINE_ALIAS_OVERRIDES for school_name), matching
// exactly what LeadsTable.js's column `key` sends as `sort`.
export function resolveSortColumn(sort, { extra = {}, includeInline = true } = {}) {
  const inlineMap = Object.fromEntries(INLINE_CUSTOM_FIELD_KEYS.map((k) => { const alias = INLINE_ALIAS_OVERRIDES[k] || k; return [alias, alias]; }));
  const map = { ...BASE_SORT_COLUMNS, ...(includeInline ? inlineMap : {}), ...extra };
  return map[sort] || BASE_SORT_COLUMNS.created_at;
}

// Correlated subquery, not a JOIN: a lead can have more than one
// lead_form_submissions row (a repeat submitter gets linked to their
// existing lead rather than spawning a duplicate — see submitPublicLeadForm),
// and a JOIN would multiply the lead row per submission. Picking the first
// submission is enough to answer "which form did this originate from".
const SOURCE_FORM_SUBQUERY = `(
  SELECT lf.name FROM lead_form_submissions lfs
  JOIN lead_forms lf ON lf.id = lfs.form_id
  WHERE lfs.lead_id = l.id ORDER BY lfs.created_at ASC LIMIT 1
) AS source_form_name`;

// "Assigned To" filter accepts a real user id, or one of two sentinels the
// UI exposes ("me" / "unassigned") that don't map to a literal column value.
function applyAssignedToFilter(where, params, assignedTo, session) {
  if (!assignedTo) return;
  if (assignedTo === "unassigned") where.push("l.assigned_to IS NULL");
  else if (assignedTo === "me") { where.push("l.assigned_to = ?"); params.push(session.id); }
  else { where.push("l.assigned_to = ?"); params.push(assignedTo); }
}

// `customFieldFilters` = { [field_key]: value } — one EXISTS clause per
// entry against the EAV value table (lead_custom_field_values), same
// pattern the registration_number/parent_name search below already uses.
// Schools only (custom fields are a child-company feature); silently a
// no-op for every other company so this is safe to call unconditionally.
function applyCustomFieldFilters(where, params, customFieldFilters, isChildCompany) {
  if (!isChildCompany || !customFieldFilters) return;
  for (const [key, value] of Object.entries(customFieldFilters)) {
    if (!value) continue;
    where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id WHERE v.lead_id = l.id AND f.field_key = ? AND v.value LIKE ?)`);
    params.push(key, `%${value}%`);
  }
}

export async function listDistinctTags(session) {
  const { where, params } = await getVisibleLeadFilter(session);
  const [rows] = await pool.query(
    `SELECT DISTINCT tags FROM leads l WHERE ${where} AND l.${NOT_DELETED} AND l.tags IS NOT NULL AND l.tags != ''`,
    params
  );
  const set = new Set();
  for (const row of rows) {
    for (const t of (row.tags || "").split(",")) { const trimmed = t.trim(); if (trimmed) set.add(trimmed); }
  }
  return Array.from(set).sort();
}

// Was phone-OR-email — on its own, that flagged two genuinely different
// people as duplicates of each other whenever they happened to share a
// phone number (a parent's own number used as the contact for more than
// one of their children, or a school office number entered for several
// students) or an email, with no regard for whether they were even the
// same person. Narrowed to name AND phone together, matching the actual
// intent of "duplicate" — the same student, re-entered.
export async function findDuplicateLead(companyId, { name, phone, email }) {
  if (!name || !phone) return null;
  const [rows] = await pool.query(
    `SELECT id, name, phone, email, status FROM leads
     WHERE company_id = ? AND ${NOT_DELETED} AND name = ? AND phone = ?
     ORDER BY created_at DESC LIMIT 1`,
    [companyId, name, phone]
  );
  return rows[0] || null;
}

export async function listLeads(session, {
  status = null, stage = null, priority = null, sourceId = null, serviceId = null,
  assignedTo = null, country = null, gender = null, search = null, tag = null,
  createdFrom = null, createdTo = null, followupFrom = null, followupTo = null,
  customFieldFilters = null,
  sort = "created_at", dir = "DESC",
  page = 1, pageSize = 20,
} = {}) {
  const { where: rlsWhere, params: rlsParams } = await getVisibleLeadFilter(session);
  const where = [`l.${NOT_DELETED}`, rlsWhere];
  const params = [...rlsParams];

  if (status) { where.push("l.status = ?"); params.push(status); }
  if (stage) { where.push("l.stage = ?"); params.push(stage); }
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  if (sourceId) { where.push("l.lead_source_id = ?"); params.push(sourceId); }
  if (serviceId) { where.push("l.service_id = ?"); params.push(serviceId); }
  applyAssignedToFilter(where, params, assignedTo, session);
  if (country) { where.push("l.country = ?"); params.push(country); }
  if (gender) { where.push("l.gender = ?"); params.push(gender); }
  if (tag) { where.push("(l.tags = ? OR l.tags LIKE ? OR l.tags LIKE ? OR l.tags LIKE ?)"); params.push(tag, `${tag},%`, `%,${tag}`, `%,${tag},%`); }
  if (createdFrom) { where.push("l.created_at >= ?"); params.push(createdFrom); }
  if (createdTo) { where.push("l.created_at <= ?"); params.push(`${createdTo} 23:59:59`); }
  if (followupFrom) { where.push("l.next_follow_up >= ?"); params.push(followupFrom); }
  if (followupTo) { where.push("l.next_follow_up <= ?"); params.push(`${followupTo} 23:59:59`); }
  applyCustomFieldFilters(where, params, customFieldFilters, session.is_child_company);
  if (search) {
    // Registration Number / Parent Name / Subjects live as custom fields
    // (schools only) — matched via EXISTS against the EAV value table
    // rather than a JOIN, so a student with none of them set is still
    // found by name/phone. Only added to the query for child companies;
    // every other company's search is unchanged.
    const customFieldSearch = session.is_child_company
      ? ` OR EXISTS (
          SELECT 1 FROM lead_custom_field_values v
          JOIN lead_custom_fields f ON f.id = v.custom_field_id
          WHERE v.lead_id = l.id AND f.field_key IN ('registration_number', 'parent_name', 'subjects') AND v.value LIKE ?
        )`
      : "";
    where.push(`(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.lead_number LIKE ?${customFieldSearch})`);
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    if (session.is_child_company) params.push(`%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const { limit, offset, page: p, pageSize: size } = paginate({ page, pageSize });

  const sortExpr = resolveSortColumn(sort, { includeInline: session.is_child_company });
  const sortDir = dir === "ASC" ? "ASC" : "DESC";

  // Schools only — see buildInlineCustomFieldSql's own comment.
  const { joinSql: inlineJoin, selectSql: inlineSelect } = session.is_child_company
    ? buildInlineCustomFieldSql()
    : { joinSql: "", selectSql: "" };

  const [rows] = await pool.query(
    `SELECT l.*, s.name AS source_name, sv.name AS service_name, u.name AS assigned_name, cu.name AS created_by_name,
            ${SOURCE_FORM_SUBQUERY}${inlineSelect}
     FROM leads l
     JOIN lead_sources s ON s.id = l.lead_source_id
     JOIN services sv ON sv.id = l.service_id
     LEFT JOIN users u ON u.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     ${inlineJoin}
     ${whereSql}
     ORDER BY ${sortExpr} ${sortDir}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM leads l ${whereSql}`, params);

  return { leads: rows, total, page: p, pageSize: size };
}

/** Every lead id matching the current filters, no pagination (capped at a
 * safety ceiling) — backs the Leads page's "Select all N matching your
 * filters" (Gmail-style, see LeadsTable.js's selectAllMatching), so a
 * bulk action can run against the FULL filtered set rather than just
 * whatever's on the current page. Mirrors listLeads's own filter-building
 * exactly, just without sorting/pagination/the joined display columns. */
export async function listAllLeadIds(session, {
  status = null, stage = null, priority = null, sourceId = null, serviceId = null,
  assignedTo = null, country = null, gender = null, search = null, tag = null,
  createdFrom = null, createdTo = null, followupFrom = null, followupTo = null,
  customFieldFilters = null,
} = {}) {
  const { where: rlsWhere, params: rlsParams } = await getVisibleLeadFilter(session);
  const where = [`l.${NOT_DELETED}`, rlsWhere];
  const params = [...rlsParams];

  if (status) { where.push("l.status = ?"); params.push(status); }
  if (stage) { where.push("l.stage = ?"); params.push(stage); }
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  if (sourceId) { where.push("l.lead_source_id = ?"); params.push(sourceId); }
  if (serviceId) { where.push("l.service_id = ?"); params.push(serviceId); }
  applyAssignedToFilter(where, params, assignedTo, session);
  if (country) { where.push("l.country = ?"); params.push(country); }
  if (gender) { where.push("l.gender = ?"); params.push(gender); }
  if (tag) { where.push("(l.tags = ? OR l.tags LIKE ? OR l.tags LIKE ? OR l.tags LIKE ?)"); params.push(tag, `${tag},%`, `%,${tag}`, `%,${tag},%`); }
  if (createdFrom) { where.push("l.created_at >= ?"); params.push(createdFrom); }
  if (createdTo) { where.push("l.created_at <= ?"); params.push(`${createdTo} 23:59:59`); }
  if (followupFrom) { where.push("l.next_follow_up >= ?"); params.push(followupFrom); }
  if (followupTo) { where.push("l.next_follow_up <= ?"); params.push(`${followupTo} 23:59:59`); }
  applyCustomFieldFilters(where, params, customFieldFilters, session.is_child_company);
  if (search) {
    const customFieldSearch = session.is_child_company
      ? ` OR EXISTS (
          SELECT 1 FROM lead_custom_field_values v
          JOIN lead_custom_fields f ON f.id = v.custom_field_id
          WHERE v.lead_id = l.id AND f.field_key IN ('registration_number', 'parent_name', 'subjects') AND v.value LIKE ?
        )`
      : "";
    where.push(`(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.lead_number LIKE ?${customFieldSearch})`);
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    if (session.is_child_company) params.push(`%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await pool.query(`SELECT l.id FROM leads l ${whereSql} LIMIT 10000`, params);
  return rows.map((r) => r.id);
}

export async function listLeadsForExport(session, {
  status = null, stage = null, sourceId = null, serviceId = null, search = null,
  priority = null, assignedTo = null, country = null, tag = null,
  createdFrom = null, createdTo = null,
} = {}) {
  const { where: rlsWhere, params: rlsParams } = await getVisibleLeadFilter(session);
  const where = [`l.${NOT_DELETED}`, rlsWhere];
  const params = [...rlsParams];
  if (status) { where.push("l.status = ?"); params.push(status); }
  if (stage) { where.push("l.stage = ?"); params.push(stage); }
  if (sourceId) { where.push("l.lead_source_id = ?"); params.push(sourceId); }
  if (serviceId) { where.push("l.service_id = ?"); params.push(serviceId); }
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  applyAssignedToFilter(where, params, assignedTo, session);
  if (country) { where.push("l.country = ?"); params.push(country); }
  if (tag) { where.push("(l.tags = ? OR l.tags LIKE ? OR l.tags LIKE ? OR l.tags LIKE ?)"); params.push(tag, `${tag},%`, `%,${tag}`, `%,${tag},%`); }
  if (createdFrom) { where.push("l.created_at >= ?"); params.push(createdFrom); }
  if (createdTo) { where.push("l.created_at <= ?"); params.push(`${createdTo} 23:59:59`); }
  if (search) {
    where.push("(l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ? OR l.lead_number LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;

  // Schools only — every one of this company's own active Student
  // Information custom fields gets its own field-definition + value LEFT
  // JOIN pair, derived live from lead_custom_fields instead of a hardcoded
  // key list, so a field added/renamed in Settings shows up here with no
  // code change. field_key is restricted to [a-z0-9_] at creation time
  // (slugifyKey in leadCustomFields.js) — the regex filter below is a
  // second guarantee before it's inlined into SQL.
  let customFieldSelect = "";
  let customFieldJoins = "";
  if (session.is_child_company) {
    const fields = (await listLeadCustomFields(session, { activeOnly: true })).filter((f) => /^[a-z0-9_]+$/.test(f.field_key));
    customFieldSelect = fields.map((f, i) => `, cfv${i}.value AS cf_${f.field_key}`).join("");
    customFieldJoins = fields.map((f, i) => `
     LEFT JOIN lead_custom_fields cff${i} ON cff${i}.company_id = l.company_id AND cff${i}.field_key = '${f.field_key}' AND cff${i}.is_deleted = 0
     LEFT JOIN lead_custom_field_values cfv${i} ON cfv${i}.lead_id = l.id AND cfv${i}.custom_field_id = cff${i}.id`).join("");
  }

  const [rows] = await pool.query(
    `SELECT l.*, s.name AS source_name, sv.name AS service_name, u.name AS assigned_name, cu.name AS created_by_name,
            ${SOURCE_FORM_SUBQUERY}${customFieldSelect}
     FROM leads l
     JOIN lead_sources s ON s.id = l.lead_source_id
     JOIN services sv ON sv.id = l.service_id
     LEFT JOIN users u ON u.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     ${customFieldJoins}
     ${whereSql}
     ORDER BY l.created_at DESC LIMIT 5000`,
    params
  );
  return rows;
}

export async function listLeadsForKanban(session, { search = null, assignedTo = null, priority = null } = {}) {
  const { where: rlsWhere, params: rlsParams } = await getVisibleLeadFilter(session);
  const where = [`l.${NOT_DELETED}`, rlsWhere, "l.stage NOT IN (?)"];
  const params = [...rlsParams, ["Lost", "Cancelled", "Duplicate"]];
  applyAssignedToFilter(where, params, assignedTo, session);
  if (priority) { where.push("l.priority = ?"); params.push(priority); }
  if (search) {
    where.push("(l.name LIKE ? OR l.phone LIKE ? OR l.lead_number LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const [rows] = await pool.query(
    `SELECT l.id, l.lead_number, l.name, l.phone, l.stage, l.priority, l.tags, l.country, l.next_follow_up, l.updated_at,
            l.assigned_to, u.name AS assigned_name
     FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
     ${whereSql} ORDER BY l.updated_at DESC LIMIT 500`,
    params
  );
  return rows;
}

export async function getLeadById(session, id) {
  const { where: rlsWhere, params: rlsParams } = await getVisibleLeadFilter(session);
  const [rows] = await pool.query(
    `SELECT l.*, s.name AS source_name, sv.name AS service_name, u.name AS assigned_name, cu.name AS created_by_name,
            dup.name AS duplicate_of_name, dup.lead_number AS duplicate_of_number,
            ${SOURCE_FORM_SUBQUERY}
     FROM leads l
     JOIN lead_sources s ON s.id = l.lead_source_id
     JOIN services sv ON sv.id = l.service_id
     LEFT JOIN users u ON u.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     LEFT JOIN leads dup ON dup.id = l.duplicate_of
     WHERE l.id = ? AND l.${NOT_DELETED} AND ${rlsWhere}
     LIMIT 1`,
    [id, ...rlsParams]
  );
  return rows[0] || null;
}

// Race-safe self-pickup: the conditional UPDATE (not a SELECT-then-UPDATE)
// is the whole safety mechanism. Two concurrent claims for the same lead
// both run this UPDATE; only the first commits (assigned_to IS NULL is
// still true), the second matches zero rows and finds out atomically —
// no window where both could believe they won.
export async function claimLead(session, id, userId) {
  const [result] = await pool.query(
    `UPDATE leads SET assigned_to = ?, status = 'Assigned', updated_by = ?
     WHERE id = ? AND company_id = ? AND assigned_to IS NULL AND ${NOT_DELETED}`,
    [userId, userId, id, session.company_id]
  );
  if (result.affectedRows === 0) {
    const e = new Error("This lead has already been assigned.");
    e.status = 409;
    throw e;
  }
  const [[lead]] = await pool.query(`SELECT name, lead_number FROM leads WHERE id = ?`, [id]);
  await pool.query(
    `INSERT INTO lead_assignment_history (lead_id, assigned_from, assigned_to, assigned_by) VALUES (?, NULL, ?, ?)`,
    [id, userId, userId]
  );
  await logActivity({
    userId, module: "leads", action: "claim", entityType: "lead", entityId: id, companyId: session.company_id,
    description: `${session.name} claimed lead ${lead?.name || `#${id}`}${lead?.lead_number ? ` (${lead.lead_number})` : ""}`,
  });
  return getLeadById(session, id);
}

// The opposite of claimLead — same atomic-conditional-UPDATE safety
// pattern, just the inverse condition. `force` (granted only to callers
// who already hold leads.assign) widens the match from "assigned to ME"
// to "assigned to anyone", which is how a manager releases someone
// else's lead without being able to release an already-unassigned one.
// Status only resets to 'New' if it was still exactly 'Assigned' —
// releasing a lead that has since moved to Hold/Denied/Converted/etc.
// must not silently erase that progress.
export async function releaseLead(session, id, userId, { force = false } = {}) {
  const ownershipClause = force ? "assigned_to IS NOT NULL" : "assigned_to = ?";
  const ownershipParams = force ? [] : [userId];
  const [[before]] = await pool.query(`SELECT assigned_to, name, lead_number FROM leads WHERE id = ? AND company_id = ?`, [id, session.company_id]);
  const [result] = await pool.query(
    `UPDATE leads SET assigned_to = NULL, status = IF(status = 'Assigned', 'New', status), updated_by = ?
     WHERE id = ? AND company_id = ? AND ${ownershipClause} AND ${NOT_DELETED}`,
    [userId, id, session.company_id, ...ownershipParams]
  );
  if (result.affectedRows === 0) {
    const e = new Error(force ? "This lead is already unassigned." : "This lead is not currently assigned to you.");
    e.status = 409;
    throw e;
  }
  await logActivity({
    userId, module: "leads", action: "release", entityType: "lead", entityId: id, companyId: session.company_id,
    description: `${session.name} released lead ${before?.name || `#${id}`}${before?.lead_number ? ` (${before.lead_number})` : ""} back to the unassigned pool`,
  });
  // Only relevant on a forced release — a manager releasing someone ELSE's
  // lead. A self-release has nothing to notify (the actor already knows).
  // lead_assignment_history has no row for "released" (assigned_to is
  // NOT NULL there — it only models "assigned to someone"), so this
  // notification plus the activity_logs entry above are the release audit
  // trail; the claim side is separately recorded in lead_assignment_history.
  if (force && before?.assigned_to && before.assigned_to !== userId) {
    await createNotification(session.company_id, before.assigned_to, {
      title: "A lead was released from you",
      message: `${session.name} released ${before.name || `lead #${id}`}${before.lead_number ? ` (${before.lead_number})` : ""} back to the unassigned pool`,
      type: "lead_released",
      link: `/workspace/lead-management/${id}`,
    });
  }
  return getLeadById(session, id);
}

export async function createLead(session, data, createdBy) {
  await enforceLeadLimit(session.company_id);
  const duplicate = await findDuplicateLead(session.company_id, { name: data.name, phone: data.phone, email: data.email });
  const leadNumber = await generateLeadNumber();
  const studentCode = session.is_child_company ? await generateStudentCode(session.company_id) : null;
  // A school's own students start with NO Counselling stage at all
  // (stage = NULL, shown as "Not Started") rather than defaulting
  // straight onto "Introductory" — "Introductory" means the school has
  // actually created/invited them to a real Introductory Workshop, not
  // just that they exist. A non-school (GVE's own direct leads, or any
  // plain company) keeps starting on its own first pipeline stage, same
  // as before — getLeadPipelineStages falls back to LEAD_STAGES (whose
  // first entry IS "New Lead") for those.
  const initialStage = session.is_child_company ? null : (await getLeadPipelineStages(session))[0];

  const [result] = await pool.query(
    `INSERT INTO leads (
      company_id, lead_number, student_code, name, email, phone, whatsapp, country, state, city, address, gender, dob,
      school, college, current_qualification, passing_year, percentage,
      english_test, ielts_score, pte_score,
      preferred_country, preferred_university, preferred_intake, budget, passport_status,
      lead_source_id, campaign, service_id, assigned_team, stage, priority, tags,
      status, is_duplicate, duplicate_of, remarks, notes, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      session.company_id, leadNumber, studentCode, data.name, data.email || null, data.phone, data.whatsapp || null,
      data.country || null, data.state || null, data.city || null, data.address || null,
      data.gender || null, data.dob || null,
      data.school || null, data.college || null, data.currentQualification || null,
      data.passingYear || null, data.percentage || null,
      data.englishTest || null, data.ieltsScore || null, data.pteScore || null,
      data.preferredCountry || null, data.preferredUniversity || null, data.preferredIntake || null,
      data.budget || null, data.passportStatus || null,
      data.leadSourceId, data.campaign || null, data.serviceId, data.assignedTeam || null,
      initialStage, data.priority || "Medium", data.tags || null,
      "New", duplicate ? 1 : 0, duplicate ? duplicate.id : null,
      data.remarks || null, data.notes || null, createdBy, createdBy,
    ]
  );

  await logActivity({
    userId: createdBy, module: "leads", action: "create", entityType: "lead",
    entityId: result.insertId, companyId: session.company_id,
    description: `Created lead ${data.name} (${leadNumber})${duplicate ? " — flagged duplicate" : ""}`,
  });

  if (createdBy) {
    const [[creator]] = await pool.query(`SELECT reporting_manager_id FROM users WHERE id = ?`, [createdBy]);
    if (creator?.reporting_manager_id) {
      await createNotification(session.company_id, creator.reporting_manager_id, {
        title: "New lead created",
        message: `${data.name} (${leadNumber})`,
        type: "lead_created",
        link: `/workspace/lead-management/${result.insertId}`,
      });
    }
  }

  // Every new lead starts unassigned (createLead never sets assigned_to —
  // assignment is always a separate, explicit step) — so it lands straight
  // in the unassigned pool. Notify everyone who could actually see/claim it
  // there: the same "leads.view permission or an active Super Admin" set
  // getVisibleLeadFilter's unassigned-pool branch already grants visibility
  // to, not a hand-picked list. Covers every lead source that funnels
  // through this one function — manual creation, public form submission,
  // and spreadsheet sync alike.
  const [notifyTargets] = await pool.query(
    `SELECT DISTINCT u.id FROM users u
     JOIN roles r ON r.id = u.role_id AND r.is_deleted = 0
     WHERE u.company_id = ? AND u.is_deleted = 0 AND u.status = 'active' AND u.id != ?
       AND (
         (u.is_super_admin = 1 AND r.slug = 'super-admin')
         OR EXISTS (
           SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
           WHERE rp.role_id = r.id AND p.slug = 'leads.view' AND p.status = 'active'
         )
       )`,
    [session.company_id, createdBy || 0]
  );
  for (const target of notifyTargets) {
    await createNotification(session.company_id, target.id, {
      title: "New lead received",
      message: `${data.name} (${leadNumber}) is unassigned and ready to claim`,
      type: "lead_created",
      link: `/workspace/lead-management/${result.insertId}`,
    });
  }

  return result.insertId;
}

export async function updateLead(session, id, data, updatedBy) {
  const fieldMap = {
    name: "name", email: "email", phone: "phone", whatsapp: "whatsapp",
    country: "country", state: "state", city: "city", address: "address",
    gender: "gender", dob: "dob", school: "school", college: "college",
    currentQualification: "current_qualification", passingYear: "passing_year", percentage: "percentage",
    englishTest: "english_test", ieltsScore: "ielts_score", pteScore: "pte_score",
    preferredCountry: "preferred_country", preferredUniversity: "preferred_university",
    preferredIntake: "preferred_intake", budget: "budget", passportStatus: "passport_status",
    campaign: "campaign", assignedTeam: "assigned_team", priority: "priority", tags: "tags",
    remarks: "remarks", notes: "notes",
  };

  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(fieldMap)) {
    if (data[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(data[key] === "" ? null : data[key]);
    }
  }
  if (sets.length === 0) return;

  sets.push("updated_by = ?");
  params.push(updatedBy, id, session.company_id);

  await pool.query(`UPDATE leads SET ${sets.join(", ")} WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, params);

  await logActivity({
    userId: updatedBy, module: "leads", action: "update", entityType: "lead",
    entityId: id, companyId: session.company_id, description: `Updated lead #${id}`,
  });
}

export async function updateLeadStage(session, id, stage, updatedBy) {
  const [[current]] = await pool.query(`SELECT stage FROM leads WHERE id = ? AND company_id = ?`, [id, session.company_id]);
  // A stage change always starts "in progress" in its new stage — carrying
  // over a stale completed flag from the old stage would make the new
  // stage look already-done before anyone touched it (see
  // leadStageProgress.js for the Mark Complete / Move to Next flow this
  // flag drives, schools only).
  await pool.query(`UPDATE leads SET stage = ?, stage_completed_at = NULL, updated_by = ? WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [stage, updatedBy, id, session.company_id]);
  await logActivity({ userId: updatedBy, module: "leads", action: "stage_change", entityType: "lead", entityId: id, companyId: session.company_id, description: `Lead #${id} stage set to ${stage}`, meta: { from: current?.stage || null, to: stage } });
}

export async function updateLeadStatus(session, id, status, updatedBy) {
  const [[lead]] = await pool.query(`SELECT assigned_to, name FROM leads WHERE id = ? AND company_id = ?`, [id, session.company_id]);
  await pool.query(`UPDATE leads SET status = ?, updated_by = ? WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [status, updatedBy, id, session.company_id]);
  await logActivity({ userId: updatedBy, module: "leads", action: "status_change", entityType: "lead", entityId: id, companyId: session.company_id, description: `Lead #${id} status set to ${status}` });
  if (lead?.assigned_to && lead.assigned_to !== updatedBy) {
    await createNotification(session.company_id, lead.assigned_to, {
      title: "Lead status updated",
      message: `${lead.name} is now ${status}`,
      type: "lead_status_changed",
      link: `/workspace/lead-management/${id}`,
    });
  }
}

/**
 * Merges `sourceId` into `targetId`: moves every note/task/followup/
 * document/assignment-history row over to the target lead, then marks
 * the source as a duplicate (status='Duplicate', soft-deleted) rather
 * than hard-deleting it, so the merge is auditable and reversible at
 * the DB level if ever needed. Runs in a single transaction — a
 * partial move (e.g. tasks moved but notes not) would corrupt history.
 */
export async function mergeLead(session, sourceId, targetId, actorId) {
  if (String(sourceId) === String(targetId)) {
    const e = new Error("Cannot merge a lead into itself."); e.status = 400; throw e;
  }
  const [[source]] = await pool.query(`SELECT id, name FROM leads WHERE id=? AND company_id=? AND ${NOT_DELETED}`, [sourceId, session.company_id]);
  const [[target]] = await pool.query(`SELECT id, name FROM leads WHERE id=? AND company_id=? AND ${NOT_DELETED}`, [targetId, session.company_id]);
  if (!source || !target) { const e = new Error("Lead not found in this company."); e.status = 404; throw e; }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`UPDATE lead_notes SET lead_id=? WHERE lead_id=? AND company_id=?`, [targetId, sourceId, session.company_id]);
    await conn.query(`UPDATE lead_tasks SET lead_id=? WHERE lead_id=? AND company_id=?`, [targetId, sourceId, session.company_id]);
    await conn.query(`UPDATE lead_followups SET lead_id=? WHERE lead_id=? AND company_id=?`, [targetId, sourceId, session.company_id]);
    await conn.query(`UPDATE lead_documents SET lead_id=? WHERE lead_id=? AND company_id=?`, [targetId, sourceId, session.company_id]);
    await conn.query(`UPDATE lead_assignment_history SET lead_id=? WHERE lead_id=?`, [targetId, sourceId]);
    await conn.query(
      `UPDATE leads SET status='Duplicate', is_duplicate=1, duplicate_of=?, is_deleted=1, deleted_at=NOW(), deleted_by=?, updated_by=? WHERE id=? AND company_id=?`,
      [targetId, actorId, actorId, sourceId, session.company_id]
    );
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }

  await logActivity({
    userId: actorId, module: "leads", action: "merge", entityType: "lead", entityId: targetId,
    companyId: session.company_id, description: `Merged "${source.name}" (#${sourceId}) into "${target.name}" (#${targetId})`,
  });
}

export async function assignLead(session, id, assignedTo, assignedBy) {
  const [[current]] = await pool.query(`SELECT assigned_to, name, lead_number FROM leads WHERE id = ? AND company_id = ?`, [id, session.company_id]);
  await pool.query(`UPDATE leads SET assigned_to = ?, status = 'Assigned', updated_by = ? WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [assignedTo, assignedBy, id, session.company_id]);
  await pool.query(
    `INSERT INTO lead_assignment_history (lead_id, assigned_from, assigned_to, assigned_by) VALUES (?, ?, ?, ?)`,
    [id, current?.assigned_to || null, assignedTo, assignedBy]
  );
  await logActivity({ userId: assignedBy, module: "leads", action: "assign", entityType: "lead", entityId: id, companyId: session.company_id, description: `Lead #${id} assigned to user #${assignedTo}` });
  if (assignedTo !== current?.assigned_to) {
    await createNotification(session.company_id, assignedTo, {
      title: "Lead assigned to you",
      message: current ? `${current.name} (${current.lead_number})` : `Lead #${id}`,
      type: "lead_assigned",
      link: `/workspace/lead-management/${id}`,
    });
  }
}

export async function deleteLead(session, id, deletedBy) {
  await pool.query(`UPDATE leads SET is_deleted = 1, deleted_at = NOW(), deleted_by = ?, status = 'Cancelled' WHERE id = ? AND company_id = ?`, [deletedBy, id, session.company_id]);
  await logActivity({ userId: deletedBy, module: "leads", action: "delete", entityType: "lead", entityId: id, companyId: session.company_id, description: `Soft-deleted lead #${id}` });
}

export async function bulkUpdateStatus(session, ids, status, updatedBy) {
  if (!ids.length) return;
  await pool.query(
    `UPDATE leads SET status = ?, updated_by = ? WHERE id IN (?) AND company_id = ? AND ${NOT_DELETED}`,
    [status, updatedBy, ids, session.company_id]
  );
  await logActivity({ userId: updatedBy, module: "leads", action: "bulk_status_change", entityType: "lead", companyId: session.company_id, description: `Bulk status update to ${status} for ${ids.length} leads`, meta: { ids, status } });
}

export async function bulkAssign(session, ids, assignedTo, assignedBy) {
  if (!ids.length) return;
  await pool.query(
    `UPDATE leads SET assigned_to = ?, status = 'Assigned', updated_by = ? WHERE id IN (?) AND company_id = ? AND ${NOT_DELETED}`,
    [assignedTo, assignedBy, ids, session.company_id]
  );
  await logActivity({ userId: assignedBy, module: "leads", action: "bulk_assign", entityType: "lead", companyId: session.company_id, description: `Bulk assigned ${ids.length} leads to user #${assignedTo}`, meta: { ids, assignedTo } });
  await createNotification(session.company_id, assignedTo, {
    title: "Leads assigned to you",
    message: `${ids.length} lead${ids.length === 1 ? "" : "s"} assigned to you`,
    type: "lead_assigned",
    link: "/workspace/lead-management",
  });
}