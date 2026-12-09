import "server-only";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { uploadFile, deleteFile, getFileUrl, getPublicFileUrl } from "@/lib/services/StorageService";
import { isSuperAdminAccount } from "@/lib/helpers/permissions";

const MAX_SIZE_BYTES = 200 * 1024 * 1024; // 200MB — covers PPT/video material, not just PDFs
const EXT_TYPE = {
  pdf: "pdf", ppt: "ppt", pptx: "ppt",
  mp3: "audio", wav: "audio", m4a: "audio",
  mp4: "video", webm: "video", mov: "video",
  jpg: "image", jpeg: "image", png: "image", webp: "image",
  xls: "other", xlsx: "other", csv: "other",
  doc: "other", docx: "other", txt: "other",
};

/**
 * The Resources Drive is a SINGLE shared tree owned by Global Vista
 * Educators (whichever company_id is the one with can_create_child_companies
 * set — GVE stocks it once, every school reads the same material, matching
 * the client's "material bhi hum hi provide kar rahe hai" instruction).
 * Schools never get their own tree, so every read below is scoped to the
 * OWNING company's id, not the reading session's own company_id.
 */
function assertCanManageResources(session) {
  if (!isSuperAdminAccount(session) || !session.can_create_child_companies) {
    const e = new Error("Only Global Vista can add or remove Resources material.");
    e.status = 403;
    throw e;
  }
}

/** Every school and GVE itself read the same tree — owned by whichever
 * company_id this session resolves to as "home" when it's GVE, or by this
 * school's own parent when it's a child company. Exported so the generic
 * /api/storage/download route can recognize a "resources" key as
 * belonging to the requesting session even though its company segment is
 * GVE's id, not the reading school's own — the one deliberately shared
 * exception to that route's otherwise-strict tenant match. */
export async function resolveOwningCompanyId(session) {
  if (session.can_create_child_companies) return session.home_company_id || session.company_id;
  if (session.is_child_company && session.parent_company_id) return session.parent_company_id;
  return session.company_id;
}

export async function listResourceFolders(session, { workshopType = null } = {}) {
  const ownerId = await resolveOwningCompanyId(session);
  const [rows] = await pool.query(
    `SELECT id, parent_folder_id, name, workshop_type, display_order
     FROM resource_folders WHERE company_id = ? AND is_deleted = 0
     ${workshopType ? "AND (workshop_type = ? OR workshop_type IS NULL)" : ""}
     ORDER BY display_order ASC, name ASC`,
    workshopType ? [ownerId, workshopType] : [ownerId]
  );
  return rows;
}

export async function createResourceFolder(session, { name, parentFolderId = null, workshopType = null }, actorId) {
  assertCanManageResources(session);
  const trimmed = String(name || "").trim();
  if (!trimmed) { const e = new Error("Folder name is required."); e.status = 400; throw e; }
  const ownerId = await resolveOwningCompanyId(session);
  const [result] = await pool.query(
    `INSERT INTO resource_folders (company_id, parent_folder_id, name, workshop_type, created_by, updated_by) VALUES (?,?,?,?,?,?)`,
    [ownerId, parentFolderId || null, trimmed, workshopType || null, actorId, actorId]
  );
  await logActivity({ userId: actorId, module: "resources", action: "folder_create", entityType: "resource_folder", entityId: result.insertId, companyId: ownerId, description: `Created folder "${trimmed}"` });
  return result.insertId;
}

export async function renameResourceFolder(session, folderId, name, actorId) {
  assertCanManageResources(session);
  const trimmed = String(name || "").trim();
  if (!trimmed) { const e = new Error("Folder name is required."); e.status = 400; throw e; }
  const ownerId = await resolveOwningCompanyId(session);
  const [result] = await pool.query(`UPDATE resource_folders SET name=?, updated_by=? WHERE id=? AND company_id=? AND is_deleted=0`, [trimmed, actorId, folderId, ownerId]);
  if (result.affectedRows === 0) { const e = new Error("Folder not found."); e.status = 404; throw e; }
  await logActivity({ userId: actorId, module: "resources", action: "folder_rename", entityType: "resource_folder", entityId: folderId, companyId: ownerId, description: `Renamed folder to "${trimmed}"` });
}

