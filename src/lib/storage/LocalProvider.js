import "server-only";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { StorageProvider } from "@/lib/storage/StorageProvider";

// Deliberately writes outside /public — files must never be directly
// web-accessible by guessable path; access always goes through
// getSignedUrl(), which for Local means a short-lived signed download
// route (app/api/storage/download/[token]/route.js — not built in this
// batch, flagged as remaining work below), not a static file URL.
const STORAGE_ROOT = process.env.LOCAL_STORAGE_PATH || path.join(process.cwd(), ".storage");

function assertSafeKey(key) {
  // Prevent path traversal — a key containing ".." or an absolute path
  // must never resolve outside STORAGE_ROOT.
  const resolved = path.resolve(STORAGE_ROOT, key);
  if (!resolved.startsWith(STORAGE_ROOT)) {
    const err = new Error("Invalid storage key.");
    err.status = 400;
    throw err;
  }
  return resolved;
}

export class LocalProvider extends StorageProvider {
  async upload(buffer, key, _mimeType) {
    const fullPath = assertSafeKey(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return { key, provider: "local" };
  }

  async delete(key) {
    const fullPath = assertSafeKey(key);
    try {
      await fs.unlink(fullPath);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }

  async getSignedUrl(key, expiresInSeconds = 300, disposition = "attachment") {
    // Local provider "signed URL" is a short-lived signed token
    // resolved by a dedicated download route — not a direct file path.
    // disposition is part of the signed payload (not just a query param
    // the caller can flip) so a link minted "inline" (view-only, e.g.
    // Resources material) can't be turned into a forced download by
    // editing the URL.
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const token = crypto
      .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
      .update(`${key}:${expiresAt}:${disposition}`)
      .digest("hex");
    return `/api/storage/download?key=${encodeURIComponent(key)}&expires=${expiresAt}&disposition=${disposition}&token=${token}`;
  }

  /** Same signed-token idea as getSignedUrl, but resolved by a route with
   * NO session check at all — needed for handing a file to a third-party
   * embed (e.g. Office Online Viewer) that fetches the URL itself with no
   * login cookies. The "public" marker keeps this token namespace
   * separate from getSignedUrl's, so one can never be replayed as the
   * other even though both ultimately serve the same bytes. */
  async getPublicSignedUrl(key, expiresInSeconds = 600, disposition = "inline") {
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const token = crypto
      .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
      .update(`public:${key}:${expiresAt}:${disposition}`)
      .digest("hex");
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
    return `${appUrl}/api/public/storage?key=${encodeURIComponent(key)}&expires=${expiresAt}&disposition=${disposition}&token=${token}`;
  }

  /** Reads the raw bytes directly — for callers that serve a file
   * themselves (e.g. a public share route whose own unguessable token
   * IS the authorization), bypassing the authenticated /api/storage/download
   * route entirely rather than weakening that route's session check. */
  async getBuffer(key) {
    const fullPath = assertSafeKey(key);
    return fs.readFile(fullPath);
  }

  async exists(key) {
    const fullPath = assertSafeKey(key);
    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }
}