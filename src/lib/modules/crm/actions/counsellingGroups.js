import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { NOT_DELETED } from "@/lib/helpers/db";
import { MICRO_GROUP_STAGES } from "@/lib/modules/crm/constants/counsellingStages";

function assertValidGroupStage(stageName) {
  if (!MICRO_GROUP_STAGES.includes(stageName)) { const e = new Error("Invalid stage."); e.status = 400; throw e; }
}

const THEME_LABEL = { medical: "Medical", non_medical: "Non-Medical", commerce: "Commerce", arts: "Arts" };
const MAX_GROUP_SIZE = 20;

/**
 * "Just like WhatsApp Group creation": pick a theme, pick up to 20
 * students, name is fully computed — never typed by the counsellor. The
 * sequence number and the 11th/12th breakdown are a SNAPSHOT taken at
 * creation time (not a live count), matching the spec's own naming
 * example exactly ("Medical Micro Group Workshop - 2 (Count of 11th=?,
 * 12th=?)") — re-deriving it later from current membership would make
 * the stored name silently drift from what was actually created.
 *
 * `stageName` is which of the two group-workshop rounds this group is
 * for (see COUNSELLING_STAGES) — the sequence number and display name
 * are scoped per (theme, stageName), so "Medical Micro Group Workshop"
 * and "Medical Group Workshop 2" each have their own independent 1, 2,
 * 3... numbering.
 */
export async function createCounsellingGroup(session, { theme, stageName, leadIds }, actorId) {
  if (!THEME_LABEL[theme]) { const e = new Error("Invalid theme."); e.status = 400; throw e; }
  assertValidGroupStage(stageName);
  const ids = [...new Set((leadIds || []).map(Number).filter(Boolean))];
  if (ids.length === 0) { const e = new Error("Select at least one student."); e.status = 400; throw e; }
  if (ids.length > MAX_GROUP_SIZE) { const e = new Error(`A Micro Group can have at most ${MAX_GROUP_SIZE} students.`); e.status = 400; throw e; }

  const [leadRows] = await pool.query(`SELECT id FROM leads WHERE id IN (?) AND company_id = ? AND ${NOT_DELETED}`, [ids, session.company_id]);
  if (leadRows.length !== ids.length) { const e = new Error("One or more selected students were not found."); e.status = 400; throw e; }

  const [classRows] = await pool.query(
    `SELECT lcfv.lead_id, lcfv.value FROM lead_custom_field_values lcfv
     JOIN lead_custom_fields lcf ON lcf.id = lcfv.custom_field_id
     WHERE lcf.field_key = 'class' AND lcf.company_id = ? AND lcfv.lead_id IN (?)`,
    [session.company_id, ids]
  );
  let count11 = 0, count12 = 0;
  for (const r of classRows) {
    if (String(r.value).includes("11")) count11++;
    else if (String(r.value).includes("12")) count12++;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[{ existing }]] = await conn.query(
      `SELECT COUNT(*) AS existing FROM counselling_groups WHERE company_id = ? AND theme = ? AND stage_name = ? AND is_deleted = 0`,
      [session.company_id, theme, stageName]
    );
    const sequenceNumber = existing + 1;
    const displayName = `${THEME_LABEL[theme]} ${stageName} - ${sequenceNumber} (Count of 11th=${count11}, 12th=${count12})`;

    const [result] = await conn.query(
      `INSERT INTO counselling_groups (company_id, theme, stage_name, sequence_number, display_name, created_by) VALUES (?,?,?,?,?,?)`,
      [session.company_id, theme, stageName, sequenceNumber, displayName, actorId]
    );
    const groupId = result.insertId;
    for (const leadId of ids) {
      await conn.query(`INSERT INTO counselling_group_members (group_id, lead_id) VALUES (?,?)`, [groupId, leadId]);
    }
    await conn.commit();

    await logActivity({ userId: actorId, module: "counselling", action: "group_create", entityType: "counselling_group", entityId: groupId, companyId: session.company_id, description: `Created "${displayName}"` });
    return { id: groupId, displayName };
  } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
}

