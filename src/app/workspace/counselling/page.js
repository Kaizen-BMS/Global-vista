import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { listCounsellingGroups } from "@/lib/modules/crm/actions/counsellingGroups";
import { getAggregatedCounsellingGroups, getAggregatedCounsellingStats, listChildCompanies } from "@/lib/actions/companySwitch";
import { getLeadPipelineStages } from "@/lib/modules/crm/actions/leadPipelineStages";
import ForbiddenState from "@/components/shared/ForbiddenState";
import CounsellingHome from "@/components/crm/counselling/CounsellingHome";

export default async function CounsellingPage() {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const isOwner = !session.is_child_company && !!session.can_create_child_companies;
  const groups = isOwner ? await getAggregatedCounsellingGroups(session) : await listCounsellingGroups(session);
  const stats = isOwner ? await getAggregatedCounsellingStats(session) : null;
  const stages = isOwner ? [] : await getLeadPipelineStages(session);
  const schools = isOwner ? await listChildCompanies(session) : [];

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">Counselling</h1>
      <p className="text-muted-foreground text-sm mb-6 max-w-2xl">
        {isOwner
          ? "Micro-Group Workshops and session media across every school — open one to see its 3-step sessions and camera-verified proof."
          : "Run Introductory Workshops, Micro-Group Workshops, and Individual Counselling sessions."}
      </p>
      <CounsellingHome initialGroups={groups} isOwner={isOwner} homeCompanyId={session.home_company_id} gveCompanyId={session.company_id} stages={stages} stats={stats} schools={schools} />
    </div>
  );
}
