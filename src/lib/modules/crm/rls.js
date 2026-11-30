import "server-only";
import { isSuperAdmin, getRolePermissionSlugs } from "@/lib/helpers/permissions";

// Was a hardcoded list of counsellor role SLUGS — broke for any role a
// company created or renamed that wasn't one of those four literal
// strings (confirmed live: "Sales Manager" users in two real companies
// have the leads.view permission granted but, because their role slug
// isn't in a hardcoded list, fell through to the final `1=0` branch and
// saw zero leads — including leads assigned directly to them). Driving
// this off the actual leads.view permission grant instead means it works
// for every role, including ones created after this code was written.
// "principal" joins the hardcoded list below for a different reason than
// "admin"/"management" are there historically — not a regression of the
// lesson above. Unlike "Sales Manager" (a company's own custom-created
// role, unpredictable slug), "principal" is a FIXED slug this codebase
// itself seeds for every school (provisioning.js's schoolRoles) and is
// never user-renameable at the slug level — only its display `name` is
// (confirmed live: company 32 renamed the role to "School Principal" but
// its slug is still exactly "principal"). The seeded principalPerms only
// ever grant leads.view, which the branch below would otherwise restrict
// to assigned-to-them-or-unassigned — wrong for a Principal, who needs
// their whole school's leads visible, same as the Company Owner account
// that's *also* informally called "Principal" (see roleDisplay.js) and
// already gets full visibility via isSuperAdmin.
export async function getVisibleLeadFilter(session) {
  if (isSuperAdmin(session) || ["admin", "management", "principal"].includes(session.role_slug)) {
    return { where: "l.company_id = ?", params: [session.company_id] };
  }

  const permSlugs = await getRolePermissionSlugs(session.role_id);
  if (permSlugs.includes("leads.view")) {
    // Leads they own, plus the unassigned pool so they have something to
    // claim — without this, a lead nobody has assigned yet (e.g. a fresh
    // public-form submission) would be invisible to everyone below
    // Admin/Management, with no way for anyone to ever find it.
    return { where: "l.company_id = ? AND (l.assigned_to = ? OR l.assigned_to IS NULL)", params: [session.company_id, session.id] };
  }

  return { where: "l.company_id = ? AND 1=0", params: [session.company_id] };
}

export function canViewAllRecords(session) {
  return isSuperAdmin(session) || ["admin", "management", "principal"].includes(session.role_slug);
}