export async function listCounsellingGroups(session, stageName) {
  const params = [session.company_id];
  let stageFilter = "";
  if (stageName) { stageFilter = "AND g.stage_name = ?"; params.push(stageName); }
  const [rows] = await pool.query(
    `SELECT g.id, g.theme, g.stage_name AS stageName, g.sequence_number, g.display_name, g.created_at,
            (SELECT COUNT(*) FROM counselling_group_members m WHERE m.group_id = g.id) AS memberCount,
            (SELECT COUNT(*) FROM counselling_sessions s WHERE s.group_id = g.id AND s.status = 'completed') AS completedSessions
     FROM counselling_groups g WHERE g.company_id = ? ${stageFilter} AND g.is_deleted = 0 ORDER BY g.created_at DESC`,
    params
  );
  return rows;
}

export async function getCounsellingGroupDetail(session, groupId) {
  const [[group]] = await pool.query(`SELECT * FROM counselling_groups WHERE id = ? AND company_id = ? AND is_deleted = 0`, [groupId, session.company_id]);
  if (!group) { const e = new Error("Group not found."); e.status = 404; throw e; }
  const [members] = await pool.query(
    `SELECT l.id AS leadId, l.name,
            (SELECT lcfv.value FROM lead_custom_field_values lcfv JOIN lead_custom_fields lcf ON lcf.id = lcfv.custom_field_id
             WHERE lcf.field_key = 'class' AND lcf.company_id = ? AND lcfv.lead_id = l.id LIMIT 1) AS class
     FROM counselling_group_members m JOIN leads l ON l.id = m.lead_id
     WHERE m.group_id = ? ORDER BY l.name ASC`,
    [session.company_id, groupId]
  );
  return { group, members };
}

/** Members added/removed after creation never touch display_name's
 * frozen 11th/12th snapshot — that count is deliberately a point-in-time
 * record of what the group looked like when it was named, not a live
 * figure (see createCounsellingGroup's own comment on this). */
export async function addGroupMembers(session, groupId, leadIds, actorId) {
  const [[group]] = await pool.query(`SELECT id FROM counselling_groups WHERE id = ? AND company_id = ? AND is_deleted = 0`, [groupId, session.company_id]);
  if (!group) { const e = new Error("Group not found."); e.status = 404; throw e; }

  const ids = [...new Set((leadIds || []).map(Number).filter(Boolean))];
  if (ids.length === 0) { const e = new Error("Select at least one student."); e.status = 400; throw e; }

  const [leadRows] = await pool.query(`SELECT id FROM leads WHERE id IN (?) AND company_id = ? AND ${NOT_DELETED}`, [ids, session.company_id]);
  if (leadRows.length !== ids.length) { const e = new Error("One or more selected students were not found."); e.status = 400; throw e; }

  const [[{ existing }]] = await pool.query(`SELECT COUNT(*) AS existing FROM counselling_group_members WHERE group_id = ?`, [groupId]);
  if (existing + ids.length > MAX_GROUP_SIZE) { const e = new Error(`A Micro Group can have at most ${MAX_GROUP_SIZE} students.`); e.status = 400; throw e; }

  for (const leadId of ids) {
    await pool.query(`INSERT IGNORE INTO counselling_group_members (group_id, lead_id) VALUES (?,?)`, [groupId, leadId]);
  }
  await logActivity({ userId: actorId, module: "counselling", action: "group_add_members", entityType: "counselling_group", entityId: groupId, companyId: session.company_id, description: `Added ${ids.length} student(s)` });
}

export async function removeGroupMember(session, groupId, leadId, actorId) {
  const [[group]] = await pool.query(`SELECT id FROM counselling_groups WHERE id = ? AND company_id = ? AND is_deleted = 0`, [groupId, session.company_id]);
  if (!group) { const e = new Error("Group not found."); e.status = 404; throw e; }
  await pool.query(`DELETE FROM counselling_group_members WHERE group_id = ? AND lead_id = ?`, [groupId, leadId]);
  await logActivity({ userId: actorId, module: "counselling", action: "group_remove_member", entityType: "counselling_group", entityId: groupId, companyId: session.company_id, description: `Removed a student` });
}

