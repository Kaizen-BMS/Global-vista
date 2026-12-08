import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { saveWorkshopAttendance } from "@/lib/modules/crm/actions/workshopAttendance";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!Array.isArray(body.rows)) return badRequest("rows must be an array.");
  await saveWorkshopAttendance(session, id, body.rows, session.id);
  return ok({ saved: true });
}));
