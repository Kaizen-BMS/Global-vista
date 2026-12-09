import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getAggregatedSessionMedia } from "@/lib/actions/companySwitch";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const companyIdsParam = new URL(request.url).searchParams.get("companyIds");
  const companyIds = companyIdsParam ? companyIdsParam.split(",").map(Number).filter(Boolean) : null;
  return ok({ items: await getAggregatedSessionMedia(session, { companyIds }) });
});
