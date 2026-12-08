import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { saveSessionStep } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.step) return badRequest("step is required.");
  await saveSessionStep(session, id, body.step, { resourceFileId: body.resourceFileId, notes: body.notes, silent: !!body.silent }, session.id);
  return ok({ saved: true });
}));
