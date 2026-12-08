import { withErrorHandling } from "@/lib/helpers/response";
import { getMediaByShareToken } from "@/lib/modules/crm/actions/sessionMedia";

// Genuinely public — no session, no permission check, just an unguessable
// token. Serves the bytes directly (never redirects through the
// authenticated /api/storage/download route, which would reject an
// anonymous student/parent) and renders inline rather than downloading.
export const GET = withErrorHandling(async (request, ctx) => {
  const { token } = await ctx.params;
  const { buffer, mimeType } = await getMediaByShareToken(token);
  return new Response(buffer, { headers: { "Content-Type": mimeType, "Content-Disposition": "inline" } });
});
