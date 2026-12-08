import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { listCounsellingGroups } from "@/lib/modules/crm/actions/counsellingGroups";
import ForbiddenState from "@/components/shared/ForbiddenState";
import CounsellingHome from "@/components/crm/counselling/CounsellingHome";

export default async function CounsellingPage() {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const groups = await listCounsellingGroups(session);

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">Counselling</h1>
      <p className="text-muted-foreground text-sm mb-6 max-w-2xl">
        Run Micro-Group Workshops and Individual Counselling sessions — each one is camera-verified and walks through the 3-step procedure.
      </p>
      <CounsellingHome initialGroups={groups} />
    </div>
  );
}
