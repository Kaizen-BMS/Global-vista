import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { getMissingAcademicDataLeads, getIncompleteCareerPlansLeads, getFollowupAlertLeads } from "@/lib/modules/crm/actions/insightsAlerts";
import { getAggregatedMissingAcademicDataLeads, getAggregatedIncompleteCareerPlansLeads, getAggregatedFollowupAlertLeads } from "@/lib/actions/companySwitch";

const TYPES = ["missingAcademicData", "incompleteCareerPlans", "followupPending", "followupOverdue"];

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "reports.insights.view"))) return forbidden();

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  if (!TYPES.includes(type)) return badRequest("type must be one of: " + TYPES.join(", "));

  const isOwner = !session.is_child_company && !!session.can_create_child_companies;
  const schoolIdsParam = searchParams.get("schoolIds");
  const schoolIds = isOwner && schoolIdsParam ? schoolIdsParam.split(",").filter(Boolean) : undefined;

  let rows;
  if (type === "missingAcademicData") {
    rows = isOwner ? await getAggregatedMissingAcademicDataLeads(session, { schoolIds }) : await getMissingAcademicDataLeads(session);
  } else if (type === "incompleteCareerPlans") {
    rows = isOwner ? await getAggregatedIncompleteCareerPlansLeads(session, { schoolIds }) : await getIncompleteCareerPlansLeads(session);
  } else {
    const followupType = type === "followupOverdue" ? "overdue" : "pending";
    rows = isOwner ? await getAggregatedFollowupAlertLeads(session, { type: followupType, schoolIds }) : await getFollowupAlertLeads(session, { type: followupType });
  }

  return ok({ rows });
});
