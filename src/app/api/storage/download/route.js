import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth";
import { forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { resolveOwningCompanyId } from "@/lib/modules/crm/actions/resources";
import { aggregatedCompanyIds } from "@/lib/actions/companySwitch";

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
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain",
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

  const keyMatch = key.match(/^companies\/(\d+)\/([^/]+)\//);
  const keyCompanyId = keyMatch ? Number(keyMatch[1]) : null;
  const keyCategory = keyMatch ? keyMatch[2] : null;
  if (!keyCompanyId) return forbidden("This file does not belong to your company.");

  // Resources is the one category genuinely shared across a school and
  // GVE (GVE stocks it once under its own company id; every school only
  // ever reads it) — the signed HMAC token above is the real gate here,
  // this is just recognizing the key as "this session's" for that case.
  let allowed = keyCategory === "resources" ? keyCompanyId === await resolveOwningCompanyId(session) : keyCompanyId === session.company_id;
  // GVE (the parent/owner account) can also pull any of its own schools'
  // files straight from the combined views (e.g. the Session Media
  // browser) without having switched/peeked into that school first.
  if (!allowed && session.can_create_child_companies) {
    const ids = await aggregatedCompanyIds(session);
    allowed = ids.includes(keyCompanyId);
  }
  if (!allowed) return forbidden("This file does not belong to your company.");

  const fullPath = path.resolve(STORAGE_ROOT, key);
  if (!fullPath.startsWith(STORAGE_ROOT)) return badRequest("Invalid file key.");

  const buffer = await fs.readFile(fullPath);
  const fileName = path.basename(key).replace(/^\d+-/, "");
  const ext = fileName.split(".").pop()?.toLowerCase();
  const headers = { "Content-Disposition": `${disposition}; filename="${fileName}"` };
  if (disposition === "inline" && MIME_BY_EXT[ext]) headers["Content-Type"] = MIME_BY_EXT[ext];
  return new Response(buffer, { headers });
});