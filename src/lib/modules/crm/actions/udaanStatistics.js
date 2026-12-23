import "server-only";
import { pool } from "@/lib/db";
import { NOT_DELETED } from "@/lib/helpers/db";
import { singleFieldJoin, buildAnalyticsFilterSql } from "@/lib/modules/crm/actions/schoolAnalytics";

export const JOINED_LABEL = "Joined Higher Education";
export const NOT_RECORDED_LABEL = "Not Recorded";

/** Turns [{ groupLabel, outcome, count }] into one row per group with a
 * joined-% computed ONLY against students who have a recorded outcome at
 * all — "Not Recorded" students (results not out yet / not filled in)
 * dilute nothing, they're just not counted as decided either way. */
export function summarizeOutcomeRows(rows, groupKey) {
  const groups = new Map();
  for (const r of rows) {
    const key = r[groupKey];
    if (!groups.has(key)) groups.set(key, { group: key, total: 0, joined: 0, recorded: 0 });
    const g = groups.get(key);
    g.total += r.count;
    if (r.outcome !== NOT_RECORDED_LABEL) g.recorded += r.count;
    if (r.outcome === JOINED_LABEL) g.joined += r.count;
  }
  return [...groups.values()]
    .map((g) => ({ ...g, joinedPct: g.recorded > 0 ? Math.round((g.joined / g.recorded) * 1000) / 10 : null }))
    .sort((a, b) => a.group.localeCompare(b.group));
}

/**
 * Project UDAAN's final outcome metric — % of students who went on to
 * higher education, split by gender and by stream — bucketed in JS from
 * the `final_outcome` custom field's own controlled vocabulary (select,
 * not free text), never a raw SQL string match on something a counsellor
 * could have mistyped.
 */
export async function getProjectUdaanStats(session, filters = {}) {
  const { where: filterWhere, params: filterParams } = buildAnalyticsFilterSql(filters);
  const whereSql = [`l.company_id = ?`, `l.${NOT_DELETED}`, ...filterWhere].join(" AND ");
  const params = [session.company_id, ...filterParams];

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
  const careerComparisonsGenerated = await getCareerComparisonsGeneratedCount([session.company_id]);

  return {
    total, joined, recorded, joinedPct, byOutcome, careerComparisonsGenerated,
    byGender: summarizeOutcomeRows(genderRows, "groupLabel"),
    byStream: summarizeOutcomeRows(streamRows, "groupLabel"),
  };
}

/** Reflection of the UDAAN AI Career Research feature on the Project
 * Outcomes report — how many Individual Counselling sessions have an
 * actual generated comparison on record, across the given companies. */
export async function getCareerComparisonsGeneratedCount(companyIds) {
  const [[{ count }]] = await pool.query(
    `SELECT COUNT(*) AS count FROM counselling_sessions WHERE company_id IN (?) AND session_type = 'individual' AND ai_comparison_json IS NOT NULL`,
    [companyIds]
  );
  return count;
}
