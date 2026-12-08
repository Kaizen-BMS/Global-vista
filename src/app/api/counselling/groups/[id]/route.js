import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getCounsellingGroupDetail } from "@/lib/modules/crm/actions/counsellingGroups";
import { listSessionsForGroup } from "@/lib/modules/crm/actions/counsellingSessions";

export const GET = withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const detail = await getCounsellingGroupDetail(session, id);
  const sessions = await listSessionsForGroup(session, id);
  return ok({ ...detail, sessions });
});
