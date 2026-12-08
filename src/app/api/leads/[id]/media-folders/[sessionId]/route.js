import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getMediaFolderContents } from "@/lib/modules/crm/actions/sessionMedia";

export const GET = withErrorHandling(async (request, context) => {
  const { id, sessionId } = await context.params;
  const session = await getSession();
  if (!(await can(session, "leads.view"))) return forbidden();
  return ok({ items: await getMediaFolderContents(session, sessionId, id) });
});
