import "server-only";
import crypto from "crypto";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { NOT_DELETED } from "@/lib/helpers/db";
import { listSessionMedia } from "@/lib/modules/crm/actions/sessionMedia";
import { listResourcesUsed } from "@/lib/modules/crm/actions/resources";
import { getLeadCustomFieldValues, saveLeadCustomFieldValues } from "@/lib/modules/crm/actions/leadCustomFields";
import { updateLeadStage } from "@/lib/modules/crm/actions/leads";
import { generateCareerComparison } from "@/lib/ai/careerResearch";
import { buildCareerComparisonPdf } from "@/lib/ai/careerComparisonPdf";
import { uploadFile, deleteFile, getFileUrl } from "@/lib/services/StorageService";
import { INDIVIDUAL_STAGE, MICRO_GROUP_STAGES } from "@/lib/modules/crm/constants/counsellingStages";

const SESSION_TYPES = new Set(["micro_group", "individual"]);
const CAREER_CHOICE_KEYS = ["career_choice_1", "career_choice_2", "career_choice_3"];

// The UDAAN AI Career Research form's own fields (Individual Counselling
// only) — each maps straight onto an existing Student Information custom
// field, so editing it here also updates the Students list/table (same
// field, same id), instead of keeping a second, disconnected copy of this
// data just for the AI form.
const INDIVIDUAL_INTAKE_FIELD_KEYS = {
  class: "class", stream: "stream", subjects: "subjects",
  previousMarks: "previous_year_percentage", predictedMarks: "predicted_percentage",
  careerChoice1: "career_choice_1", careerChoice2: "career_choice_2", careerChoice3: "career_choice_3",
};

/** Pre-fills the AI Career Research form with whatever's already on the
 * lead's own profile (Students list columns and the generic custom-field
 * panel both read the SAME values). */
export async function getIndividualIntakeFields(session, leadId) {
  const values = await getLeadCustomFieldValues(session, leadId);
  const byKey = Object.fromEntries(values.map((v) => [v.field_key, v.value]));
  const out = {};
  for (const [formKey, fieldKey] of Object.entries(INDIVIDUAL_INTAKE_FIELD_KEYS)) out[formKey] = byKey[fieldKey] || "";
  return out;
}

/** Saves the AI Career Research form's fields back onto the lead's own
 * Student Information custom fields — so a counsellor editing Class/
 * Stream/Subjects/marks/Career Choices here to run a fresh comparison
 * keeps the Students table (and every school/GVE view of it) in sync,
 * the same one-way-of-truth reasoning as saveLeadCareerChoices below. */
async function saveIndividualIntakeFields(session, leadId, formValues, actorId) {
  const wantedKeys = Object.values(INDIVIDUAL_INTAKE_FIELD_KEYS);
  const [fields] = await pool.query(
    `SELECT id, field_key FROM lead_custom_fields WHERE company_id = ? AND field_key IN (?) AND is_deleted = 0`,
    [session.company_id, wantedKeys]
  );
  const idByKey = Object.fromEntries(fields.map((f) => [f.field_key, f.id]));
  const values = {};
  for (const [formKey, fieldKey] of Object.entries(INDIVIDUAL_INTAKE_FIELD_KEYS)) {
    if (!(formKey in formValues) || !idByKey[fieldKey]) continue;
    values[idByKey[fieldKey]] = formValues[formKey] ?? "";
  }
  if (Object.keys(values).length) {
    await saveLeadCustomFieldValues(session, leadId, values, actorId, { skipRequiredCheck: true });
  }
}

/** A student is only eligible for Individual Counselling once their own
 * pipeline Stage (the same Stage the Students list shows) has actually
 * reached "1 to 1 Counselling" — the stage a student only lands on after
 * passing through both Micro Group Workshop and Group Workshop 2, each
 * of which already requires their three career choices to be filled in
 * before advanceGroupMemberStage will move them (see that function).
 * Students and Counselling share this one stage value now instead of
 * Counselling keeping its own separate "did they finish a micro_group
 * session" eligibility record. */
async function isEligibleForIndividualCounselling(session, leadId) {
  const [[row]] = await pool.query(
    `SELECT id FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED} AND stage = ?`,
    [leadId, session.company_id, INDIVIDUAL_STAGE]
  );
  return !!row;
}

