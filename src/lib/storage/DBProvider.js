import "server-only";
import crypto from "crypto";
import { pool } from "@/lib/db";
import { StorageProvider } from "@/lib/storage/StorageProvider";

/**
 * Stores file bytes directly in this app's own MySQL database
 * (storage_blobs.content LONGBLOB) instead of the host's local disk.
 * Exists because Hostinger wipes the deployed working directory (and
 * therefore LocalProvider's .storage folder) on every redeploy — rows in
 * the database survive a redeploy the same way every other table does.
 * max_allowed_packet on this server is 1GB, far above any single capture,
 * so no chunking is needed.
 */
export class DBProvider extends StorageProvider {
  async upload(buffer, key, mimeType) {
    await pool.query(
      `INSERT INTO storage_blobs (storage_key, content, mime_type, size)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE content = VALUES(content), mime_type = VALUES(mime_type), size = VALUES(size), created_at = CURRENT_TIMESTAMP`,
      [key, buffer, mimeType || null, buffer.length]
    );
    return { key, provider: "db" };
  }

  async delete(key) {
    await pool.query(`DELETE FROM storage_blobs WHERE storage_key = ?`, [key]);
  }

  // Same signed-token idea as LocalProvider — resolved by a dedicated
  // route (app/api/storage/db-download) rather than a direct file path,
  // since a DB row has no URL of its own the way an S3-style bucket does.
  async getSignedUrl(key, expiresInSeconds = 300, disposition = "attachment") {
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const token = crypto
      .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
      .update(`db:${key}:${expiresAt}:${disposition}`)
      .digest("hex");
    return `/api/storage/db-download?key=${encodeURIComponent(key)}&expires=${expiresAt}&disposition=${disposition}&token=${token}`;
  }

  async getPublicSignedUrl(key, expiresInSeconds = 600, disposition = "inline") {
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const token = crypto
      .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
      .update(`db-public:${key}:${expiresAt}:${disposition}`)
      .digest("hex");
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
    return `${appUrl}/api/public/storage-db?key=${encodeURIComponent(key)}&expires=${expiresAt}&disposition=${disposition}&token=${token}`;
  }

  async getBuffer(key) {
    const [rows] = await pool.query(`SELECT content FROM storage_blobs WHERE storage_key = ?`, [key]);
    if (!rows.length) {
      const err = new Error("File not found.");
      err.status = 404;
      throw err;
    }
    return rows[0].content;
  }

  async exists(key) {
    const [rows] = await pool.query(`SELECT 1 FROM storage_blobs WHERE storage_key = ? LIMIT 1`, [key]);
    return rows.length > 0;
  }
}
