import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listCounsellingGroups, createCounsellingGroup } from "@/lib/modules/crm/actions/counsellingGroups";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async () => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  return ok({ groups: await listCounsellingGroups(session) });
});

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.theme) return badRequest("theme is required.");
  const result = await createCounsellingGroup(session, { theme: body.theme, leadIds: body.leadIds }, session.id);
  return created(result);
}));
