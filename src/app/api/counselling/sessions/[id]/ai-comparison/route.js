import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { generateAiComparison } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json().catch(() => ({}));
  const result = await generateAiComparison(session, id, session.id, { regenerate: !!body.regenerate, formValues: body.formValues || null });
  return ok(result);
}));
