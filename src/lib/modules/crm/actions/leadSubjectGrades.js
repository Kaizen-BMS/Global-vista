import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";

/** Splits a free-text "Subjects" value ("Physics, chemistry, biology") into
 * trimmed, deduped (case-insensitively) subject names, in the order they
 * first appear. */
function parseSubjectNames(subjectsText) {
  const seen = new Set();
  const names = [];
  for (const raw of String(subjectsText || "").split(",")) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/**
 * Reconciles a lead's `lead_subject_grades` rows against its current free-text
 * "Subjects" value, whenever that field is saved (see the hook in
 * saveLeadCustomFieldValues, leadCustomFields.js). A subject already graded
 * keeps its grade even if re-typed with different casing/spacing (matched
 * case-insensitively); a subject removed from the text is soft-deactivated
 * (is_active=0), never deleted, so grade history survives a typo-fix; a
 * previously-removed subject that's typed back in is reactivated with its
 * old grade intact rather than starting blank again.
 */
export async function syncLeadSubjectsFromText(session, leadId, subjectsText, actorId) {
  const names = parseSubjectNames(subjectsText);
  const [existing] = await pool.query(
    `SELECT id, subject_name, is_active FROM lead_subject_grades WHERE company_id=? AND lead_id=?`,
    [session.company_id, leadId]
  );
  const existingByKey = new Map(existing.map((r) => [r.subject_name.toLowerCase(), r]));
  const wantedKeys = new Set(names.map((n) => n.toLowerCase()));

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let displayOrder = 0;
    for (const name of names) {
      const row = existingByKey.get(name.toLowerCase());
      if (!row) {
        await conn.query(
          `INSERT INTO lead_subject_grades (company_id, lead_id, subject_name, display_order, is_active, updated_by) VALUES (?,?,?,?,1,?)`,
          [session.company_id, leadId, name, displayOrder, actorId]
        );
      } else if (!row.is_active || row.subject_name !== name) {
        // Reactivate (and/or fix casing/spacing to match the latest text)
        // without touching its grade columns.
        await conn.query(`UPDATE lead_subject_grades SET is_active=1, subject_name=?, display_order=? WHERE id=?`, [name, displayOrder, row.id]);
      } else if (row.display_order !== displayOrder) {
        await conn.query(`UPDATE lead_subject_grades SET display_order=? WHERE id=?`, [displayOrder, row.id]);
      }
      displayOrder++;
    }
    for (const row of existing) {
      if (row.is_active && !wantedKeys.has(row.subject_name.toLowerCase())) {
        await conn.query(`UPDATE lead_subject_grades SET is_active=0 WHERE id=?`, [row.id]);
      }
    }
    await conn.commit();
  } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
}

/** Active subject-grade rows for a lead, ordered for display. Lazily syncs
 * from the lead's current "subjects" custom-field value first when no rows
 * exist yet at all — covers every student created before this feature
 * shipped, with no separate one-off backfill script needed. */
export async function listLeadSubjectGrades(session, leadId) {
  const [[{ cnt }]] = await pool.query(`SELECT COUNT(*) cnt FROM lead_subject_grades WHERE company_id=? AND lead_id=?`, [session.company_id, leadId]);
  if (cnt === 0) {
    const [[subjectsValue]] = await pool.query(
      `SELECT v.value FROM lead_custom_field_values v JOIN lead_custom_fields f ON f.id=v.custom_field_id
       WHERE v.lead_id=? AND v.company_id=? AND f.field_key='subjects' LIMIT 1`,
      [leadId, session.company_id]
    );
    if (subjectsValue?.value) await syncLeadSubjectsFromText(session, leadId, subjectsValue.value, session.id);
  }
  const [rows] = await pool.query(
    `SELECT id, subject_name, predicted_grade, previous_year_percentage, display_order
     FROM lead_subject_grades WHERE company_id=? AND lead_id=? AND is_active=1 ORDER BY display_order ASC, id ASC`,
    [session.company_id, leadId]
  );
  return rows;
}

/** Single-cell update — no "required" concept here (unlike custom fields),
 * so no skipRequiredCheck equivalent is needed. */
export async function updateLeadSubjectGrade(session, leadId, subjectGradeId, { predictedGrade, previousYearPercentage }, actorId) {
  const [[row]] = await pool.query(
    `SELECT id FROM lead_subject_grades WHERE id=? AND company_id=? AND lead_id=? AND is_active=1 LIMIT 1`,
    [subjectGradeId, session.company_id, leadId]
  );
  if (!row) { const e = new Error("Subject not found."); e.status = 404; throw e; }

  const fields = [];
  const params = [];
  if (predictedGrade !== undefined) { fields.push("predicted_grade=?"); params.push(predictedGrade || null); }
  if (previousYearPercentage !== undefined) { fields.push("previous_year_percentage=?"); params.push(previousYearPercentage || null); }
  if (!fields.length) return;
  fields.push("updated_by=?");
  params.push(actorId, subjectGradeId);

  await pool.query(`UPDATE lead_subject_grades SET ${fields.join(", ")} WHERE id=?`, params);
  await logActivity({ userId: actorId, module: "leads", action: "subject_grade_update", entityType: "lead", entityId: leadId, companyId: session.company_id, description: `Updated subject grade for lead #${leadId}` });
}
