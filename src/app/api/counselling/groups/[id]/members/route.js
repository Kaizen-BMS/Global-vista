import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { addGroupMembers } from "@/lib/modules/crm/actions/counsellingGroups";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.leadIds?.length) return badRequest("leadIds is required.");
  await addGroupMembers(session, id, body.leadIds, session.id);
  return created({ success: true });
}));
