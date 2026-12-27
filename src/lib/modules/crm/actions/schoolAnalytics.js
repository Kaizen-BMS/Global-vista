import "server-only";
import { pool } from "@/lib/db";
import { NOT_DELETED } from "@/lib/helpers/db";
import { bucketStudentsByBand, bandForPercentage, bandRank } from "@/lib/modules/crm/constants/academicBands";
import { getWorkshopAttendanceSummary } from "@/lib/modules/crm/actions/workshopAttendance";
import { getProjectMilestoneSummary } from "@/lib/modules/crm/actions/projectMilestones";
import { toCumulativeStageFunnel } from "@/lib/modules/crm/constants/counsellingStages";

/**
 * Backs the single-company ("Principal") side of the Project UDAAN Insights
 * dashboard (/workspace/reports/insights). Deliberately scoped by plain
 * `company_id`, NEVER through getVisibleLeadFilter/RLS — this whole page is
 * already gated behind the reports.insights.view permission (Principal +
 * Career Counselling Chair only), and the entire point of the dashboard is
 * whole-school visibility, even for a Chair who wouldn't otherwise see
 * every other counsellor's own leads on the regular Students list.
 */

// A school's own Company-Owner account and the literal seeded "principal"
// role are both leadership, not frontline counselling staff — client
// feedback: the Counsellor Allocation/Performance views must not count the
// Principal as "a counsellor". Career Counselling Chair is unaffected (not
// flagged, and chairs do conduct sessions in these schools).
export const NON_COUNSELLOR_ROLE_SLUGS = ["super-admin", "principal"];

// Hardcoded field_key, never user input — same safety reasoning
// buildInlineCustomFieldSql (leads.js) documents for the identical pattern.
export function singleFieldJoin(fieldKey) {
  const f = `cff_${fieldKey}`, v = `cfv_${fieldKey}`;
  return ` LEFT JOIN lead_custom_fields ${f} ON ${f}.company_id = l.company_id AND ${f}.field_key = '${fieldKey}' AND ${f}.is_deleted = 0
           LEFT JOIN lead_custom_field_values ${v} ON ${v}.lead_id = l.id AND ${v}.custom_field_id = ${f}.id`;
}

/** The shared Class/Stream/Band/Counsellor/Counselling-Status filters every
 * widget on the Insights page can apply — Class/Stream/Band via the same
 * EXISTS-against-the-EAV-table shape `applyCustomFieldFilters` (leads.js)
 * already uses, Counsellor as a plain `assigned_to` match, Counselling
 * Status as a plain `l.stage` match (schools' own pipeline stages already
 * represent counselling progress — see the Pipeline Stages feature). */
export function buildAnalyticsFilterSql(filters = {}) {
  const where = [];
  const params = [];
  if (filters.classValue) {
    where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id=v.custom_field_id WHERE v.lead_id=l.id AND f.field_key='class' AND v.value=?)`);
    params.push(filters.classValue);
  }
  if (filters.streamValue) {
    where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id=v.custom_field_id WHERE v.lead_id=l.id AND f.field_key='stream' AND v.value=?)`);
    params.push(filters.streamValue);
  }
  if (filters.bandValue) {
    where.push(`EXISTS (SELECT 1 FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id=v.custom_field_id WHERE v.lead_id=l.id AND f.field_key='predicted_grade' AND v.value=?)`);
    params.push(filters.bandValue);
  }
  if (filters.counsellorId) {
    where.push(`l.assigned_to = ?`);
    params.push(filters.counsellorId);
  }
  if (filters.stageValue) {
    where.push(`l.stage = ?`);
    params.push(filters.stageValue);
  }
  // Owner-only "School" filter (multi-select) — additive on top of the
  // caller's own `company_id IN (ids)` base condition (aggregatedCompanyIds
  // already validated), so an invalid/unauthorized id here just yields zero
  // rows for that id, never a security hole.
  if (filters.schoolIds?.length) {
    where.push(`l.company_id IN (?)`);
    params.push(filters.schoolIds);
  }
  return { where, params };
}

/** Same Owner-only multi-school scoping as buildAnalyticsFilterSql, for the
 * handful of queries that aren't keyed off `leads` (counsellor/workshop/
 * milestone tables use their own alias, not `l`). */
export function schoolScopeSql(filters, alias) {
  if (filters.schoolIds?.length) return { sql: `AND ${alias}.company_id IN (?)`, params: [filters.schoolIds] };
  return { sql: "", params: [] };
}

function groupAndBand(rows, groupKey, { valueKey, percentageKey } = {}) {
  const groups = new Map();
  for (const row of rows) {
    const g = row[groupKey] || "Not Set";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(row);
  }
  return [...groups.entries()].map(([group, groupRows]) => ({
    group,
    total: groupRows.length,
    bands: percentageKey
      ? bucketStudentsByBand(groupRows, { extractPercentage: (r) => r[percentageKey] })
      : bucketStudentsByBand(groupRows, { extractLabel: (r) => r[valueKey] }),
  }));
}