export async function deleteCounsellingGroup(session, groupId, actorId) {
  const [[group]] = await pool.query(`SELECT id, display_name FROM counselling_groups WHERE id = ? AND company_id = ? AND is_deleted = 0`, [groupId, session.company_id]);
  if (!group) { const e = new Error("Group not found."); e.status = 404; throw e; }
  await pool.query(`UPDATE counselling_groups SET is_deleted = 1 WHERE id = ?`, [groupId]);
  await logActivity({ userId: actorId, module: "counselling", action: "group_delete", entityType: "counselling_group", entityId: groupId, companyId: session.company_id, description: `Deleted "${group.display_name}"` });
}

/** Candidate roster for a new group: active students in this company whose
 * `stream` custom field matches the chosen theme — the spec is explicit
 * that a Micro Group is theme-pure ("Medical Micro Group" only has Medical
 * stream students), not a mixed pick from the whole school. Also requires
 * having actually attended an Introductory Workshop first — a student who
 * hasn't been through that step yet shouldn't be pickable for a Micro
 * Group session at all. Also excludes anyone already sitting in a group
 * that hasn't had its session completed yet — once a student's been put
 * in a PENDING group, they drop out of the picker so the same 49
 * students don't keep re-appearing after 20 of them already got a group.
 * A student whose earlier group's session is already completed (they've
 * since advanced to the next stage) is NOT excluded — otherwise a
 * student could never be regrouped for "Group Workshop 2" after
 * finishing "Micro Group Workshop", since they'd still technically be a
 * member of their first, already-finished group forever.
 *
 * Students and Counselling are no longer independent of each other here:
 * a student only shows up once their own pipeline Stage (the same Stage
 * the Students list shows) actually matches the round being created for
 * — "Micro Group Workshop" or "Group Workshop 2", the two rounds a
 * student passes through between Introductory and 1 to 1 Counselling
 * (see COUNSELLING_STAGES). Someone still on "Introductory", on the
 * OTHER round, or already advanced to "1 to 1 Counselling", can't be
 * picked here at all — this is what makes "Group Workshop 2 only after
 * Micro Group Workshop" automatic rather than something the counsellor
 * has to remember. */
export async function listCandidateStudentsForTheme(session, theme, stageName) {
  const streamValue = { medical: "Medical", non_medical: "Non-Medical", commerce: "Commerce", arts: "Arts" }[theme];
  if (!streamValue) { const e = new Error("Invalid theme."); e.status = 400; throw e; }
  assertValidGroupStage(stageName);
  const [rows] = await pool.query(
    `SELECT l.id, l.name,
            (SELECT lcfv.value FROM lead_custom_field_values lcfv JOIN lead_custom_fields lcf ON lcf.id = lcfv.custom_field_id
             WHERE lcf.field_key = 'class' AND lcf.company_id = ? AND lcfv.lead_id = l.id LIMIT 1) AS class
     FROM leads l
     JOIN lead_custom_field_values lcfv ON lcfv.lead_id = l.id
     JOIN lead_custom_fields lcf ON lcf.id = lcfv.custom_field_id AND lcf.field_key = 'stream' AND lcf.company_id = ?
     WHERE l.company_id = ? AND l.${NOT_DELETED} AND lcfv.value = ? AND l.stage = ?
       AND EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id AND wa.student_attended = 1)
       AND NOT EXISTS (
         SELECT 1 FROM counselling_group_members cgm
         JOIN counselling_groups cg ON cg.id = cgm.group_id AND cg.is_deleted = 0 AND cg.stage_name = ?
         WHERE cgm.lead_id = l.id
           AND NOT EXISTS (SELECT 1 FROM counselling_sessions cs WHERE cs.group_id = cg.id AND cs.status = 'completed')
       )
     ORDER BY l.name ASC`,
    [session.company_id, session.company_id, session.company_id, streamValue, stageName, stageName]
  );
  return rows;
}
