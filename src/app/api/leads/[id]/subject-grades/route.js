import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listLeadSubjectGrades, updateLeadSubjectGrade } from "@/lib/modules/crm/actions/leadSubjectGrades";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request, ctx) => {
  const session = await getSession();
  if (!(await can(session, "leads.view"))) return forbidden();
  const { id } = await ctx.params;
  return ok({ subjectGrades: await listLeadSubjectGrades(session, id) });
});

export const PATCH = withCsrf(withErrorHandling(async (request, ctx) => {
  const session = await getSession();
  if (!(await can(session, "leads.update"))) return forbidden();
  const { id } = await ctx.params;
  const { subjectGradeId, predictedGrade, previousYearPercentage } = await request.json();
  if (!subjectGradeId) return badRequest("subjectGradeId is required.");
  await updateLeadSubjectGrade(session, id, subjectGradeId, { predictedGrade, previousYearPercentage }, session.id);
  return ok();
}));
