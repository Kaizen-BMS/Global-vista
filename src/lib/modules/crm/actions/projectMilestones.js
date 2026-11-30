import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";

/**
 * Single-company milestone tracking — a school's own Principal/Chair uses
 * these to manage both ad hoc milestones (template_key=null, this school
 * only) and status/due-date updates on rows an Owner authored "for all
 * schools at once" (see createProjectMilestoneForAllSchools, companySwitch.js).
 * Either way, once a row exists for this company_id, it's managed the same
 * way from here.
 */

export async function listProjectMilestones(session) {
  const [rows] = await pool.query(
    `SELECT * FROM project_milestones WHERE company_id=? AND is_deleted=0 ORDER BY display_order ASC, due_date IS NULL, due_date ASC, id ASC`,
    [session.company_id]
  );
  return rows;
}

export async function createProjectMilestone(session, { title, description, dueDate }, actorId) {
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }

  const [[{ maxOrder }]] = await pool.query(`SELECT COALESCE(MAX(display_order), -1) AS maxOrder FROM project_milestones WHERE company_id=?`, [session.company_id]);
  const [result] = await pool.query(
    `INSERT INTO project_milestones (company_id, template_key, title, description, due_date, display_order, created_by, updated_by)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`,
    [session.company_id, trimmedTitle, description || null, dueDate || null, Number(maxOrder) + 1, actorId, actorId]
  );
  await logActivity({ userId: actorId, module: "leads", action: "milestone_create", entityType: "project_milestone", entityId: result.insertId, companyId: session.company_id, description: `Added milestone "${trimmedTitle}"` });
  return result.insertId;
}

async function assertMilestoneOwned(session, milestoneId) {
  const [[row]] = await pool.query(`SELECT * FROM project_milestones WHERE id=? AND company_id=? AND is_deleted=0 LIMIT 1`, [milestoneId, session.company_id]);
  if (!row) { const e = new Error("Milestone not found."); e.status = 404; throw e; }
  return row;
}

const VALID_STATUSES = ["Pending", "In Progress", "Completed", "Delayed"];

export async function updateProjectMilestoneStatus(session, milestoneId, status, actorId) {
  await assertMilestoneOwned(session, milestoneId);
  if (!VALID_STATUSES.includes(status)) { const e = new Error("Invalid status."); e.status = 400; throw e; }
  await pool.query(
    `UPDATE project_milestones SET status=?, completed_at=?, updated_by=? WHERE id=? AND company_id=?`,
    [status, status === "Completed" ? new Date() : null, actorId, milestoneId, session.company_id]
  );
  await logActivity({ userId: actorId, module: "leads", action: "milestone_status_update", entityType: "project_milestone", entityId: milestoneId, companyId: session.company_id, description: `Marked milestone #${milestoneId} as ${status}` });
}

export async function updateProjectMilestone(session, milestoneId, { title, description, dueDate }, actorId) {
  await assertMilestoneOwned(session, milestoneId);
  const trimmedTitle = String(title || "").trim();
  if (!trimmedTitle) { const e = new Error("Title is required."); e.status = 400; throw e; }
  await pool.query(
    `UPDATE project_milestones SET title=?, description=?, due_date=?, updated_by=? WHERE id=? AND company_id=?`,
    [trimmedTitle, description || null, dueDate || null, actorId, milestoneId, session.company_id]
  );
}

export async function deleteProjectMilestone(session, milestoneId, actorId) {
  await assertMilestoneOwned(session, milestoneId);
  await pool.query(`UPDATE project_milestones SET is_deleted=1, updated_by=? WHERE id=? AND company_id=?`, [actorId, milestoneId, session.company_id]);
}

export async function getProjectMilestoneSummary(session) {
  const [rows] = await pool.query(
    `SELECT status, COUNT(*) AS count FROM project_milestones WHERE company_id=? AND is_deleted=0 GROUP BY status`,
    [session.company_id]
  );
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.count]));
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const completed = byStatus.Completed || 0;
  return {
    total,
    pending: byStatus.Pending || 0,
    inProgress: byStatus["In Progress"] || 0,
    completed,
    delayed: byStatus.Delayed || 0,
    completionPct: total ? Math.round((completed / total) * 1000) / 10 : 0,
  };
}
