import "server-only";
import { pool } from "@/lib/db";
import { NOT_DELETED } from "@/lib/helpers/db";
import { getMissingAcademicDataAlert, getFollowupAlertsByCounsellor, getIncompleteCareerPlansAlert } from "@/lib/modules/crm/actions/insightsAlerts";
import { getAcademicProfiling, getCounsellorAllocation, NON_COUNSELLOR_ROLE_SLUGS } from "@/lib/modules/crm/actions/schoolAnalytics";
import { getProjectMilestoneSummary } from "@/lib/modules/crm/actions/projectMilestones";

/**
 * Single-company ("Principal") side of the Daily Summary / Monthly MSR
 * reports — live-calculated over a date/month range (no stored snapshots;
 * the user explicitly chose this over a frozen-history cron+table design).
 * Same whole-company, permission-gated scoping as schoolAnalytics.js.
 */

// A literal "CURDATE()" is a hardcoded SQL fragment, never user input — same
// safety reasoning singleFieldJoin (schoolAnalytics.js) documents for its
// own hardcoded identifiers. A caller-given date is always bound as `?`.
// Exported for companySwitch.js's aggregated counterpart to reuse.
export function resolveDateFilter(date) {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return { expr: "?", param: date, isToday: false };
  return { expr: "CURDATE()", param: null, isToday: true };
}

