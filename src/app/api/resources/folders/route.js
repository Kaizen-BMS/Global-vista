import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listResourceFolders, createResourceFolder } from "@/lib/modules/crm/actions/resources";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const workshopType = new URL(request.url).searchParams.get("workshopType") || null;
  return ok({ folders: await listResourceFolders(session, { workshopType }) });
});

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.name) return badRequest("Folder name is required.");
  // createResourceFolder re-checks isSuperAdminAccount + can_create_child_companies
  // server-side (only GVE can write to the shared tree), regardless of
  // what the workshops.manage check above already let through for a school.
  const id = await createResourceFolder(session, body, session.id);
  return created({ id });
}));