export async function getStudentDemographics(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [session.company_id, ...filterParams];

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM leads l WHERE ${whereSql}`, params);

  const [byClass] = await pool.query(
    `SELECT COALESCE(cfv_class.value, 'Not Set') AS label, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("class")} WHERE ${whereSql}
     GROUP BY COALESCE(cfv_class.value, 'Not Set') ORDER BY label`,
    params
  );
  const [byStream] = await pool.query(
    `SELECT COALESCE(cfv_stream.value, 'Not Set') AS label, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("stream")} WHERE ${whereSql}
     GROUP BY COALESCE(cfv_stream.value, 'Not Set') ORDER BY label`,
    params
  );

  return { total, byClass, byStream };
}

export async function getAcademicProfiling(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [session.company_id, ...filterParams];

  const [rows] = await pool.query(
    `SELECT cfv_predicted_grade.value AS predictedGrade, cfv_previous_year_percentage.value AS previousYearPercentage
     FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")} WHERE ${whereSql}`,
    params
  );

  return {
    totalStudents: rows.length,
    byPredictedGrade: bucketStudentsByBand(rows, { extractLabel: (r) => r.predictedGrade }),
    byPreviousPercentage: bucketStudentsByBand(rows, { extractPercentage: (r) => r.previousYearPercentage }),
  };
}

export async function getAcademicPerformanceComparison(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [session.company_id, ...filterParams];

  const [byClassRows] = await pool.query(
    `SELECT COALESCE(cfv_class.value, 'Not Set') AS groupLabel, cfv_predicted_grade.value AS predictedGrade
     FROM leads l ${singleFieldJoin("class")} ${singleFieldJoin("predicted_grade")} WHERE ${whereSql}`,
    params
  );
  const [byStreamRows] = await pool.query(
    `SELECT COALESCE(cfv_stream.value, 'Not Set') AS groupLabel, cfv_predicted_grade.value AS predictedGrade
     FROM leads l ${singleFieldJoin("stream")} ${singleFieldJoin("predicted_grade")} WHERE ${whereSql}`,
    params
  );
  const [bySubjectRows] = await pool.query(
    `SELECT lsg.subject_name AS groupLabel, lsg.predicted_grade AS predictedGrade
     FROM lead_subject_grades lsg JOIN leads l ON l.id = lsg.lead_id
     WHERE lsg.company_id = ? AND lsg.is_active = 1 AND l.${NOT_DELETED} ${filterWhere.length ? "AND " + filterWhere.join(" AND ") : ""}`,
    [session.company_id, ...filterParams]
  );

  return {
    byClass: groupAndBand(byClassRows, "groupLabel", { valueKey: "predictedGrade" }),
    byStream: groupAndBand(byStreamRows, "groupLabel", { valueKey: "predictedGrade" }),
    bySubject: groupAndBand(bySubjectRows, "groupLabel", { valueKey: "predictedGrade" }),
  };
}

/** Every active user in this company doubles as "a counsellor" here, EXCEPT
 * the Principal/Company-Owner (see NON_COUNSELLOR_ROLE_SLUGS) — client
 * feedback: the Principal showing up with "0 students" in this chart was
 * confusing since they aren't a counsellor at all. Also breaks each
 * counsellor's allocation down by class (11th/12th/...), since knowing
 * *how* the student count is split was the other piece of that feedback. */
export async function getCounsellorAllocation(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);

  const [counsellorRows] = await pool.query(
    `SELECT u.id, u.name FROM users u LEFT JOIN roles r ON r.id = u.role_id
     WHERE u.company_id = ? AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?))`,
    [session.company_id, NON_COUNSELLOR_ROLE_SLUGS]
  );
  const assignedWhereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, `l.assigned_to IS NOT NULL`, ...filterWhere].join(" AND ");
  const [countRows] = await pool.query(
    `SELECT l.assigned_to AS userId, COUNT(*) AS cnt FROM leads l WHERE ${assignedWhereSql} GROUP BY l.assigned_to`,
    [session.company_id, ...filterParams]
  );
  const [classRows] = await pool.query(
    `SELECT l.assigned_to AS userId, COALESCE(cfv_class.value, 'Not Set') AS label, COUNT(*) AS count
     FROM leads l ${singleFieldJoin("class")} WHERE ${assignedWhereSql}
     GROUP BY l.assigned_to, COALESCE(cfv_class.value, 'Not Set')`,
    [session.company_id, ...filterParams]
  );
  const countByUser = new Map(countRows.map((r) => [r.userId, r.cnt]));
  const classByUser = new Map();
  for (const r of classRows) {
    if (!classByUser.has(r.userId)) classByUser.set(r.userId, []);
    classByUser.get(r.userId).push({ label: r.label, count: r.count });
  }
  const counsellors = counsellorRows.map((u) => ({
    id: u.id, name: u.name, studentsAssigned: countByUser.get(u.id) || 0, byClass: classByUser.get(u.id) || [],
  }));
  const totalStudents = counsellors.reduce((sum, c) => sum + c.studentsAssigned, 0);
  const counsellorCount = counsellors.length;

  const unallocatedWhereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, `l.assigned_to IS NULL`, ...filterWhere].join(" AND ");
  const [[{ unallocated }]] = await pool.query(`SELECT COUNT(*) AS unallocated FROM leads l WHERE ${unallocatedWhereSql}`, [session.company_id, ...filterParams]);

  return {
    counsellors: counsellors.sort((a, b) => b.studentsAssigned - a.studentsAssigned),
    counsellorCount,
    totalStudents,
    unallocated,
    studentToCounsellorRatio: counsellorCount ? Math.round((totalStudents / counsellorCount) * 10) / 10 : null,
  };
}

