import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { getSessionDetail } from "@/lib/modules/crm/actions/counsellingSessions";
import { listResourceFolders } from "@/lib/modules/crm/actions/resources";
import ForbiddenState from "@/components/shared/ForbiddenState";
import SessionRunner from "@/components/crm/counselling/SessionRunner";

export default async function CounsellingSessionPage({ params }) {
  const { sessionId } = await params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const detail = await getSessionDetail(session, sessionId);
  const folders = await listResourceFolders(session, { workshopType: detail.session.session_type });

  const attendees = detail.session.session_type === "micro_group"
    ? (detail.members || []).map((m) => ({ id: m.leadId, name: m.name }))
    : [{ id: detail.session.lead_id, name: detail.session.leadName }];

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">
        {detail.session.session_type === "micro_group" ? detail.session.groupName : detail.session.leadName}
      </h1>
      <p className="text-muted-foreground text-sm mb-6">
        {detail.session.session_type === "micro_group" ? "Micro-Group Workshop Session" : "Individual Counselling Session"}
      </p>
      <SessionRunner initialSession={detail.session} attendees={attendees} folders={folders} initialMedia={detail.media} />
    </div>
  );
}
