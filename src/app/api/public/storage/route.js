import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { badRequest, forbidden, withErrorHandling } from "@/lib/helpers/response";

const STORAGE_ROOT = process.env.LOCAL_STORAGE_PATH || path.join(process.cwd(), ".storage");

const MIME_BY_EXT = {
  pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain",
};

/**
 * Genuinely public — no session, no cookies — because a third-party embed
 * (Office Online Viewer, for ppt/xlsx/docx that browsers can't render
 * natively) fetches this URL itself, server-side, with none of the
 * viewer's own session. The signed, time-limited token (minted by
 * LocalProvider.getPublicSignedUrl, a separate token namespace from the
 * authenticated /api/storage/download) is the entire authorization —
 * restricted to the "resources" category only, since that's the one kind
 * of file this app already treats as shareable beyond its own tenant.
 */
export const GET = withErrorHandling(async (request) => {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key");
  const expires = Number(searchParams.get("expires"));
  const token = searchParams.get("token");
  const disposition = searchParams.get("disposition") === "attachment" ? "attachment" : "inline";
  if (!key || !expires || !token) return badRequest("Malformed link.");
  if (Date.now() > expires) return forbidden("This link has expired.");

  const expectedToken = crypto
    .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
    .update(`public:${key}:${expires}:${disposition}`)
    .digest("hex");
  if (token.length !== expectedToken.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))) {
    return forbidden("Invalid token.");
  }

  const keyMatch = key.match(/^companies\/(\d+)\/([^/]+)\//);
  if (!keyMatch || keyMatch[2] !== "resources") return forbidden("This link is not available.");

  const fullPath = path.resolve(STORAGE_ROOT, key);
  if (!fullPath.startsWith(STORAGE_ROOT)) return badRequest("Invalid file key.");

  const buffer = await fs.readFile(fullPath);
  const fileName = path.basename(key).replace(/^\d+-/, "");
  const ext = fileName.split(".").pop()?.toLowerCase();
  const headers = { "Content-Disposition": `${disposition}; filename="${fileName}"` };
  if (MIME_BY_EXT[ext]) headers["Content-Type"] = MIME_BY_EXT[ext];
  return new Response(buffer, { headers });
});