export async function listEligibleIndividualCandidates(session, query) {
  const like = `%${query}%`;
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.phone FROM leads l
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND l.stage = ? AND (l.name LIKE ? OR l.phone LIKE ?)
     ORDER BY l.name ASC LIMIT 20`,
    [session.company_id, INDIVIDUAL_STAGE, like, like]
  );
  return rows;
}

async function seedAttendance(sessionId, leadIds) {
  for (const leadId of leadIds) {
    await pool.query(`INSERT IGNORE INTO counselling_session_attendance (session_id, lead_id) VALUES (?,?)`, [sessionId, leadId]);
  }
}

export async function startSession(session, { sessionType, groupId, leadId, locationLat, locationLng }, actorId) {
  if (!SESSION_TYPES.has(sessionType)) { const e = new Error("Invalid session type."); e.status = 400; throw e; }

  let attendeeIds = [];
  if (sessionType === "micro_group") {
    if (!groupId) { const e = new Error("A group is required for a Micro-Group session."); e.status = 400; throw e; }
    const [[group]] = await pool.query(`SELECT id FROM counselling_groups WHERE id = ? AND company_id = ? AND is_deleted = 0`, [groupId, session.company_id]);
    if (!group) { const e = new Error("Group not found."); e.status = 404; throw e; }
    const [members] = await pool.query(`SELECT lead_id FROM counselling_group_members WHERE group_id = ?`, [groupId]);
    attendeeIds = members.map((m) => m.lead_id);
  } else {
    if (!leadId) { const e = new Error("A student is required for an Individual Counselling session."); e.status = 400; throw e; }
    const [[lead]] = await pool.query(`SELECT id FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [leadId, session.company_id]);
    if (!lead) { const e = new Error("Student not found."); e.status = 404; throw e; }
    if (!(await isEligibleForIndividualCounselling(session, leadId))) {
      const e = new Error(`This student isn't on the "${INDIVIDUAL_STAGE}" stage yet — they must be moved through both rounds of group workshops first before Individual Counselling.`);
      e.status = 400;
      throw e;
    }
    attendeeIds = [leadId];
  }

  const [result] = await pool.query(
    `INSERT INTO counselling_sessions (company_id, session_type, group_id, lead_id, counsellor_id, location_lat, location_lng, created_by)
     VALUES (?,?,?,?,?,?,?,?)`,
    [session.company_id, sessionType, sessionType === "micro_group" ? groupId : null, sessionType === "individual" ? leadId : null, actorId, locationLat ?? null, locationLng ?? null, actorId]
  );
  await seedAttendance(result.insertId, attendeeIds);
  await logActivity({ userId: actorId, module: "counselling", action: "session_start", entityType: "counselling_session", entityId: result.insertId, companyId: session.company_id, description: `Started a ${sessionType === "micro_group" ? "Micro-Group" : "Individual"} counselling session` });
  return result.insertId;
}

export async function setSessionAttendance(session, sessionId, leadId, attended, actorId) {
  // Must stay gated on the session still being "in_progress" — a
  // completed session's attendance can no longer be flipped, because
  // completeSession's own "everyone present has been moved to the next
  // stage" check only ever runs once, at completion time. An attendance
  // edit afterwards used to be accepted silently, letting a student show
  // as "present" forever without ever actually being advanced (this is
  // exactly what happened to Priya Anand / lead 71 in session 145 on
  // 2026-12-23 — marked absent right before completing, then flipped
  // back to present 9s after, with nothing left to re-run the check).
  await assertOwnActiveSession(session, sessionId);
  await pool.query(
    `INSERT INTO counselling_session_attendance (session_id, lead_id, attended) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE attended = VALUES(attended)`,
    [sessionId, leadId, attended ? 1 : 0]
  );
  await logActivity({ userId: actorId, module: "counselling", action: "session_attendance_set", entityType: "counselling_session", entityId: sessionId, companyId: session.company_id, description: `Marked a student ${attended ? "present" : "absent"}` });
}

