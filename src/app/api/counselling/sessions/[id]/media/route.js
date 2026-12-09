import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { captureSessionMedia } from "@/lib/modules/crm/actions/sessionMedia";
import { withCsrf } from "@/lib/helpers/withCsrf";

// Called repeatedly by the browser's own automatic capture loop during a
// live session — every photo/clip POSTs here immediately as it's taken,
// so a crashed tab never loses what was already captured.
export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();

  const formData = await request.formData();
  const file = formData.get("file");
  const leadIdsRaw = formData.get("leadIds");
  const mediaKind = formData.get("mediaKind") || undefined;
  if (!file || typeof file === "string") return badRequest("No file provided.");
  if (!leadIdsRaw) return badRequest("leadIds is required.");

  let leadIds;
  try { leadIds = JSON.parse(leadIdsRaw); } catch { return badRequest("leadIds must be a JSON array."); }

  const buffer = Buffer.from(await file.arrayBuffer());
  const rows = await captureSessionMedia(session, { sessionId: id, leadIds, buffer, mimeType: file.type, fileName: file.name, mediaKind }, session.id);
  return created({ rows });
}));
