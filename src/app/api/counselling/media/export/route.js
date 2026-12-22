import { ZipArchive } from "archiver";
import { Readable } from "stream";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { forbidden, withErrorHandling } from "@/lib/helpers/response";
import { listAllSessionMediaForExport } from "@/lib/actions/companySwitch";
import { getFileBuffer } from "@/lib/services/StorageService";

/**
 * Streams every captured photo/video GVE can see as one ZIP, folder-wise
 * by School, then by the day it was captured (captured_at's own date, the
 * server-timestamp column — never anything client-supplied), then by the
 * SESSION itself — so two sessions run on the same day never get their
 * captures mixed into one folder. Files missing from storage (already
 * wiped before a backup) are skipped rather than failing the whole export.
 */
export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();

  const companyIdsParam = new URL(request.url).searchParams.get("companyIds");
  const companyIds = companyIdsParam ? companyIdsParam.split(",").map(Number).filter(Boolean) : null;
  const rows = await listAllSessionMediaForExport(session, { companyIds });

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on("error", (err) => console.error("Session media ZIP export error:", err.message));

  (async () => {
    for (const row of rows) {
      try {
        const buffer = await getFileBuffer(row.fileUrl);
        const day = new Date(row.capturedAt).toISOString().slice(0, 10);
        const safeSchool = row.schoolName.replace(/[^a-zA-Z0-9 _-]/g, "_").trim() || "Unknown School";
        const safeSession = `${(row.sessionLabel || "Session").replace(/[^a-zA-Z0-9 _-]/g, "_").trim()} (Session ${row.sessionId})`;
        const fileName = row.fileUrl.split("/").pop();
        archive.append(buffer, { name: `${safeSchool}/${day}/${safeSession}/${fileName}` });
      } catch (err) {
        console.error("Skipping missing file in session media export:", row.fileUrl, err.message);
      }
    }
    archive.finalize();
  })();

  return new Response(Readable.toWeb(archive), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="session-media-${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
});