export async function saveLeadCareerChoices(session, leadId, { careerChoice1, careerChoice2, careerChoice3 }, actorId) {
  const [fields] = await pool.query(
    `SELECT id, field_key FROM lead_custom_fields WHERE company_id = ? AND field_key IN (?, ?, ?) AND is_deleted = 0`,
    [session.company_id, ...CAREER_CHOICE_KEYS]
  );
  const byKey = Object.fromEntries(fields.map((f) => [f.field_key, f.id]));
  if (!byKey.career_choice_1 || !byKey.career_choice_2 || !byKey.career_choice_3) {
    const e = new Error("Career choice fields aren't set up for this school.");
    e.status = 400;
    throw e;
  }
  await saveLeadCustomFieldValues(session, leadId, {
    [byKey.career_choice_1]: careerChoice1 || "",
    [byKey.career_choice_2]: careerChoice2 || "",
    [byKey.career_choice_3]: careerChoice3 || "",
  }, actorId, { skipRequiredCheck: true });
}

/**
 * A Micro-Group member can't move to the next pipeline stage until all
 * three career choices are filled in — the AI Career Comparison step
 * during Individual Counselling (see generateAiComparison below) depends
 * on exactly those three being set, so the group session is where the
 * counsellor is made to collect them before anyone progresses.
 *
 * The target stage is resolved from the SESSION's own context (which
 * round its group is for) rather than from the lead's current
 * leads.stage value — deliberately, so this never depends on whatever
 * leads.stage happens to say right now. moveToNextStage's generic
 * "whatever's next after my current stage" logic broke here the moment
 * a lead's stage was reset/NULL/out of sync with the group they were
 * actually sitting in (e.g. the 2026-12-16 Not-Started reset), throwing
 * "Already on the last stage" for students mid-session in a real group.
 */
export async function advanceGroupMemberStage(session, leadId, sessionId, actorId) {
  const values = await getLeadCustomFieldValues(session, leadId);
  const byKey = Object.fromEntries(values.map((v) => [v.field_key, v.value]));
  const filled = CAREER_CHOICE_KEYS.every((k) => String(byKey[k] || "").trim());
  if (!filled) {
    const e = new Error("Fill in all three career choices for this student before moving them to the next stage.");
    e.status = 400;
    throw e;
  }

  const [[sessionRow]] = await pool.query(
    `SELECT s.session_type AS sessionType, g.stage_name AS groupStageName
     FROM counselling_sessions s LEFT JOIN counselling_groups g ON g.id = s.group_id
     WHERE s.id = ? AND s.company_id = ?`,
    [sessionId, session.company_id]
  );
  if (sessionRow?.sessionType === "micro_group" && sessionRow.groupStageName) {
    // Micro Group Workshop -> Group Workshop 2 -> 1 to 1 Counselling.
    const targetStage = sessionRow.groupStageName === MICRO_GROUP_STAGES[0] ? MICRO_GROUP_STAGES[1] : INDIVIDUAL_STAGE;
    await updateLeadStage(session, leadId, targetStage, actorId);
  }
  // Individual sessions: "1 to 1 Counselling" is already the last stage —
  // there's nowhere further to move them, so this just records
  // stage_moved_at below without touching leads.stage at all.

  // Tracks "moved during THIS session" (leads.stage itself is a single,
  // continuously-advancing value with no session context of its own) —
  // completeSession's gate below reads this, not leads.stage.
  if (sessionId) {
    await pool.query(`UPDATE counselling_session_attendance SET stage_moved_at = CURRENT_TIMESTAMP WHERE session_id = ? AND lead_id = ?`, [sessionId, leadId]);
  }
}

async function assertOwnActiveSession(session, sessionId) {
  const [[row]] = await pool.query(`SELECT id, status, session_type FROM counselling_sessions WHERE id = ? AND company_id = ?`, [sessionId, session.company_id]);
  if (!row) { const e = new Error("Session not found."); e.status = 404; throw e; }
  if (row.status !== "in_progress") { const e = new Error("This session has already been completed."); e.status = 400; throw e; }
  return row;
}

/**
 * Ends the live/capture phase of a Micro-Group session (stops capture,
 * locks attendance/resources/notes) without marking it complete — the
 * counsellor still needs to come back and fill career choices + move
 * everyone's stage first. Individual sessions don't use this two-phase
 * close; they complete directly via completeSession.
 */
export async function exitSessionCapture(session, sessionId, actorId) {
  await assertOwnActiveSession(session, sessionId);
  await pool.query(`UPDATE counselling_sessions SET capture_ended_at = CURRENT_TIMESTAMP WHERE id = ? AND company_id = ?`, [sessionId, session.company_id]);
  await logActivity({ userId: actorId, module: "counselling", action: "session_exit", entityType: "counselling_session", entityId: sessionId, companyId: session.company_id, description: "Exited the session (not yet completed)" });
}

