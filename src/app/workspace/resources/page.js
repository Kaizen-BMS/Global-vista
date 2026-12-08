import { getSession } from "@/lib/auth";
import { can, isSuperAdminAccount } from "@/lib/helpers/permissions";
import { listResourceFolders } from "@/lib/modules/crm/actions/resources";
import ForbiddenState from "@/components/shared/ForbiddenState";
import ResourcesBrowser from "@/components/crm/resources/ResourcesBrowser";

export default async function ResourcesPage() {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return <ForbiddenState />;

  const canManage = isSuperAdminAccount(session) && !!session.can_create_child_companies;
  const folders = await listResourceFolders(session, {});

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground mb-1">Resources</h1>
      <p className="text-muted-foreground text-sm mb-6 max-w-2xl">
        {canManage
          ? "Material for Introductory, Micro-Group, and Individual counselling sessions — organize it into folders here, and every school can see it."
          : "Material provided by Global Vista for your counselling sessions — organized by workshop type."}
      </p>
      <ResourcesBrowser initialFolders={folders} canManage={canManage} />
    </div>
  );
}
