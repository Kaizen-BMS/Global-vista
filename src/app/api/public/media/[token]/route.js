import { withErrorHandling } from "@/lib/helpers/response";
import { getMediaByShareToken } from "@/lib/modules/crm/actions/sessionMedia";

// Genuinely public — no session, no permission check, just an unguessable
// token. Always redirects to a freshly-minted short-lived signed URL,
// never the permanent storage key.
export const GET = withErrorHandling(async (request, ctx) => {
  const { token } = await ctx.params;
  const { url } = await getMediaByShareToken(token);
  return Response.redirect(url, 302);
});
