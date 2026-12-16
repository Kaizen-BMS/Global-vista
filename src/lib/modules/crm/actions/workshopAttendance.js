import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { NOT_DELETED, paginate } from "@/lib/helpers/db";
import { uploadFile, getFileUrl, deleteFile } from "@/lib/services/StorageService";
import { stampPhotoTimestamp } from "@/lib/modules/crm/actions/sessionMedia";
import { moveToNextStage } from "@/lib/modules/crm/actions/leadStageProgress";
import { updateLeadStage } from "@/lib/modules/crm/actions/leads";
import { listResourcesUsed } from "@/lib/modules/crm/actions/resources";

const MEDIA_MAX_SIZE_BYTES = 15 * 1024 * 1024; // one photo or one ~30s clip
const MEDIA_MIME_TYPE = { "image/jpeg": "photo", "video/webm": "video" };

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

export async function createWorkshopSession(session, { title, stageName, scheduledAt, notes, locationLat, locationLng }, actorId) {
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }
  if (!scheduledAt) { const e = new Error("Scheduled date/time is required."); e.status = 400; throw e; }

  const [result] = await pool.query(
    `INSERT INTO workshop_sessions (company_id, title, stage_name, scheduled_at, location_lat, location_lng, notes, created_by, updated_by)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [session.company_id, trimmedTitle, stageName || null, new Date(scheduledAt), locationLat ?? null, locationLng ?? null, notes || null, actorId, actorId]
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
 * a workshop tied to "Introductory" invites students currently on that
 * stage) — otherwise every active student, for an ad hoc session. A brand
 * new/never-engaged student has no Counselling stage at all yet (stage IS
 * NULL, "Not Started") rather than defaulting onto "Introductory" — they
 * still belong on this roster (being invited here is literally what
 * sends them into Introductory, see saveWorkshopAttendance below), so the
 * filter matches either the exact stage or NULL. */
export async function getWorkshopSessionDetail(session, workshopSessionId) {
  const workshopSession = await assertWorkshopSessionOwned(session, workshopSessionId);
  const stageFilter = workshopSession.stage_name ? "AND (l.stage = ? OR l.stage IS NULL)" : "";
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
  const media = await listWorkshopMedia(session, workshopSessionId);
  const resourcesUsed = await listResourcesUsed(session, "workshop", workshopSessionId);
  return { session: workshopSession, roster, media, resourcesUsed };
}

export async function saveWorkshopAttendance(session, workshopSessionId, rows, actorId) {
  const workshopSession = await assertWorkshopSessionOwned(session, workshopSessionId);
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

  // Being put on an Introductory Workshop roster at all is what sends a
  // "Not Started" (stage IS NULL) student into "Introductory" — the
  // school has now actually engaged them, which is the whole point of
  // not defaulting everyone there automatically. Completing the
  // workshop (attended) is what's supposed to move them OFF that stage
  // next — without this, the same students keep showing up on every
  // later Introductory Workshop roster, and nobody ever becomes visible
  // to the Micro-Group candidate picker (see listCandidateStudentsForTheme's
  // stage check). Only workshops created against one specific stage can
  // auto-advance (an "invite every active student" ad hoc workshop has
  // no single stage to move students off), and a student already past
  // that stage just silently stays put rather than blocking the rest of
  // the save.
  if (workshopSession.stage_name) {
    for (const row of rows) {
      try {
        const [[lead]] = await pool.query(`SELECT stage FROM leads WHERE id=? AND company_id=?`, [row.leadId, session.company_id]);
        if (!lead) continue;
        let stage = lead.stage;
        if (stage === null) {
          await updateLeadStage(session, row.leadId, workshopSession.stage_name, actorId);
          stage = workshopSession.stage_name;
        }
        if (row.studentAttended && stage === workshopSession.stage_name) {
          await moveToNextStage(session, row.leadId, actorId);
        }
      } catch { /* already on the last stage, or not a school session — leave them where they are */ }
    }
  }

  await logActivity({ userId: actorId, module: "leads", action: "workshop_attendance_save", entityType: "workshop_session", entityId: workshopSessionId, companyId: session.company_id, description: `Recorded attendance for ${rows.length} student(s)` });
}

/**
 * Camera-verified proof the workshop happened — same server-timestamp
 * rationale as counselling_session_media, but ONE row per capture, never
 * fanned out per attendee: a workshop's roster can be the whole school,
 * so there's no per-student shareable link here, just a record the
 * counsellor (and GVE) can browse on the workshop's own page.
 */
export async function captureWorkshopMedia(session, { workshopSessionId, buffer, mimeType, fileName, mediaKind }, actorId) {
  const mediaType = mediaKind === "screen" ? "screen" : MEDIA_MIME_TYPE[mimeType];
  if (!mediaType) { const e = new Error("Only JPEG photos and WebM clips are accepted."); e.status = 400; throw e; }
  await assertWorkshopSessionOwned(session, workshopSessionId);

  const capturedAt = new Date();
  let finalBuffer = buffer;
  if (mediaType === "photo" || mediaType === "screen") {
    try { finalBuffer = await stampPhotoTimestamp(buffer, capturedAt); }
    catch (err) { console.error("Photo timestamp stamping failed, storing unstamped:", err.message); }
  }

  const { key } = await uploadFile({
    companyId: session.company_id,
    category: "counselling-media",
    buffer: finalBuffer,
    fileName: fileName || `capture.${mediaType === "video" ? "webm" : "jpg"}`,
    mimeType,
    maxSizeBytes: MEDIA_MAX_SIZE_BYTES,
  });

  const [result] = await pool.query(
    `INSERT INTO workshop_session_media (company_id, workshop_session_id, media_type, file_url, captured_at, created_by)
     VALUES (?,?,?,?,?,?)`,
    [session.company_id, workshopSessionId, mediaType, key, capturedAt, actorId]
  );
  await logActivity({ userId: actorId, module: "leads", action: "workshop_media_capture", entityType: "workshop_session", entityId: workshopSessionId, companyId: session.company_id, description: `Captured a ${mediaType} during the workshop` });
  return { id: result.insertId, mediaType };
}

export async function deleteWorkshopMediaItem(session, workshopSessionId, mediaId) {
  const [[row]] = await pool.query(
    `SELECT file_url FROM workshop_session_media WHERE id = ? AND workshop_session_id = ? AND company_id = ?`,
    [mediaId, workshopSessionId, session.company_id]
  );
  if (!row) { const e = new Error("Media not found."); e.status = 404; throw e; }
  await pool.query(`DELETE FROM workshop_session_media WHERE id = ? AND company_id = ?`, [mediaId, session.company_id]);
  deleteFile(row.file_url).catch((err) => console.error("Workshop media delete failed:", err.message));
}

export async function listWorkshopMedia(session, workshopSessionId) {
  const [rows] = await pool.query(
    `SELECT id, media_type AS mediaType, file_url AS fileUrl, captured_at AS capturedAt
     FROM workshop_session_media WHERE workshop_session_id = ? AND company_id = ? ORDER BY captured_at ASC`,
    [workshopSessionId, session.company_id]
  );
  const items = [];
  for (const r of rows) {
    items.push({ id: r.id, mediaType: r.mediaType, capturedAt: r.capturedAt, url: await getFileUrl(r.fileUrl, 600, "inline") });
  }
  return items;
}

export async function deleteWorkshopSession(session, workshopSessionId, actorId) {
  await assertWorkshopSessionOwned(session, workshopSessionId);
  await pool.query(`UPDATE workshop_sessions SET is_deleted=1, updated_by=? WHERE id=? AND company_id=?`, [actorId, workshopSessionId, session.company_id]);
}

/** The explicit "we're done" action a Micro-Group/Individual session
 * already had — Introductory Workshops only had attendance-taking, with
 * no clear signal the counsellor had actually finished running it. */
export async function completeWorkshopSession(session, workshopSessionId, actorId) {
  const workshopSession = await assertWorkshopSessionOwned(session, workshopSessionId);
  if (workshopSession.completed_at) { const e = new Error("This workshop is already marked completed."); e.status = 400; throw e; }
  await pool.query(`UPDATE workshop_sessions SET completed_at = CURRENT_TIMESTAMP, updated_by = ? WHERE id = ? AND company_id = ?`, [actorId, workshopSessionId, session.company_id]);
  await logActivity({ userId: actorId, module: "leads", action: "workshop_complete", entityType: "workshop_session", entityId: workshopSessionId, companyId: session.company_id, description: `Completed workshop "${workshopSession.title}"` });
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
