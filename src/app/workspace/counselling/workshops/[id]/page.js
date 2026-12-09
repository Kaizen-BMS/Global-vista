import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { getWorkshopSessionDetail } from "@/lib/modules/crm/actions/workshopAttendance";
import ForbiddenState from "@/components/shared/ForbiddenState";
import WorkshopDetailView from "@/components/crm/counselling/WorkshopDetailView";

export default async function WorkshopSessionPage({ params }) {
  const { id } = await params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const { session: workshopSession, roster, media, resourcesUsed } = await getWorkshopSessionDetail(session, id);

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">{workshopSession.title}</h1>
      <p className="text-muted-foreground text-sm mb-6">
        {workshopSession.stage_name ? `${workshopSession.stage_name} · ` : ""}{new Date(workshopSession.scheduled_at).toLocaleString()}
      </p>
      <WorkshopDetailView workshopSession={workshopSession} initialRoster={roster} initialMedia={media} initialResourcesUsed={resourcesUsed} />
    </div>
  );
}
