import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { getCounsellingGroupDetail } from "@/lib/modules/crm/actions/counsellingGroups";
import { listSessionsForGroup } from "@/lib/modules/crm/actions/counsellingSessions";
import ForbiddenState from "@/components/shared/ForbiddenState";
import GroupDetailView from "@/components/crm/counselling/GroupDetailView";

export default async function CounsellingGroupPage({ params }) {
  const { groupId } = await params;
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const { group, members } = await getCounsellingGroupDetail(session, groupId);
  const sessions = await listSessionsForGroup(session, groupId);

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">{group.display_name}</h1>
      <p className="text-muted-foreground text-sm mb-6">{members.length} student(s)</p>
      <GroupDetailView group={group} members={members} initialSessions={sessions} />
    </div>
  );
}
