import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { getUniformPipelineStages, renamePipelineStageForAllSchools, addPipelineStageAtStartForAllSchools } from "@/lib/actions/companySwitch";
import { withCsrf } from "@/lib/helpers/withCsrf";

// GVE-only: manages pipeline stages across EVERY school at once (they're
// all provisioned identically) — distinct from the per-school
// /api/settings/schools/[schoolId]/pipeline-stages route, which still
// exists for a single school that has genuinely diverged.

export const GET = withErrorHandling(async () => {
  const session = await getSession();
  if (!(await can(session, "leads.view")) || !session.can_create_child_companies) return forbidden();
  const stages = await getUniformPipelineStages(session);
  return ok({ stages });
});

export const PATCH = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "leads.update")) || !session.can_create_child_companies) return forbidden();
  const body = await request.json();
  if (!body?.oldName) return badRequest("oldName is required.");
  if (!body?.newName || !String(body.newName).trim()) return badRequest("newName is required.");
  const result = await renamePipelineStageForAllSchools(session, body.oldName, body.newName, session.id);
  return ok(result);
}));

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "leads.update")) || !session.can_create_child_companies) return forbidden();
  const body = await request.json();
  if (!body?.name || !String(body.name).trim()) return badRequest("Stage name is required.");
  const result = await addPipelineStageAtStartForAllSchools(session, body.name, session.id);
  return ok(result);
}));
