import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { recordResourcesOpened, listResourcesUsed } from "@/lib/modules/crm/actions/resources";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  await recordResourcesOpened(session, { sessionKind: "counselling", sessionId: id, resourceFileIds: body.resourceFileIds }, session.id);
  return ok({ resourcesUsed: await listResourcesUsed(session, "counselling", id) });
}));