/**
 * Step 1 and 2 pair a Resources file with the counsellor's own notes
 * ("discuss Resource Step 1", "discuss + share print of Resource Step
 * 2"); Step 3 is the counsellor's record of the "Three Selected
 * careers" and has no resource of its own, per the spec.
 */
export async function saveSessionStep(session, sessionId, step, { resourceFileId = null, notes = null, silent = false }, actorId) {
  await assertOwnActiveSession(session, sessionId);
  if (![1, 2, 3].includes(Number(step))) { const e = new Error("Invalid step."); e.status = 400; throw e; }

  if (Number(step) === 3) {
    await pool.query(`UPDATE counselling_sessions SET step3_notes = ? WHERE id = ? AND company_id = ?`, [notes, sessionId, session.company_id]);
  } else {
    const col = Number(step) === 1 ? "step1" : "step2";
    await pool.query(
      `UPDATE counselling_sessions SET ${col}_resource_file_id = ?, ${col}_notes = ? WHERE id = ? AND company_id = ?`,
      [resourceFileId, notes, sessionId, session.company_id]
    );
  }
  // Silent auto-saves (the crash-resilience timer, every 45s during an
  // active step) never log — the manual "Save" clicks they sit between
  // are the ones worth an audit trail entry.
  if (!silent) {
    await logActivity({ userId: actorId, module: "counselling", action: "session_step_save", entityType: "counselling_session", entityId: sessionId, companyId: session.company_id, description: `Saved Step ${step}` });
  }
}

export async function completeSession(session, sessionId, actorId) {
  const row = await assertOwnActiveSession(session, sessionId);
  if (row.session_type === "micro_group") {
    const [[check]] = await pool.query(
      `SELECT COUNT(*) AS pending FROM counselling_session_attendance WHERE session_id = ? AND attended = 1 AND stage_moved_at IS NULL`,
      [sessionId]
    );
    if (check.pending > 0) {
      const e = new Error("Every present student must have their 3 career choices filled in and be moved to the next stage before completing this session.");
      e.status = 400;
      throw e;
    }
  }
  await pool.query(`UPDATE counselling_sessions SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ? AND company_id = ?`, [sessionId, session.company_id]);
  await logActivity({ userId: actorId, module: "counselling", action: "session_complete", entityType: "counselling_session", entityId: sessionId, companyId: session.company_id, description: "Completed the counselling session" });
}

export async function listSessionsForGroup(session, groupId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.status, s.started_at, s.completed_at, s.capture_ended_at, u.name AS counsellorName,
            TIMESTAMPDIFF(MINUTE, s.started_at, COALESCE(s.completed_at, s.capture_ended_at)) AS durationMinutes
     FROM counselling_sessions s LEFT JOIN users u ON u.id = s.counsellor_id
     WHERE s.group_id = ? AND s.company_id = ? ORDER BY s.started_at DESC`,
    [groupId, session.company_id]
  );
  return rows;
}

export async function listSessionsForLead(session, leadId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.status, s.started_at, s.completed_at, s.capture_ended_at, u.name AS counsellorName,
            TIMESTAMPDIFF(MINUTE, s.started_at, COALESCE(s.completed_at, s.capture_ended_at)) AS durationMinutes
     FROM counselling_sessions s LEFT JOIN users u ON u.id = s.counsellor_id
     WHERE s.lead_id = ? AND s.company_id = ? ORDER BY s.started_at DESC`,
    [leadId, session.company_id]
  );
  return rows;
}