export async function getDailySummaryReport(session, { date } = {}) {
  const { expr, param, isToday } = resolveDateFilter(date);
  const p = (...extra) => (param !== null ? [...extra, param] : extra);

  const [
    [[{ newStudents }]],
    [[{ sessionsCompleted }]],
    [[{ sessionsScheduled }]],
    [[{ workshopsHeld }]],
    [[attendance]],
    [[{ milestonesCompleted }]],
    [[{ academicDataUpdates }]],
  ] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS newStudents FROM leads l WHERE l.company_id = ? AND l.${NOT_DELETED} AND DATE(l.created_at) = ${expr}`, p(session.company_id)),
    pool.query(`SELECT COUNT(*) AS sessionsCompleted FROM lead_followups f WHERE f.company_id = ? AND f.status = 'Completed' AND DATE(COALESCE(f.completed_at, f.scheduled_at)) = ${expr}`, p(session.company_id)),
    pool.query(`SELECT COUNT(*) AS sessionsScheduled FROM lead_followups f WHERE f.company_id = ? AND DATE(f.scheduled_at) = ${expr}`, p(session.company_id)),
    pool.query(`SELECT COUNT(*) AS workshopsHeld FROM workshop_sessions ws WHERE ws.company_id = ? AND ws.is_deleted = 0 AND DATE(ws.scheduled_at) = ${expr}`, p(session.company_id)),
    pool.query(
      `SELECT COUNT(*) AS invited, COALESCE(SUM(wa.student_attended), 0) AS studentsAttended, COALESCE(SUM(wa.parent_attended), 0) AS parentsAttended
       FROM workshop_attendance wa WHERE wa.company_id = ? AND DATE(wa.recorded_at) = ${expr}`,
      p(session.company_id)
    ),
    pool.query(`SELECT COUNT(*) AS milestonesCompleted FROM project_milestones pm WHERE pm.company_id = ? AND pm.is_deleted = 0 AND DATE(pm.completed_at) = ${expr}`, p(session.company_id)),
    pool.query(
      `SELECT COUNT(DISTINCT lead_id) AS academicDataUpdates FROM (
         SELECT v.lead_id FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id
           WHERE f.company_id = ? AND f.field_key IN ('predicted_grade', 'previous_year_percentage') AND DATE(v.updated_at) = ${expr}
         UNION
         SELECT lsg.lead_id FROM lead_subject_grades lsg WHERE lsg.company_id = ? AND DATE(lsg.updated_at) = ${expr}
       ) touched`,
      param !== null ? [session.company_id, param, session.company_id, param] : [session.company_id, session.company_id]
    ),
  ]);

  const alerts = isToday
    ? await (async () => {
        const [missingAcademicAlert, followupAlerts, incompleteCareerPlansAlert] = await Promise.all([
          getMissingAcademicDataAlert(session),
          getFollowupAlertsByCounsellor(session),
          getIncompleteCareerPlansAlert(session),
        ]);
        return { missingAcademicCount: missingAcademicAlert.count, followupAlerts, incompleteCareerPlansCount: incompleteCareerPlansAlert.count };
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

function resolveYearMonth(year, month) {
  const now = new Date();
  const y = Number(year) || now.getFullYear();
  const m = Number(month) || now.getMonth() + 1;
  return { y, m };
}

export async function getMonthlyMsrReport(session, { year, month } = {}) {
  const { y, m } = resolveYearMonth(year, month);
  const base = [session.company_id, y, m];

  const [
    [[{ newStudents }]],
    [[{ sessionsCompleted }]],
    [[{ sessionsScheduled }]],
    [[workshops]],
    [[{ milestonesCompleted }]],
    [[{ academicDataUpdates }]],
    [counsellors],
    academicProfiling, counsellorAllocation, milestoneSummary,
  ] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS newStudents FROM leads l WHERE l.company_id = ? AND l.${NOT_DELETED} AND YEAR(l.created_at) = ? AND MONTH(l.created_at) = ?`, base),
    pool.query(`SELECT COUNT(*) AS sessionsCompleted FROM lead_followups f WHERE f.company_id = ? AND f.status = 'Completed' AND YEAR(COALESCE(f.completed_at, f.scheduled_at)) = ? AND MONTH(COALESCE(f.completed_at, f.scheduled_at)) = ?`, base),
    pool.query(`SELECT COUNT(*) AS sessionsScheduled FROM lead_followups f WHERE f.company_id = ? AND YEAR(f.scheduled_at) = ? AND MONTH(f.scheduled_at) = ?`, base),
    pool.query(
      `SELECT COUNT(DISTINCT ws.id) AS sessionCount, COUNT(wa.id) AS invited,
         COALESCE(SUM(wa.student_attended), 0) AS studentsAttended, COALESCE(SUM(wa.parent_attended), 0) AS parentsAttended
       FROM workshop_sessions ws LEFT JOIN workshop_attendance wa ON wa.workshop_session_id = ws.id
       WHERE ws.company_id = ? AND ws.is_deleted = 0 AND YEAR(ws.scheduled_at) = ? AND MONTH(ws.scheduled_at) = ?`,
      base
    ),
    pool.query(`SELECT COUNT(*) AS milestonesCompleted FROM project_milestones pm WHERE pm.company_id = ? AND pm.is_deleted = 0 AND YEAR(pm.completed_at) = ? AND MONTH(pm.completed_at) = ?`, base),
    pool.query(
      `SELECT COUNT(DISTINCT lead_id) AS academicDataUpdates FROM (
         SELECT v.lead_id FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id
           WHERE f.company_id = ? AND f.field_key IN ('predicted_grade', 'previous_year_percentage') AND YEAR(v.updated_at) = ? AND MONTH(v.updated_at) = ?
         UNION
         SELECT lsg.lead_id FROM lead_subject_grades lsg WHERE lsg.company_id = ? AND YEAR(lsg.updated_at) = ? AND MONTH(lsg.updated_at) = ?
       ) touched`,
      [session.company_id, y, m, session.company_id, y, m]
    ),
    pool.query(
      `SELECT u.id, u.name,
         COALESCE(SUM(f.status = 'Completed' AND YEAR(COALESCE(f.completed_at, f.scheduled_at)) = ? AND MONTH(COALESCE(f.completed_at, f.scheduled_at)) = ?), 0) AS sessionsCompleted
       FROM users u LEFT JOIN roles r ON r.id = u.role_id LEFT JOIN lead_followups f ON f.created_by = u.id AND f.company_id = ?
       WHERE u.company_id = ? AND u.is_deleted = 0 AND u.status = 'active' AND (r.slug IS NULL OR r.slug NOT IN (?))
       GROUP BY u.id, u.name ORDER BY sessionsCompleted DESC`,
      [y, m, session.company_id, session.company_id, NON_COUNSELLOR_ROLE_SLUGS]
    ),
    getAcademicProfiling(session),
    getCounsellorAllocation(session),
    getProjectMilestoneSummary(session),
  ]);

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
      milestoneCompletionPct: milestoneSummary.completionPct,
    },
  };
}