export async function deleteResourceFolder(session, folderId, actorId) {
  assertCanManageResources(session);
  const ownerId = await resolveOwningCompanyId(session);
  await pool.query(`UPDATE resource_folders SET is_deleted=1, updated_by=? WHERE id=? AND company_id=?`, [actorId, folderId, ownerId]);
  await logActivity({ userId: actorId, module: "resources", action: "folder_delete", entityType: "resource_folder", entityId: folderId, companyId: ownerId, description: "Deleted a folder" });
}

export async function listResourceFiles(session, folderId) {
  const ownerId = await resolveOwningCompanyId(session);
  const [[folder]] = await pool.query(`SELECT id FROM resource_folders WHERE id=? AND company_id=? AND is_deleted=0`, [folderId, ownerId]);
  if (!folder) { const e = new Error("Folder not found."); e.status = 404; throw e; }
  const [rows] = await pool.query(
    `SELECT id, file_name, file_type, file_size, step_tag, access_type, created_at
     FROM resource_files WHERE folder_id = ? AND is_deleted = 0 ORDER BY created_at DESC`,
    [folderId]
  );
  return rows;
}

/** Flat candidate list for a counselling session's resource picker — no
 * folder browsing: just every file of the matching workshop type AND
 * access type (view_only for "discuss on screen", printable for "print
 * and hand out"), across every folder, newest first. This is what lets
 * Step 1/Step 2 be a single dropdown instead of a folder-then-file pair. */
export async function listResourceCandidates(session, { workshopType, accessType }) {
  const ownerId = await resolveOwningCompanyId(session);
  const [rows] = await pool.query(
    `SELECT rf.id, rf.file_name FROM resource_files rf
     JOIN resource_folders f ON f.id = rf.folder_id
     WHERE rf.company_id = ? AND rf.is_deleted = 0 AND rf.access_type = ?
       AND f.is_deleted = 0 AND (f.workshop_type = ? OR f.workshop_type IS NULL)
     ORDER BY rf.file_name ASC`,
    [ownerId, accessType, workshopType]
  );
  return rows;
}

/** Combined candidate list (both view_only AND printable) for the new
 * single "pick as many as you need" resource-selection step — unlike
 * listResourceCandidates above, which still backs the legacy single-file
 * Step 1 / Step 2 dropdowns. */
export async function listResourceCandidatesAll(session, workshopType) {
  const ownerId = await resolveOwningCompanyId(session);
  const [rows] = await pool.query(
    `SELECT rf.id, rf.file_name, rf.access_type FROM resource_files rf
     JOIN resource_folders f ON f.id = rf.folder_id
     WHERE rf.company_id = ? AND rf.is_deleted = 0
       AND f.is_deleted = 0 AND (f.workshop_type = ? OR f.workshop_type IS NULL)
     ORDER BY rf.file_name ASC`,
    [ownerId, workshopType]
  );
  return rows;
}

const SESSION_KIND_TABLE = { counselling: "counselling_sessions", workshop: "workshop_sessions" };

/** Records which Resources files were actually opened during a live
 * session — session_kind distinguishes a counselling_sessions row from a
 * workshop_sessions row since both now share this same step but are two
 * separate tables with no common FK target. */
