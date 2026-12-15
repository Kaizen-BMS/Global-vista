import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listCounsellingGroups, createCounsellingGroup } from "@/lib/modules/crm/actions/counsellingGroups";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const stageName = new URL(request.url).searchParams.get("stageName") || undefined;
  return ok({ groups: await listCounsellingGroups(session, stageName) });
});

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.theme) return badRequest("theme is required.");
  if (!body.stageName) return badRequest("stageName is required.");
  const result = await createCounsellingGroup(session, { theme: body.theme, stageName: body.stageName, leadIds: body.leadIds }, session.id);
  return created(result);
}));