export async function getSessionDetail(session, sessionId) {
  const [[row]] = await pool.query(
    `SELECT s.*, u.name AS counsellorName, g.display_name AS groupName, l.name AS leadName,
            f1.file_name AS step1ResourceName, f1.folder_id AS step1FolderId,
            f2.file_name AS step2ResourceName, f2.folder_id AS step2FolderId,
            TIMESTAMPDIFF(SECOND, s.started_at, COALESCE(s.completed_at, s.capture_ended_at)) AS durationSeconds
     FROM counselling_sessions s
     LEFT JOIN users u ON u.id = s.counsellor_id
     LEFT JOIN counselling_groups g ON g.id = s.group_id
     LEFT JOIN leads l ON l.id = s.lead_id
     LEFT JOIN resource_files f1 ON f1.id = s.step1_resource_file_id
     LEFT JOIN resource_files f2 ON f2.id = s.step2_resource_file_id
     WHERE s.id = ? AND s.company_id = ?`,
    [sessionId, session.company_id]
  );
  if (!row) { const e = new Error("Session not found."); e.status = 404; throw e; }

  let members = null;
  if (row.session_type === "micro_group" && row.group_id) {
    const [memberRows] = await pool.query(
      `SELECT l.id AS leadId, l.name, l.stage,
              MAX(CASE WHEN f.field_key = 'career_choice_1' THEN v.value END) AS careerChoice1,
              MAX(CASE WHEN f.field_key = 'career_choice_2' THEN v.value END) AS careerChoice2,
              MAX(CASE WHEN f.field_key = 'career_choice_3' THEN v.value END) AS careerChoice3
       FROM counselling_group_members m
       JOIN leads l ON l.id = m.lead_id
       LEFT JOIN lead_custom_fields f ON f.company_id = ? AND f.field_key IN ('career_choice_1', 'career_choice_2', 'career_choice_3') AND f.is_deleted = 0
       LEFT JOIN lead_custom_field_values v ON v.lead_id = l.id AND v.custom_field_id = f.id AND v.company_id = ?
       WHERE m.group_id = ?
       GROUP BY l.id, l.name, l.stage
       ORDER BY l.name ASC`,
      [session.company_id, session.company_id, row.group_id]
    );
    members = memberRows;
  }

  const [attendanceRows] = await pool.query(`SELECT lead_id AS leadId, attended, stage_moved_at AS stageMovedAt FROM counselling_session_attendance WHERE session_id = ?`, [sessionId]);

  const media = await listSessionMedia(session, sessionId);
  const resourcesUsed = await listResourcesUsed(session, "counselling", sessionId);
  return { session: row, members, media, attendance: attendanceRows, resourcesUsed };
}

async function generateAiShareToken() {
  while (true) {
    const token = crypto.randomBytes(8).toString("hex");
    const [rows] = await pool.query(`SELECT id FROM counselling_sessions WHERE ai_share_token=? LIMIT 1`, [token]);
    if (!rows.length) return token;
  }
}

/**
 * The three careers researched are the student's own intake answers
 * (career_choice_1/2/3 — added in Phase 0 specifically for this), not
 * step3_notes: those are structured, exactly three, and reliably parseable,
 * where step3_notes is the counsellor's freeform record of the in-session
 * discussion and may not name exactly three careers cleanly.
 *
 * `formValues` (optional) is the UDAAN Career Research form's own
 * fields as the counsellor just typed them (Class/Stream/Subjects/marks/
 * Career Choices) — when given, these are saved back onto the lead's
 * Student Information custom fields FIRST (so the Students table/profile
 * stays the single source of truth), and the freshly-saved values are
 * what gets researched, never a stale pre-edit read.
 */
