import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { NOT_DELETED, paginate } from "@/lib/helpers/db";

/**
 * Schools-only. A counsellor creates one "occurrence" of a group workshop
 * (optionally tied to a pipeline stage name), then records which invited
 * students — and separately, their parents — actually attended. Roster
 * visibility is deliberately company-wide, not RLS-restricted to "my own
 * assigned leads": a group workshop is attended by every invited student
 * regardless of who they're assigned to, so whoever runs it needs to see
 * everyone, not just their own.
 */

export async function listWorkshopSessions(session, { page = 1, pageSize = 20 } = {}) {
  const { limit, offset, page: p, pageSize: size } = paginate({ page, pageSize });
  const [rows] = await pool.query(
    `SELECT ws.*, (SELECT COUNT(*) FROM workshop_attendance wa WHERE wa.workshop_session_id = ws.id) AS recordedCount
     FROM workshop_sessions ws WHERE ws.company_id = ? AND ws.is_deleted = 0
     ORDER BY ws.scheduled_at DESC LIMIT ? OFFSET ?`,
    [session.company_id, limit, offset]
  );
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM workshop_sessions WHERE company_id = ? AND is_deleted = 0`, [session.company_id]);
  return { sessions: rows, total, page: p, pageSize: size };
}

export async function createWorkshopSession(session, { title, stageName, scheduledAt, notes }, actorId) {
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }
  if (!scheduledAt) { const e = new Error("Scheduled date/time is required."); e.status = 400; throw e; }

  const [result] = await pool.query(
    `INSERT INTO workshop_sessions (company_id, title, stage_name, scheduled_at, notes, created_by, updated_by)
     VALUES (?,?,?,?,?,?,?)`,
    [session.company_id, trimmedTitle, stageName || null, new Date(scheduledAt), notes || null, actorId, actorId]
  );
  await logActivity({ userId: actorId, module: "leads", action: "workshop_session_create", entityType: "workshop_session", entityId: result.insertId, companyId: session.company_id, description: `Created workshop session "${trimmedTitle}"` });
  return result.insertId;
}

async function assertWorkshopSessionOwned(session, workshopSessionId) {
  const [[row]] = await pool.query(`SELECT * FROM workshop_sessions WHERE id=? AND company_id=? AND is_deleted=0 LIMIT 1`, [workshopSessionId, session.company_id]);
  if (!row) { const e = new Error("Workshop session not found."); e.status = 404; throw e; }
  return row;
}

/** Roster = every active (non-deleted) student in this company, pre-filtered
 * to the session's own `stage_name` when it was given one (the common case:
 * a workshop tied to "Group Workshop 1" only invites students currently on
 * that stage) — otherwise every active student, for an ad hoc session. */
export async function getWorkshopSessionDetail(session, workshopSessionId) {
  const workshopSession = await assertWorkshopSessionOwned(session, workshopSessionId);
  const stageFilter = workshopSession.stage_name ? "AND l.stage = ?" : "";
  const params = workshopSession.stage_name ? [session.company_id, workshopSessionId, workshopSession.stage_name] : [session.company_id, workshopSessionId];
  const [roster] = await pool.query(
    `SELECT l.id AS leadId, l.name, l.stage,
            (SELECT lcfv.value FROM lead_custom_field_values lcfv JOIN lead_custom_fields lcf ON lcf.id = lcfv.custom_field_id
             WHERE lcf.field_key = 'class' AND lcf.company_id = l.company_id AND lcfv.lead_id = l.id LIMIT 1) AS class,
            COALESCE(wa.student_attended, 0) AS studentAttended, COALESCE(wa.parent_attended, 0) AS parentAttended
     FROM leads l
     LEFT JOIN workshop_attendance wa ON wa.workshop_session_id = ? AND wa.lead_id = l.id
     WHERE l.company_id = ? AND l.${NOT_DELETED} ${stageFilter}
     ORDER BY l.name ASC`,
    workshopSession.stage_name ? [workshopSessionId, session.company_id, workshopSession.stage_name] : [workshopSessionId, session.company_id]
  );
  return { session: workshopSession, roster };
}

export async function saveWorkshopAttendance(session, workshopSessionId, rows, actorId) {
  await assertWorkshopSessionOwned(session, workshopSessionId);
  if (!Array.isArray(rows) || !rows.length) return;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const row of rows) {
      await conn.query(
        `INSERT INTO workshop_attendance (company_id, workshop_session_id, lead_id, student_attended, parent_attended, recorded_by)
         VALUES (?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE student_attended=VALUES(student_attended), parent_attended=VALUES(parent_attended), recorded_by=VALUES(recorded_by), recorded_at=NOW()`,
        [session.company_id, workshopSessionId, row.leadId, row.studentAttended ? 1 : 0, row.parentAttended ? 1 : 0, actorId]
      );
    }
    await conn.commit();
  } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }

  await logActivity({ userId: actorId, module: "leads", action: "workshop_attendance_save", entityType: "workshop_session", entityId: workshopSessionId, companyId: session.company_id, description: `Recorded attendance for ${rows.length} student(s)` });
}

export async function deleteWorkshopSession(session, workshopSessionId, actorId) {
  await assertWorkshopSessionOwned(session, workshopSessionId);
  await pool.query(`UPDATE workshop_sessions SET is_deleted=1, updated_by=? WHERE id=? AND company_id=?`, [actorId, workshopSessionId, session.company_id]);
}

export async function getWorkshopAttendanceSummary(session) {
  const [rows] = await pool.query(
    `SELECT ws.id, ws.title, ws.scheduled_at,
            COUNT(wa.id) AS invited,
            COALESCE(SUM(wa.student_attended), 0) AS studentsAttended,
            COALESCE(SUM(wa.parent_attended), 0) AS parentsAttended
     FROM workshop_sessions ws LEFT JOIN workshop_attendance wa ON wa.workshop_session_id = ws.id
     WHERE ws.company_id = ? AND ws.is_deleted = 0
     GROUP BY ws.id ORDER BY ws.scheduled_at DESC`,
    [session.company_id]
  );
  return rows;
}
