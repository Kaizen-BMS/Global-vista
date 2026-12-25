import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getCareerComparisonPdfUrl } from "@/lib/modules/crm/actions/counsellingSessions";

export const GET = withErrorHandling(async (request, ctx) => {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { url, fileName } = await getCareerComparisonPdfUrl(session, id);
  return ok({ url, fileName });
});
