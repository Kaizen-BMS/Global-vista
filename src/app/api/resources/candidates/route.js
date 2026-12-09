import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listResourceCandidates, listResourceCandidatesAll } from "@/lib/modules/crm/actions/resources";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { searchParams } = new URL(request.url);
  const workshopType = searchParams.get("workshopType");
  const accessType = searchParams.get("accessType");
  if (!workshopType) return badRequest("workshopType is required.");
  // No accessType given → the new multi-select resource step wants both
  // view_only and printable candidates together, not one at a time.
  if (!accessType) return ok({ files: await listResourceCandidatesAll(session, workshopType) });
  return ok({ files: await listResourceCandidates(session, { workshopType, accessType }) });
});
