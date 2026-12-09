import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { deleteResourceFile, getResourceFileViewUrl } from "@/lib/modules/crm/actions/resources";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { url, viewerUrl, downloadUrl, fileName } = await getResourceFileViewUrl(session, id);
  return ok({ url, viewerUrl, downloadUrl, fileName });
});

export const DELETE = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  await deleteResourceFile(session, id, session.id);
  return ok({ deleted: true });
}));
