import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth";
import { forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";

const STORAGE_ROOT = process.env.LOCAL_STORAGE_PATH || path.join(process.cwd(), ".storage");

// Only matters for disposition=inline — a correct Content-Type is what
// lets the browser render a PDF/image/video in place instead of falling
// back to "download this unknown file" even though Content-Disposition
// says inline.
const MIME_BY_EXT = {
  pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
};

/**
 * Resolves LocalProvider signed URLs. Verifies the HMAC token AND that
 * the requesting session's company_id matches the key's embedded
 * company segment (companies/{id}/...) — belt-and-suspenders on top of
 * the signed token itself, since a leaked/forwarded signed URL should
 * still not cross a tenant boundary if the session checking it belongs
 * to a different company.
 */
export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!session) return forbidden("Sign in required.");

  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key");
  const expires = Number(searchParams.get("expires"));
  const token = searchParams.get("token");
  const disposition = searchParams.get("disposition") === "inline" ? "inline" : "attachment";
  if (!key || !expires || !token) return badRequest("Malformed download link.");
  if (Date.now() > expires) return forbidden("This download link has expired.");

  const expectedToken = crypto
    .createHmac("sha256", process.env.CRM_JWT_SECRET || "dev-secret")
    .update(`${key}:${expires}:${disposition}`)
    .digest("hex");
  if (token.length !== expectedToken.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))) {
    return forbidden("Invalid download token.");
  }

  const keyCompanySegment = key.match(/^companies\/(\d+)\//)?.[1];
  if (!keyCompanySegment || Number(keyCompanySegment) !== session.company_id) {
    return forbidden("This file does not belong to your company.");
  }

  const fullPath = path.resolve(STORAGE_ROOT, key);
  if (!fullPath.startsWith(STORAGE_ROOT)) return badRequest("Invalid file key.");

  const buffer = await fs.readFile(fullPath);
  const fileName = path.basename(key).replace(/^\d+-/, "");
  const ext = fileName.split(".").pop()?.toLowerCase();
  const headers = { "Content-Disposition": `${disposition}; filename="${fileName}"` };
  if (disposition === "inline" && MIME_BY_EXT[ext]) headers["Content-Type"] = MIME_BY_EXT[ext];
  return new Response(buffer, { headers });
});