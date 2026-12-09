import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { startSession } from "@/lib/modules/crm/actions/counsellingSessions";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.sessionType) return badRequest("sessionType is required.");
  const id = await startSession(session, { sessionType: body.sessionType, groupId: body.groupId, leadId: body.leadId, locationLat: body.locationLat, locationLng: body.locationLng }, session.id);
  return created({ id });
}));
