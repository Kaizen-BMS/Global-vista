import "server-only";
import { pool } from "@/lib/db";
import { NOT_DELETED } from "@/lib/helpers/db";
import { singleFieldJoin, NON_COUNSELLOR_ROLE_SLUGS } from "@/lib/modules/crm/actions/schoolAnalytics";

/**
 * Backs the Insights page's "Alerts" widget — same whole-company,
 * permission-gated scoping as schoolAnalytics.js (never getVisibleLeadFilter).
 */

export async function getMissingAcademicDataAlert(session) {
  const [[{ count }]] = await pool.query(
    `SELECT COUNT(*) AS count FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")}
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND (
       cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
       cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '' OR
       EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = ''))
     )`,
    [session.company_id]
  );
  return { count };
}

/** Same condition as getMissingAcademicDataAlert, but the actual students
 * behind that count — each flag tells the drill-down modal exactly which
 * field is missing, instead of just naming the student. */
function missingAcademicDataRowSql() {
  return `SELECT l.id, l.name, l.phone,
      (cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '') AS missingPredictedGrade,
      (cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '') AS missingPreviousPct,
      EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = '')) AS missingSubjectGrade`;
}
function missingAcademicDataCondition() {
  return `(cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
    cfv_previous_year_percentage.value IS NULL OR cfv_previous_year_percentage.value = '' OR
    EXISTS (SELECT 1 FROM lead_subject_grades lsg WHERE lsg.lead_id = l.id AND lsg.is_active = 1 AND (lsg.predicted_grade IS NULL OR lsg.predicted_grade = '')))`;
}

export async function getMissingAcademicDataLeads(session) {
  const [rows] = await pool.query(
    `${missingAcademicDataRowSql()}
     FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("previous_year_percentage")}
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND ${missingAcademicDataCondition()}
     ORDER BY l.name ASC`,
    [session.company_id]
  );
  return rows;
}

/** Concrete pending/overdue follow-up rows behind getFollowupAlertsByCounsellor's
 * totals — each row names the student, the counsellor who logged it, and
 * when it's due, so the drill-down modal can explain every row at a glance. */
export async function getFollowupAlertLeads(session, { type }) {
  const overdueOnly = type === "overdue";
  const [rows] = await pool.query(
    `SELECT f.id, f.lead_id AS leadId, l.name AS leadName, f.type, f.scheduled_at AS scheduledAt,
       u.id AS counsellorId, u.name AS counsellorName
     FROM lead_followups f
     JOIN leads l ON l.id = f.lead_id
     LEFT JOIN users u ON u.id = f.created_by
     WHERE f.company_id = ? AND f.status = 'Scheduled' ${overdueOnly ? "AND f.scheduled_at < NOW()" : ""}
     ORDER BY f.scheduled_at ASC`,
    [session.company_id]
  );
  return rows;
}

/** Serves both "pending counselling sessions" and "outstanding/overdue
 * counsellor actions" — the same scheduled/overdue split, grouped by
 * whoever logged the follow-up (see schoolAnalytics.js's
 * getCounsellorPerformance for why `created_by`, not `assigned_to`). */
export async function getFollowupAlertsByCounsellor(session) {
  const [counsellors] = await pool.query(
    `SELECT u.id, u.name,
       COALESCE(SUM(f.status='Scheduled'), 0) AS pendingCount,
       COALESCE(SUM(f.status='Scheduled' AND f.scheduled_at < NOW()), 0) AS overdueCount
     FROM users u
     LEFT JOIN roles r ON r.id = u.role_id
     LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id = ?
     WHERE u.company_id = ? AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?))
     GROUP BY u.id, u.name
     HAVING pendingCount > 0
     ORDER BY overdueCount DESC`,
    [session.company_id, session.company_id, NON_COUNSELLOR_ROLE_SLUGS]
  );
  const totals = counsellors.reduce((acc, c) => ({ pending: acc.pending + Number(c.pendingCount), overdue: acc.overdue + Number(c.overdueCount) }), { pending: 0, overdue: 0 });
  return { counsellors, ...totals };
}

function incompleteCareerPlanCondition() {
  return `(cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '' OR
    cfv_stream.value IS NULL OR cfv_stream.value = '' OR
    NOT EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id))`;
}

/** Concrete definition: a student is missing a career plan if they have no
 * predicted grade, no stream, OR have never once been recorded as attending
 * a workshop. `NOT EXISTS` rather than a join+HAVING, to avoid counting a
 * student once per attendance row. */
export async function getIncompleteCareerPlansAlert(session) {
  const [[{ count }]] = await pool.query(
    `SELECT COUNT(*) AS count FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("stream")}
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND ${incompleteCareerPlanCondition()}`,
    [session.company_id]
  );
  return { count };
}

/** Same condition as getIncompleteCareerPlansAlert, but the actual students
 * — each flag tells the drill-down modal exactly why that student matched. */
export async function getIncompleteCareerPlansLeads(session) {
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.phone,
       (cfv_predicted_grade.value IS NULL OR cfv_predicted_grade.value = '') AS missingPredictedGrade,
       (cfv_stream.value IS NULL OR cfv_stream.value = '') AS missingStream,
       NOT EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id) AS neverAttendedWorkshop
     FROM leads l ${singleFieldJoin("predicted_grade")} ${singleFieldJoin("stream")}
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND ${incompleteCareerPlanCondition()}
     ORDER BY l.name ASC`,
    [session.company_id]
  );
  return rows;
}
