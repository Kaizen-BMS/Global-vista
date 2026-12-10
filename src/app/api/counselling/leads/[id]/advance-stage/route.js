import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { advanceGroupMemberStage } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "leads.update"))) return forbidden();
  const body = await request.json().catch(() => ({}));
  await advanceGroupMemberStage(session, id, body.sessionId, session.id);
  return ok();
}));
