import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { saveLeadCareerChoices } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const PUT = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  await saveLeadCareerChoices(session, id, body, session.id);
  return ok({ saved: true });
}));
