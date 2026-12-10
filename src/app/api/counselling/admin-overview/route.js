import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getAggregatedSessionOverview } from "@/lib/actions/companySwitch";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const workshopType = new URL(request.url).searchParams.get("workshopType") === "introductory" ? "introductory" : "micro_group";
  return ok({ items: await getAggregatedSessionOverview(session, workshopType) });
});
