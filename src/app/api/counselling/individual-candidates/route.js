import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listEligibleIndividualCandidates } from "@/lib/modules/crm/actions/counsellingSessions";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const query = new URL(request.url).searchParams.get("search");
  if (!query || !query.trim()) return badRequest("search is required.");
  return ok({ students: await listEligibleIndividualCandidates(session, query.trim()) });
});
