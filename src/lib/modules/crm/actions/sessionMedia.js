import "server-only";
import crypto from "crypto";
import { pool } from "@/lib/db";
import { logActivity } from "@/lib/activityLog";
import { uploadFile, getFileUrl } from "@/lib/services/StorageService";

const MAX_SIZE_BYTES = 15 * 1024 * 1024; // one photo or one ~30s clip
const MIME_TYPE = { "image/jpeg": "photo", "video/webm": "video" };

async function generateShareToken() {
  while (true) {
    const token = crypto.randomBytes(8).toString("hex");
    const [rows] = await pool.query(`SELECT id FROM counselling_session_media WHERE share_token=? LIMIT 1`, [token]);
    if (!rows.length) return token;
  }
}

/**
 * Captures ONE frame/clip and attributes it to every leadId passed — a
 * Micro-Group session has one camera but many attendees, and the spec
 * wants each student to get their own shareable link, so one upload
 * becomes several rows sharing the same file_url, each with its own
 * share_token. captured_at is never a function parameter: the column's
 * own DEFAULT CURRENT_TIMESTAMP (the server's clock at the moment this
 * INSERT actually runs) is the only timestamp that is ever recorded.
 */
export async function captureSessionMedia(session, { sessionId, leadIds, buffer, mimeType, fileName }, actorId) {
  const mediaType = MIME_TYPE[mimeType];
  if (!mediaType) { const e = new Error("Only JPEG photos and WebM clips are accepted."); e.status = 400; throw e; }
  const ids = [...new Set((leadIds || []).map(Number).filter(Boolean))];
  if (ids.length === 0) { const e = new Error("No student attributed to this capture."); e.status = 400; throw e; }

  const [[sessionRow]] = await pool.query(
    `SELECT id FROM counselling_sessions WHERE id = ? AND company_id = ? AND status = 'in_progress'`,
    [sessionId, session.company_id]
  );
  if (!sessionRow) { const e = new Error("Session not found or already completed."); e.status = 404; throw e; }

  const { key } = await uploadFile({
    companyId: session.company_id,
    category: "counselling-media",
    buffer,
    fileName: fileName || `capture.${mediaType === "photo" ? "jpg" : "webm"}`,
    mimeType,
    maxSizeBytes: MAX_SIZE_BYTES,
  });

  const rows = [];
  for (const leadId of ids) {
    const shareToken = await generateShareToken();
    const [result] = await pool.query(
      `INSERT INTO counselling_session_media (company_id, session_id, lead_id, media_type, file_url, share_token, created_by)
       VALUES (?,?,?,?,?,?,?)`,
      [session.company_id, sessionId, leadId, mediaType, key, shareToken, actorId]
    );
    rows.push({ id: result.insertId, leadId, shareToken });
  }

  await logActivity({ userId: actorId, module: "counselling", action: "media_capture", entityType: "counselling_session", entityId: sessionId, companyId: session.company_id, description: `Captured a ${mediaType} for ${ids.length} student(s)` });
  return rows;
}

export async function listSessionMedia(session, sessionId) {
  const [rows] = await pool.query(
    `SELECT m.id, m.lead_id AS leadId, l.name AS leadName, m.media_type AS mediaType, m.share_token AS shareToken, m.captured_at AS capturedAt
     FROM counselling_session_media m JOIN leads l ON l.id = m.lead_id
     WHERE m.session_id = ? AND m.company_id = ? ORDER BY m.captured_at ASC`,
    [sessionId, session.company_id]
  );
  return rows;
}

/** Public, token-only lookup — same no-login pattern as public lead forms.
 * Always mints a fresh short-lived signed URL rather than ever exposing
 * the permanent storage key to an unauthenticated caller. */
export async function getMediaByShareToken(token) {
  const [[row]] = await pool.query(
    `SELECT file_url, media_type AS mediaType, captured_at AS capturedAt FROM counselling_session_media WHERE share_token = ?`,
    [token]
  );
  if (!row) { const e = new Error("This link is invalid or has expired."); e.status = 404; throw e; }
  return { url: await getFileUrl(row.file_url, 3600), mediaType: row.mediaType, capturedAt: row.capturedAt };
}