/** Grouped by who LOGGED the follow-up (`created_by`) — the person who
 * actually ran/scheduled that counselling interaction — rather than the
 * lead's current `assigned_to`, since assignment can change later while
 * the session itself should stay attributed to whoever conducted it. */
export async function getCounsellorPerformance(session, { counsellorId } = {}) {
  const extra = counsellorId ? "AND u.id = ?" : "";
  const params = [session.company_id, session.company_id, NON_COUNSELLOR_ROLE_SLUGS];
  if (counsellorId) params.push(counsellorId);

  const [counsellors] = await pool.query(
    `SELECT u.id, u.name,
       COALESCE(SUM(f.status='Completed'), 0) AS sessionsCompleted,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at >= NOW()), 0) AS pendingSessions,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at < NOW()), 0) AS overdueSessions,
       COUNT(DISTINCT CASE WHEN f.status='Completed' THEN f.lead_id END) AS studentsCounselled
     FROM users u
     LEFT JOIN roles r ON r.id = u.role_id
     LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id = ?
     WHERE u.company_id = ? AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?)) ${extra}
     GROUP BY u.id, u.name ORDER BY sessionsCompleted DESC`,
    params
  );
  return { counsellors };
}

/** Whole-company pipeline funnel — deliberately NOT getLeadsByStage
 * (dashboard.js), which is RLS-scoped and would under-report for a Chair
 * (leads.view only, not in canViewAllRecords) viewing this permission-gated,
 * whole-school page. */
export async function getStageFunnel(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const [rows] = await pool.query(`SELECT l.stage, COUNT(*) AS count FROM leads l WHERE ${whereSql} GROUP BY l.stage`, [session.company_id, ...filterParams]);
  return rows;
}

/** Composite — reuses the functions above plus workshop/milestone summaries
 * rather than re-deriving any of their queries. */
export async function getProjectImpactSummary(session, filters = {}) {
  const [stageFunnel, academicProfiling, workshopSummary, milestoneSummary] = await Promise.all([
    getStageFunnel(session, filters),
    getAcademicProfiling(session, filters),
    getWorkshopAttendanceSummary(session),
    getProjectMilestoneSummary(session),
  ]);

  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const [rows] = await pool.query(
    `SELECT cfv_predicted_grade.value AS predictedGrade, cfv_previous_year_percentage.value AS previousYearPercentage
     FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")} WHERE ${whereSql}`,
    [session.company_id, ...filterParams]
  );
  let improved = 0, declined = 0, same = 0, comparable = 0;
  for (const r of rows) {
    const prevBand = bandForPercentage(r.previousYearPercentage);
    if (!prevBand || !r.predictedGrade) continue;
    const predRank = bandRank(r.predictedGrade);
    if (predRank < 0) continue;
    comparable++;
    const prevRank = bandRank(prevBand.label);
    if (predRank > prevRank) improved++;
    else if (predRank < prevRank) declined++;
    else same++;
  }

  const workshopTotals = workshopSummary.reduce(
    (acc, w) => ({ invited: acc.invited + Number(w.invited), studentsAttended: acc.studentsAttended + Number(w.studentsAttended), parentsAttended: acc.parentsAttended + Number(w.parentsAttended) }),
    { invited: 0, studentsAttended: 0, parentsAttended: 0 }
  );

  // Derived from stageFunnel's own rows, not academicProfiling.totalStudents —
  // guarantees the funnel's total always matches the sum of its own buckets.
  const stageFunnelTotal = stageFunnel.reduce((s, r) => s + Number(r.count), 0);

  return {
    stageFunnel: toCumulativeStageFunnel(stageFunnel, stageFunnelTotal),
    totalStudents: academicProfiling.totalStudents,
    gradeTrend: { comparable, improved, declined, same, improvedPct: comparable ? Math.round((improved / comparable) * 1000) / 10 : 0 },
    workshopAttendanceRate: workshopTotals.invited ? Math.round((workshopTotals.studentsAttended / workshopTotals.invited) * 1000) / 10 : 0,
    parentAttendanceRate: workshopTotals.invited ? Math.round((workshopTotals.parentsAttended / workshopTotals.invited) * 1000) / 10 : 0,
    milestoneCompletionPct: milestoneSummary.completionPct,
  };
}
