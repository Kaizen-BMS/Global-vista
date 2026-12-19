import crypto from "crypto";
import { badRequest, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { DBProvider } from "@/lib/storage/DBProvider";

const MIME_BY_EXT = {
  pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain",
};

/**
 * DBProvider counterpart of /api/public/storage — genuinely public, no
 * session, restricted to the "resources" category exactly like the
 * local version, with the signed token as the sole authorization.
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
    .update(`db-public:${key}:${expires}:${disposition}`)
    .digest("hex");
  if (token.length !== expectedToken.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))) {
    return forbidden("Invalid token.");
  }

  const keyMatch = key.match(/^companies\/(\d+)\/([^/]+)\//);
  if (!keyMatch || keyMatch[2] !== "resources") return forbidden("This link is not available.");

  const buffer = await new DBProvider().getBuffer(key);
  const fileName = key.split("/").pop().replace(/^\d+-/, "");
  const ext = fileName.split(".").pop()?.toLowerCase();
  const headers = { "Content-Disposition": `${disposition}; filename="${fileName}"` };
  if (MIME_BY_EXT[ext]) headers["Content-Type"] = MIME_BY_EXT[ext];
  return new Response(buffer, { headers });
});
