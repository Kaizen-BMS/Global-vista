import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listWorkshopSessions, createWorkshopSession } from "@/lib/modules/crm/actions/workshopAttendance";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const { searchParams } = new URL(request.url);
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("pageSize")) || 20;
  return ok(await listWorkshopSessions(session, { page, pageSize }));
});

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const body = await request.json();
  if (!body.title) return badRequest("title is required.");
  if (!body.scheduledAt) return badRequest("scheduledAt is required.");
  const id = await createWorkshopSession(session, { title: body.title, stageName: body.stageName || null, scheduledAt: body.scheduledAt, notes: body.notes, locationLat: body.locationLat, locationLng: body.locationLng }, session.id);
  return created({ id });
}));
