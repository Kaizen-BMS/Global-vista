import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { NOT_DELETED } from "@/lib/helpers/db";
import { updateLeadStage } from "@/lib/modules/crm/actions/leads";
import { getLeadPipelineStages } from "@/lib/modules/crm/actions/leadPipelineStages";
import { addLeadNote } from "@/lib/modules/crm/actions/leadNotes";
import { createFollowup } from "@/lib/modules/crm/actions/leadFollowups";
import { listLeadCustomFields, saveLeadCustomFieldValues } from "@/lib/modules/crm/actions/leadCustomFields";

/**
 * Schools-only "Mark [Stage] Complete" / "Move to Next Stage" flow.
 * `stage_completed_at` (NULL = In-Progress) is reset to NULL by
 * updateLeadStage on every stage change, so completing a stage never
 * silently carries over into the next one.
 */
function assertSchoolFeature(session) {
  if (!session.is_child_company) {
    const e = new Error("Stage completion tracking is only available to sub-companies.");
    e.status = 403;
    throw e;
  }
}

/**
 * A school's own staff can no longer move a student's stage directly, or
 * add/restructure its own pipeline stages — stage only advances by
 * actually running the matching Counselling step (Introductory
 * attendance, a completed Micro-Group session, etc. — see
 * COUNSELLING_STAGES), and the 4 stages themselves are fixed. The one
 * exception is Global Vista itself while peeking into that school
 * (session.is_peeking), for manual correction. This is checked only at
 * the MANUAL entry points (the API routes that call it) — never inside
 * moveToNextStage/moveToPreviousStage/markStageComplete themselves,
 * since those are also called internally by the Counselling action
 * modules (e.g. advanceGroupMemberStage, workshopAttendance's
 * auto-advance) from a real school session that is never peeking.
 */
export function assertManualStageMoveAllowed(session) {
  if (session.is_child_company && !session.is_peeking) {
    const e = new Error("A student's stage can only be changed by progressing them through Counselling, or by Global Vista directly.");
    e.status = 403;
    throw e;
  }
}

export async function markStageComplete(session, leadId, actorId) {
  assertSchoolFeature(session);
  await pool.query(
    `UPDATE leads SET stage_completed_at = NOW(), updated_by = ? WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`,
    [actorId, leadId, session.company_id]
  );
  await logActivity({ userId: actorId, module: "leads", action: "stage_mark_complete", entityType: "lead", entityId: leadId, companyId: session.company_id, description: `Lead #${leadId} marked complete for its current stage` });
}

/** Undoes an accidental "Mark Complete" click — back to In-Progress on
 * the SAME stage (never moves it), the same way `updateLeadStage` already
 * clears this on every real stage change. */
export async function uncompleteStage(session, leadId, actorId) {
  assertSchoolFeature(session);
  await pool.query(
    `UPDATE leads SET stage_completed_at = NULL, updated_by = ? WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`,
    [actorId, leadId, session.company_id]
  );
  await logActivity({ userId: actorId, module: "leads", action: "stage_mark_incomplete", entityType: "lead", entityId: leadId, companyId: session.company_id, description: `Lead #${leadId} marked back to in-progress on its current stage` });
}

export async function moveToNextStage(session, leadId, actorId) {
  assertSchoolFeature(session);
  const [[lead]] = await pool.query(`SELECT stage FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [leadId, session.company_id]);
  if (!lead) { const e = new Error("Student not found."); e.status = 404; throw e; }

  const stages = await getLeadPipelineStages(session);
  const index = stages.indexOf(lead.stage);
  const next = index >= 0 ? stages[index + 1] : null;
  if (!next) { const e = new Error("Already on the last stage — there is no next stage to move to."); e.status = 400; throw e; }

  await updateLeadStage(session, leadId, next, actorId);
}

export async function moveToPreviousStage(session, leadId, actorId) {
  assertSchoolFeature(session);
  const [[lead]] = await pool.query(`SELECT stage FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [leadId, session.company_id]);
  if (!lead) { const e = new Error("Student not found."); e.status = 404; throw e; }

  const stages = await getLeadPipelineStages(session);
  const index = stages.indexOf(lead.stage);
  const prev = index > 0 ? stages[index - 1] : null;
  if (!prev) { const e = new Error("Already on the first stage — there is no previous stage to move to."); e.status = 400; throw e; }

  await updateLeadStage(session, leadId, prev, actorId);
}

// `note` is the same optional common note StageNoteModal already offers
// for a single lead's own Move to Next/Previous Stage — here it's applied
// to every lead the bulk move actually succeeds on (never the ones that
// errored, e.g. already on the first/last stage), same text each time so
// there's one shared record of why the whole group moved. updateLeadStage
// (called inside moveToNextStage/moveToPreviousStage) already logs the
// stage change itself to Activity Log / that lead's own Stage History —
// this only adds the note on top, it isn't a second logging path.
export async function bulkMoveToPreviousStage(session, ids, actorId, note = "") {
  if (!ids?.length) return;
  const errors = [];
  for (const id of ids) {
    try {
      await moveToPreviousStage(session, id, actorId);
      if (note && note.trim()) await addLeadNote(session, id, { content: note.trim() }, actorId);
    } catch (err) { errors.push({ id, message: err.message }); }
  }
  return { errors };
}

export async function bulkMarkStageComplete(session, ids, actorId) {
  if (!ids?.length) return;
  for (const id of ids) await markStageComplete(session, id, actorId);
}

export async function bulkUncompleteStage(session, ids, actorId) {
  if (!ids?.length) return;
  for (const id of ids) await uncompleteStage(session, id, actorId);
}

export async function bulkMoveToNextStage(session, ids, actorId, note = "") {
  if (!ids?.length) return;
  const errors = [];
  for (const id of ids) {
    try {
      await moveToNextStage(session, id, actorId);
      if (note && note.trim()) await addLeadNote(session, id, { content: note.trim() }, actorId);
    } catch (err) { errors.push({ id, message: err.message }); }
  }
  return { errors };
}

/**
 * The "select several students, fill in a per-student note/follow-up/
 * stream/stage, click OK" bulk preview editor — each row applies
 * independently through the exact mechanisms that already exist and
 * already log their own timestamp (addLeadNote, createFollowup,
 * saveLeadCustomFieldValues, updateLeadStage), so nothing new needs its
 * own logging here. A blank field on a row means "leave unchanged".
 */
export async function applyBulkPreviewUpdates(session, rows, actorId) {
  assertSchoolFeature(session);
  if (!Array.isArray(rows) || !rows.length) return { errors: [] };

  const customFields = await listLeadCustomFields(session, { activeOnly: true });
  const streamField = customFields.find((f) => f.field_key === "stream");

  const errors = [];
  for (const row of rows) {
    try {
      if (row.note && row.note.trim()) {
        await addLeadNote(session, row.id, { content: row.note.trim() }, actorId);
      }
      if (row.followupDate) {
        await createFollowup(session, row.id, { type: row.followupType || "Custom", scheduledAt: row.followupDate }, actorId);
      }
      if (row.stream && streamField) {
        await saveLeadCustomFieldValues(session, row.id, { [streamField.id]: row.stream }, actorId, { context: "lead_form" });
      }
      if (row.stage) {
        const [[lead]] = await pool.query(`SELECT stage FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [row.id, session.company_id]);
        if (lead && lead.stage !== row.stage) {
          assertManualStageMoveAllowed(session);
          await updateLeadStage(session, row.id, row.stage, actorId);
        }
      }
    } catch (err) {
      errors.push({ id: row.id, message: err.message });
    }
  }
  return { errors };
}
