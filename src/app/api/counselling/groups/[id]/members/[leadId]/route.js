import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { removeGroupMember } from "@/lib/modules/crm/actions/counsellingGroups";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const DELETE = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id, leadId } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  await removeGroupMember(session, id, leadId, session.id);
  return ok({ success: true });
}));
