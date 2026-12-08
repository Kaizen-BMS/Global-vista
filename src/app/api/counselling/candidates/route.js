import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listCandidateStudentsForTheme } from "@/lib/modules/crm/actions/counsellingGroups";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const theme = new URL(request.url).searchParams.get("theme");
  if (!theme) return badRequest("theme is required.");
  return ok({ students: await listCandidateStudentsForTheme(session, theme) });
});
