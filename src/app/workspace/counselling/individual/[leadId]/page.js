import { pool } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { NOT_DELETED } from "@/lib/helpers/db";
import { listSessionsForLead } from "@/lib/modules/crm/actions/counsellingSessions";
import ForbiddenState from "@/components/shared/ForbiddenState";
import IndividualLeadView from "@/components/crm/counselling/IndividualLeadView";

export default async function CounsellingIndividualPage({ params }) {
  const { leadId } = await params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const [[lead]] = await pool.query(`SELECT id, name FROM leads WHERE id = ? AND company_id = ? AND ${NOT_DELETED}`, [leadId, session.company_id]);
  if (!lead) return <ForbiddenState />;
  const sessions = await listSessionsForLead(session, leadId);

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">{lead.name}</h1>
      <p className="text-muted-foreground text-sm mb-6">Individual Counselling</p>
      <IndividualLeadView lead={lead} initialSessions={sessions} />
    </div>
  );
}
