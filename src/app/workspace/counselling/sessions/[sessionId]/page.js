import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { getSessionDetail, getIndividualIntakeFields } from "@/lib/modules/crm/actions/counsellingSessions";
import ForbiddenState from "@/components/shared/ForbiddenState";
import SessionRunner from "@/components/crm/counselling/SessionRunner";

export default async function CounsellingSessionPage({ params }) {
  const { sessionId } = await params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const detail = await getSessionDetail(session, sessionId);
  const isIndividual = detail.session.session_type !== "micro_group";

  const attendees = detail.session.session_type === "micro_group"
    ? (detail.members || []).map((m) => ({ id: m.leadId, name: m.name, careerChoice1: m.careerChoice1, careerChoice2: m.careerChoice2, careerChoice3: m.careerChoice3 }))
    : [{ id: detail.session.lead_id, name: detail.session.leadName }];

  // The UDAAN AI Career Research form pre-fills from whatever's already on
  // the student's own profile — same custom fields the Students table
  // itself reads, so this and that list never disagree.
  const intakeFields = isIndividual ? await getIndividualIntakeFields(session, detail.session.lead_id) : null;

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">
        {detail.session.session_type === "micro_group" ? detail.session.groupName : detail.session.leadName}
      </h1>
      <p className="text-muted-foreground text-sm mb-6">
        {detail.session.session_type === "micro_group" ? "Micro-Group Workshop Session" : "Individual Counselling Session"}
      </p>
      <SessionRunner initialSession={detail.session} attendees={attendees} initialAttendance={detail.attendance} initialMedia={detail.media} initialResourcesUsed={detail.resourcesUsed} intakeFields={intakeFields} />
    </div>
  );
}
