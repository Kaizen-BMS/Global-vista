import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { deleteResourceFolder, renameResourceFolder } from "@/lib/modules/crm/actions/resources";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const PATCH = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.name) return badRequest("name is required.");
  await renameResourceFolder(session, id, body.name, session.id);
  return ok({ renamed: true });
}));

export const DELETE = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  await deleteResourceFolder(session, id, session.id);
  return ok({ deleted: true });
}));