export async function recordResourcesOpened(session, { sessionKind, sessionId, resourceFileIds }, actorId) {
  const table = SESSION_KIND_TABLE[sessionKind];
  if (!table) { const e = new Error("Invalid session kind."); e.status = 400; throw e; }
  const [[owns]] = await pool.query(`SELECT id FROM ${table} WHERE id = ? AND company_id = ?`, [sessionId, session.company_id]);
  if (!owns) { const e = new Error("Session not found."); e.status = 404; throw e; }

  const ids = [...new Set((resourceFileIds || []).map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return;
  const values = ids.map((fid) => [session.company_id, sessionKind, sessionId, fid, actorId]);
  await pool.query(
    `INSERT INTO session_resource_usage (company_id, session_kind, session_id, resource_file_id, opened_by) VALUES ?
     ON DUPLICATE KEY UPDATE opened_at = opened_at`,
    [values]
  );
}

export async function listResourcesUsed(session, sessionKind, sessionId) {
  const [rows] = await pool.query(
    `SELECT sru.resource_file_id AS id, sru.opened_at, rf.file_name, rf.access_type
     FROM session_resource_usage sru
     JOIN resource_files rf ON rf.id = sru.resource_file_id
     WHERE sru.session_kind = ? AND sru.session_id = ? AND sru.company_id = ?
     ORDER BY sru.opened_at ASC`,
    [sessionKind, sessionId, session.company_id]
  );
  return rows;
}

export async function uploadResourceFile(session, { folderId, stepTag = null, accessType = "view_only", file }, actorId) {
  assertCanManageResources(session);
  if (!["printable", "view_only"].includes(accessType)) { const e = new Error("Invalid access type."); e.status = 400; throw e; }
  const ownerId = await resolveOwningCompanyId(session);
  const [[folder]] = await pool.query(`SELECT id FROM resource_folders WHERE id=? AND company_id=? AND is_deleted=0`, [folderId, ownerId]);
  if (!folder) { const e = new Error("Folder not found."); e.status = 404; throw e; }

  const ext = file.name.split(".").pop()?.toLowerCase();
  const fileType = EXT_TYPE[ext];
  if (!fileType) { const e = new Error(`File type not allowed. Use: ${Object.keys(EXT_TYPE).join(", ")}.`); e.status = 400; throw e; }
  if (file.size > MAX_SIZE_BYTES) { const e = new Error(`File exceeds ${MAX_SIZE_BYTES / 1024 / 1024}MB limit.`); e.status = 400; throw e; }

  const buffer = Buffer.from(await file.arrayBuffer());
  const { key } = await uploadFile({ companyId: ownerId, category: "resources", buffer, fileName: file.name, mimeType: file.type, maxSizeBytes: MAX_SIZE_BYTES });

  const [result] = await pool.query(
    `INSERT INTO resource_files (folder_id, company_id, file_name, file_url, file_type, access_type, file_size, step_tag, created_by) VALUES (?,?,?,?,?,?,?,?,?)`,
    [folderId, ownerId, file.name, key, fileType, accessType, file.size, stepTag || null, actorId]
  );
  await logActivity({ userId: actorId, module: "resources", action: "file_upload", entityType: "resource_file", entityId: result.insertId, companyId: ownerId, description: `Uploaded "${file.name}"` });
  return result.insertId;
}

export async function deleteResourceFile(session, fileId, actorId) {
  assertCanManageResources(session);
  const ownerId = await resolveOwningCompanyId(session);
  const [[file]] = await pool.query(`SELECT file_url, file_name FROM resource_files WHERE id=? AND company_id=?`, [fileId, ownerId]);
  if (!file) { const e = new Error("File not found."); e.status = 404; throw e; }
  await pool.query(`UPDATE resource_files SET is_deleted=1 WHERE id=? AND company_id=?`, [fileId, ownerId]);
  deleteFile(file.file_url).catch((err) => console.error("Resource file delete failed:", err.message));
  await logActivity({ userId: actorId, module: "resources", action: "file_delete", entityType: "resource_file", entityId: fileId, companyId: ownerId, description: `Deleted "${file.file_name}"` });
}

/** Resources material is view-only by design — GVE stocks this library
 * for schools/counsellors to read during a session, not to copy out, so
 * this always mints an "inline" signed URL (renders in the browser) and
 * never an "attachment" one that would force a save-to-disk download. */
export async function getResourceFileViewUrl(session, fileId) {
  const ownerId = await resolveOwningCompanyId(session);
  const [[file]] = await pool.query(`SELECT file_url, file_name, file_type, access_type FROM resource_files WHERE id=? AND company_id=? AND is_deleted=0`, [fileId, ownerId]);
  if (!file) { const e = new Error("File not found."); e.status = 404; throw e; }
  const url = await getFileUrl(file.file_url, 300, "inline");
  // Browsers can't render ppt/xlsx/docx/csv/txt inline even with the
  // right Content-Type — Office Online Viewer can, but it fetches the
  // file itself with no login session, so it needs a genuinely public
  // URL (getPublicFileUrl), never the session-gated one above.
  let viewerUrl = null;
  if (file.file_type === "ppt" || file.file_type === "other") {
    const publicUrl = await getPublicFileUrl(file.file_url, 600, "inline");
    viewerUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(publicUrl)}`;
  }
  // Printable material is meant to be handed out, so it alone also gets
  // an "attachment"-disposition URL to save a local copy for printing.
  const downloadUrl = file.access_type === "printable" ? await getFileUrl(file.file_url, 300, "attachment") : null;
  return { url, viewerUrl, downloadUrl, fileName: file.file_name };
}
