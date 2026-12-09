import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { captureWorkshopMedia } from "@/lib/modules/crm/actions/workshopAttendance";
import { withCsrf } from "@/lib/helpers/withCsrf";

// Same "uploads immediately as it's taken" pattern as the counselling
// session media route — the presentation runs in another window, so this
// is the only proof-of-session mechanism available for a workshop.
export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();

  const formData = await request.formData();
  const file = formData.get("file");
  const mediaKind = formData.get("mediaKind") || undefined;
  if (!file || typeof file === "string") return badRequest("No file provided.");

  const buffer = Buffer.from(await file.arrayBuffer());
  const row = await captureWorkshopMedia(session, { workshopSessionId: id, buffer, mimeType: file.type, fileName: file.name, mediaKind }, session.id);
  return created({ row });
}));