export async function generateAiComparison(session, sessionId, actorId, { regenerate = false, formValues = null } = {}) {
  const [[row]] = await pool.query(
    `SELECT s.id, s.lead_id, s.session_type, s.ai_comparison_json, s.ai_share_token, s.ai_comparison_pdf_key, l.name AS leadName
     FROM counselling_sessions s JOIN leads l ON l.id = s.lead_id
     WHERE s.id = ? AND s.company_id = ?`,
    [sessionId, session.company_id]
  );
  if (!row) { const e = new Error("Session not found."); e.status = 404; throw e; }
  if (row.session_type !== "individual") { const e = new Error("AI Career Comparison is only available for Individual Counselling sessions."); e.status = 400; throw e; }

  if (row.ai_comparison_json && !regenerate) {
    return { comparison: JSON.parse(row.ai_comparison_json), shareToken: row.ai_share_token };
  }

  if (formValues) await saveIndividualIntakeFields(session, row.lead_id, formValues, actorId);

  const values = await getLeadCustomFieldValues(session, row.lead_id);
  const byKey = Object.fromEntries(values.map((v) => [v.field_key, v.value]));
  const careerChoices = [byKey.career_choice_1, byKey.career_choice_2, byKey.career_choice_3].filter(Boolean);
  if (careerChoices.length < 3) {
    const e = new Error("This student's three career choices aren't set yet — fill in Career Choice 1/2/3 first.");
    e.status = 400;
    throw e;
  }

  const studentContext = {
    class: byKey.class, stream: byKey.stream, subjects: byKey.subjects,
    predictedGrade: byKey.predicted_grade, predictedPercentage: byKey.predicted_percentage,
    previousYearPercentage: byKey.previous_year_percentage, district: byKey.district,
    preferredStudyLocation: byKey.preferred_study_location,
  };

  const comparison = await generateCareerComparison({ careerChoices, studentContext });
  const shareToken = row.ai_share_token || (await generateAiShareToken());
  const generatedAt = new Date();

  // Saved onto the student's own profile as a PDF, not just the live
  // on-screen table — the old file (if any, from a previous Regenerate)
  // is only deleted once the new one is safely uploaded.
  const pdfBuffer = await buildCareerComparisonPdf({ leadName: row.leadName, comparison, generatedAt });
  const { key: pdfKey } = await uploadFile({
    companyId: session.company_id, category: "career-research", buffer: pdfBuffer,
    fileName: `Career Research - ${row.leadName}.pdf`, mimeType: "application/pdf", maxSizeBytes: 5 * 1024 * 1024,
  });
  if (row.ai_comparison_pdf_key) deleteFile(row.ai_comparison_pdf_key).catch((err) => console.error("Old career-research PDF delete failed:", err.message));

  await pool.query(
    `UPDATE counselling_sessions SET ai_comparison_json = ?, ai_comparison_generated_at = ?, ai_share_token = ?, ai_comparison_pdf_key = ? WHERE id = ? AND company_id = ?`,
    [JSON.stringify(comparison), generatedAt, shareToken, pdfKey, sessionId, session.company_id]
  );
  await logActivity({
    userId: actorId, module: "counselling", action: "ai_comparison_generate", entityType: "counselling_session",
    entityId: sessionId, companyId: session.company_id,
    description: regenerate ? "Regenerated the AI career comparison" : "Generated the AI career comparison",
  });
  return { comparison, shareToken };
}

/** Signed, short-lived download for the PDF generated alongside the AI
 * comparison — same StorageService pattern as lead documents. */
export async function getCareerComparisonPdfUrl(session, sessionId) {
  const [[row]] = await pool.query(
    `SELECT s.ai_comparison_pdf_key AS pdfKey, l.name AS leadName FROM counselling_sessions s JOIN leads l ON l.id = s.lead_id
     WHERE s.id = ? AND s.company_id = ?`,
    [sessionId, session.company_id]
  );
  if (!row?.pdfKey) { const e = new Error("No PDF has been generated for this session yet."); e.status = 404; throw e; }
  return { url: await getFileUrl(row.pdfKey), fileName: `Career Research - ${row.leadName}.pdf` };
}

/** Public, token-only lookup for the printable/shareable comparison —
 * same no-login pattern as public lead forms and public session media. */
export async function getPublicCareerComparison(token) {
  const [[row]] = await pool.query(
    `SELECT s.ai_comparison_json AS json, s.ai_comparison_generated_at AS generatedAt, l.name AS leadName
     FROM counselling_sessions s JOIN leads l ON l.id = s.lead_id
     WHERE s.ai_share_token = ?`,
    [token]
  );
  if (!row || !row.json) { const e = new Error("This link is invalid or has expired."); e.status = 404; throw e; }
  return { comparison: JSON.parse(row.json), generatedAt: row.generatedAt, leadName: row.leadName };
}

/** Shown on the student's own profile page (Lead Detail) — the most
 * recent Individual Counselling session that actually has a generated
 * comparison, so "ye sara data bacche ke profile me save hoga" holds
 * even outside the live session screen itself. */
export async function getLatestCareerComparisonForLead(session, leadId) {
  const [[row]] = await pool.query(
    `SELECT id AS sessionId, ai_comparison_json AS json, ai_comparison_generated_at AS generatedAt, ai_share_token AS shareToken, ai_comparison_pdf_key AS pdfKey
     FROM counselling_sessions
     WHERE lead_id = ? AND company_id = ? AND session_type = 'individual' AND ai_comparison_json IS NOT NULL
     ORDER BY ai_comparison_generated_at DESC LIMIT 1`,
    [leadId, session.company_id]
  );
  if (!row) return null;
  return { sessionId: row.sessionId, comparison: JSON.parse(row.json), generatedAt: row.generatedAt, shareToken: row.shareToken, hasPdf: !!row.pdfKey };
}
