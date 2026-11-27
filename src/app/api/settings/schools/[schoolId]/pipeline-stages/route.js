import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { getAggregatedPipelineStages, renamePipelineStageAggregated } from "@/lib/actions/companySwitch";
import { withCsrf } from "@/lib/helpers/withCsrf";

// GVE-only: lets Settings > Schools view/rename one specific school's own
// pipeline stages without switching into it — see getAggregatedPipelineStages/
// renamePipelineStageAggregated (companySwitch.js) for the actual
// cross-company resolution. A school managing its own stages still goes
// through the separate /api/leads/pipeline-stages route unchanged.

export const GET = withErrorHandling(async (request, ctx) => {
  const session = await getSession();
  if (!(await can(session, "leads.view")) || !session.can_create_child_companies) return forbidden();
  const { schoolId } = await ctx.params;
  const stages = await getAggregatedPipelineStages(session, schoolId);
  return ok({ stages });
});

export const PATCH = withCsrf(withErrorHandling(async (request, ctx) => {
  const session = await getSession();
  if (!(await can(session, "leads.update")) || !session.can_create_child_companies) return forbidden();
  const { schoolId } = await ctx.params;
  const body = await request.json();
  if (!body?.stageId) return badRequest("stageId is required.");
  if (!body?.name || !String(body.name).trim()) return badRequest("Stage name is required.");
  await renamePipelineStageAggregated(session, schoolId, body.stageId, body.name, session.id);
  return ok();
}));
