import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { updateLead } from "@/lib/modules/crm/actions/leads";
import { updateLeadBuiltinFieldAggregated } from "@/lib/actions/companySwitch";
import { withCsrf } from "@/lib/helpers/withCsrf";

// A dedicated, narrow endpoint for a single inline-editable BUILT-IN
// column on the Students list (Gender, so far) — same reasoning as
// custom-field-value/route.js: GVE's combined view needs its own path
// since `id` usually belongs to a school, not GVE itself. Only ever
// write a field explicitly allowlisted here, never anything the generic
// "Edit Student" form's own PUT /api/leads/:id already covers.
const ALLOWED_FIELDS = new Set(["gender"]);

export const PUT = withCsrf(withErrorHandling(async (request, ctx) => {
  const session = await getSession();
  if (!(await can(session, "leads.update"))) return forbidden();
  const { id } = await ctx.params;
  const { fieldKey, value } = await request.json();
  if (!ALLOWED_FIELDS.has(fieldKey)) return badRequest("Unknown field.");

  if (session.can_create_child_companies) {
    await updateLeadBuiltinFieldAggregated(session, id, fieldKey, value ?? "", session.id);
    return ok();
  }
  await updateLead(session, id, { [fieldKey]: value ?? "" }, session.id);
  return ok();
}));
