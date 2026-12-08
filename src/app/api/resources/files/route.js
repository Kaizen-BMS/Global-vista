import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, created, forbidden, badRequest, withErrorHandling } from "@/lib/helpers/response";
import { listResourceFiles, uploadResourceFile } from "@/lib/modules/crm/actions/resources";
import { withCsrf } from "@/lib/helpers/withCsrf";

export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const folderId = new URL(request.url).searchParams.get("folderId");
  if (!folderId) return badRequest("folderId is required.");
  return ok({ files: await listResourceFiles(session, folderId) });
});

export const POST = withCsrf(withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  const formData = await request.formData();
  const file = formData.get("file");
  const folderId = formData.get("folderId");
  const stepTag = formData.get("stepTag") || null;
  const accessType = formData.get("accessType") || "view_only";
  if (!file || typeof file === "string") return badRequest("No file provided.");
  if (!folderId) return badRequest("folderId is required.");

  const id = await uploadResourceFile(session, { folderId, stepTag, accessType, file }, session.id);
  return created({ id });
}));
