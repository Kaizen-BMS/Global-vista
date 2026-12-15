import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listCandidateStudentsForTheme } from "@/lib/modules/crm/actions/counsellingGroups";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { searchParams } = new URL(request.url);
  const theme = searchParams.get("theme");
  const stageName = searchParams.get("stageName");
  if (!theme) return badRequest("theme is required.");
  if (!stageName) return badRequest("stageName is required.");
  return ok({ students: await listCandidateStudentsForTheme(session, theme, stageName) });
});
