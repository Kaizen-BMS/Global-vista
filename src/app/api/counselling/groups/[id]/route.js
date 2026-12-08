import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getCounsellingGroupDetail, deleteCounsellingGroup } from "@/lib/modules/crm/actions/counsellingGroups";
import { listSessionsForGroup } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const detail = await getCounsellingGroupDetail(session, id);
  const sessions = await listSessionsForGroup(session, id);
  return ok({ ...detail, sessions });
});

export const DELETE = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  await deleteCounsellingGroup(session, id, session.id);
  return ok({ success: true });
}));
