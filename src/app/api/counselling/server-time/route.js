import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { ok, forbidden, withErrorHandling } from "@/lib/helpers/response";

// Lets SessionCapture.js anchor its live video-overlay clock to the
// server's own time once per session, instead of the device's — the
// same "net se detect kare, device ke time se nahi" rule already
// applied to captured_at for photos, extended to the timestamp drawn
// onto video frames while a clip is recording.
export const GET = withErrorHandling(async () => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();
  return ok({ serverTime: Date.now() });
});
