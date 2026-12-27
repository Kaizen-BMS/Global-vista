import "server-only";
import { pool } from "@/lib/db";
import { NOT_DELETED } from "@/lib/helpers/db";
import { getMissingAcademicDataAlert, getFollowupAlertsByCounsellor, getIncompleteCareerPlansAlert } from "@/lib/modules/crm/actions/insightsAlerts";
import { getAcademicProfiling, getCounsellorAllocation, NON_COUNSELLOR_ROLE_SLUGS } from "@/lib/modules/crm/actions/schoolAnalytics";
import { getProjectMilestoneSummary } from "@/lib/modules/crm/actions/projectMilestones";
import { JOINED_LABEL, NOT_RECORDED_LABEL } from "@/lib/modules/crm/actions/udaanStatistics";
import { COUNSELLING_STAGES } from "@/lib/modules/crm/constants/counsellingStages";

const NOT_STARTED_LABEL = "Not Started";

/**
 * Project UDAAN's own government-facing numbers — the stage-by-stage
 * pipeline (Introductory → Micro Group Workshop → Group Workshop 2 →
 * 1 to 1 Counselling), how many of each TYPE of session actually ran
 * this month (Introductory Workshop sessions are counted separately,
 * in `workshops` above — this covers the two counselling_sessions
 * types), career-choice intake completion, AI Career Research usage,
 * and final outcomes — folded into both the Daily/Monthly reports
 * instead of a separate page, since this is what actually goes into a
 * Punjab Govt status report for this project. `companyIds` lets the
 * aggregated (GVE) counterpart reuse this with an IN (?) list; a single
 * school passes its own one-company array.
 */
export async function getCounsellingProgressSummary(companyIds, { year, month } = {}) {
  const [
    [stageRows],
    [[sessionCounts]],
    [[{ careerChoicesCaptured }]],
    [[{ aiComparisonsGenerated }]],
    [outcomeRows],
  ] = await Promise.all([
    pool.query(
      `SELECT COALESCE(l.stage, '${NOT_STARTED_LABEL}') AS stage, COUNT(*) AS count
       FROM leads l WHERE l.company_id IN (?) AND l.${NOT_DELETED} GROUP BY COALESCE(l.stage, '${NOT_STARTED_LABEL}')`,
      [companyIds]
    ),
    pool.query(
      `SELECT
         COALESCE(SUM(s.session_type = 'micro_group' AND g.stage_name = 'Micro Group Workshop'), 0) AS microGroupCompleted,
         COALESCE(SUM(s.session_type = 'micro_group' AND g.stage_name = 'Group Workshop 2'), 0) AS groupWorkshop2Completed,
         COALESCE(SUM(s.session_type = 'individual'), 0) AS individualCompleted
       FROM counselling_sessions s LEFT JOIN counselling_groups g ON g.id = s.group_id
       WHERE s.company_id IN (?) AND s.status = 'completed' AND YEAR(s.completed_at) = ? AND MONTH(s.completed_at) = ?`,
      [companyIds, year, month]
    ),
    pool.query(
      `SELECT COUNT(*) AS careerChoicesCaptured FROM (
         SELECT v.lead_id FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id = v.custom_field_id
         WHERE f.company_id IN (?) AND f.field_key IN ('career_choice_1', 'career_choice_2', 'career_choice_3') AND v.value <> ''
         GROUP BY v.lead_id HAVING COUNT(DISTINCT f.field_key) = 3
       ) x`,
      [companyIds]
    ),
    pool.query(
      `SELECT COUNT(*) AS aiComparisonsGenerated FROM counselling_sessions
       WHERE company_id IN (?) AND session_type = 'individual' AND ai_comparison_json IS NOT NULL
         AND YEAR(ai_comparison_generated_at) = ? AND MONTH(ai_comparison_generated_at) = ?`,
      [companyIds, year, month]
    ),
    pool.query(
      `SELECT COALESCE(cfv.value, '${NOT_RECORDED_LABEL}') AS outcome, COUNT(*) AS count
       FROM leads l LEFT JOIN lead_custom_field_values cfv ON cfv.lead_id = l.id
         AND cfv.custom_field_id IN (SELECT id FROM lead_custom_fields WHERE company_id IN (?) AND field_key = 'final_outcome' AND is_deleted = 0)
       WHERE l.company_id IN (?) AND l.${NOT_DELETED} GROUP BY outcome`,
      [companyIds, companyIds]
    ),
  ]);

  const stageByName = Object.fromEntries(stageRows.map((r) => [r.stage, r.count]));
  const stageDistribution = [...COUNSELLING_STAGES, NOT_STARTED_LABEL].map((stage) => ({ stage, count: stageByName[stage] || 0 }));
  // Sum the raw rows, not stageDistribution — a lead whose stage isn't one of
  // the known labels (e.g. a non-counselling pipeline stage) must still count
  // toward the total, or totalStudents silently disagrees with outcomeRows'
  // unfiltered total and `recorded` goes negative.
  const totalStudents = stageRows.reduce((s, r) => s + Number(r.count), 0);

  const joined = outcomeRows.find((r) => r.outcome === JOINED_LABEL)?.count || 0;
  const notRecorded = outcomeRows.find((r) => r.outcome === NOT_RECORDED_LABEL)?.count || 0;
  const recorded = totalStudents - notRecorded;

  return {
    totalStudents,
    stageDistribution,
    sessionsThisMonth: {
      microGroupWorkshop: Number(sessionCounts.microGroupCompleted),
      groupWorkshop2: Number(sessionCounts.groupWorkshop2Completed),
      individualCounselling: Number(sessionCounts.individualCompleted),
    },
    careerChoicesCaptured,
    aiComparisonsGenerated,
    outcomes: { total: totalStudents, recorded, joined, joinedPct: recorded > 0 ? Math.round((joined / recorded) * 1000) / 10 : null },
  };
}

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
    academicProfiling, counsellorAllocation, milestoneSummary, counsellingProgress,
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
    getCounsellingProgressSummary([session.company_id], { year: y, month: m }),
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
    counsellingProgress,
  };
}
