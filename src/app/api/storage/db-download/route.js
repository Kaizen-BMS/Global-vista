import crypto from "crypto";
import { getSession } from "@/lib/auth";
import { forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { resolveOwningCompanyId } from "@/lib/modules/crm/actions/resources";
import { aggregatedCompanyIds } from "@/lib/actions/companySwitch";
import { DBProvider } from "@/lib/storage/DBProvider";

// Same Content-Type-for-inline-rendering table as the Local download route.
const MIME_BY_EXT = {
  pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain",
};

/**
 * Resolves DBProvider signed URLs — same tenant-boundary checks as
 * /api/storage/download, just reading bytes from storage_blobs instead
 * of local disk.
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
    .update(`db:${key}:${expires}:${disposition}`)
    .digest("hex");
  if (token.length !== expectedToken.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))) {
    return forbidden("Invalid download token.");
  }

  const keyMatch = key.match(/^companies\/(\d+)\/([^/]+)\//);
  const keyCompanyId = keyMatch ? Number(keyMatch[1]) : null;
  const keyCategory = keyMatch ? keyMatch[2] : null;
  if (!keyCompanyId) return forbidden("This file does not belong to your company.");

  let allowed = keyCategory === "resources" ? keyCompanyId === await resolveOwningCompanyId(session) : keyCompanyId === session.company_id;
  if (!allowed && session.can_create_child_companies) {
    const ids = await aggregatedCompanyIds(session);
    allowed = ids.includes(keyCompanyId);
  }
  if (!allowed) return forbidden("This file does not belong to your company.");

  const buffer = await new DBProvider().getBuffer(key);
  const fileName = key.split("/").pop().replace(/^\d+-/, "");
  const ext = fileName.split(".").pop()?.toLowerCase();
  const headers = { "Content-Disposition": `${disposition}; filename="${fileName}"` };
  if (disposition === "inline" && MIME_BY_EXT[ext]) headers["Content-Type"] = MIME_BY_EXT[ext];
  return new Response(buffer, { headers });
});
