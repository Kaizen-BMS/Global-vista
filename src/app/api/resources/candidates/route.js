import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listResourceCandidates } from "@/lib/modules/crm/actions/resources";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { searchParams } = new URL(request.url);
  const workshopType = searchParams.get("workshopType");
  const accessType = searchParams.get("accessType");
  if (!workshopType || !accessType) return badRequest("workshopType and accessType are required.");
  return ok({ files: await listResourceCandidates(session, { workshopType, accessType }) });
});
