import { getSession } from "@/lib/auth";
import { ok, unauthorized, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { updateChildCompany, deleteChildCompany } from "@/lib/actions/companySwitch";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const PATCH = withCsrf(withErrorHandling(async (request, context) => {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return unauthorized();
  const body = await request.json();
  // updateChildCompany re-checks isSuperAdminAccount + can_create_child_companies
  // + that this id is actually one of this session's own schools server-side.
  await updateChildCompany(session, id, body);
  return ok({ updated: true });
}));

export const DELETE = withCsrf(withErrorHandling(async (request, context) => {
  const { id } = await context.params;
  const session = await getSession();
  if (!session) return unauthorized();
  const body = await request.json().catch(() => ({}));
  if (!body.confirmName) return badRequest("confirmName is required.");
  await deleteChildCompany(session, id, { confirmName: body.confirmName });
  return ok({ deleted: true });
}));
