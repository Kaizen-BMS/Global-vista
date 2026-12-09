import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { deleteWorkshopMediaItem } from "@/lib/modules/crm/actions/workshopAttendance";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const DELETE = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id, mediaId } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  await deleteWorkshopMediaItem(session, id, mediaId);
  return ok({ deleted: true });
}));
