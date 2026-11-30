import Link from "next/link";
import {
  Contact2, CalendarClock, TrendingUp, Sparkles, Users, Building2, Network,
  BadgeCheck, ShieldCheck, KeyRound, FileText, ListTodo, PartyPopper, Bell, LogIn, Lock,
  CreditCard, Receipt, CalendarCheck,
} from "lucide-react";

const ICONS = {
  contact: Contact2, calendar: CalendarClock, trending: TrendingUp, sparkles: Sparkles,
  users: Users, building: Building2, network: Network, badge: BadgeCheck, shield: ShieldCheck,
  key: KeyRound, file: FileText, list: ListTodo, party: PartyPopper, bell: Bell, login: LogIn, lock: Lock,
  card: CreditCard, receipt: Receipt, calendarCheck: CalendarCheck,
};

const ACCENTS = {
  indigo: "text-indigo-400 bg-indigo-500/10", green: "text-emerald-400 bg-emerald-500/10",
  yellow: "text-amber-400 bg-amber-500/10", red: "text-red-400 bg-red-500/10",
  blue: "text-sky-400 bg-sky-500/10", purple: "text-violet-400 bg-violet-500/10",
  neutral: "text-muted-foreground bg-muted-foreground/10",
};

export function Kpi({ label, value, icon, accent = "indigo", hint, href, compact = false }) {
  const Icon = ICONS[icon];
  const content = (
    <>
      <div className="min-w-0">
        <p className={`text-muted-foreground mb-1 truncate ${compact ? "text-[11px]" : "text-xs"}`}>{label}</p>
        <p className={`text-foreground font-semibold tabular-nums ${compact ? "text-lg" : "text-xl"}`}>{value}</p>
        {hint && <p className="text-muted-foreground text-[11px] mt-0.5">{hint}</p>}
      </div>
      {Icon && <div className={`${compact ? "h-7 w-7" : "h-9 w-9"} shrink-0 rounded-lg flex items-center justify-center ${ACCENTS[accent]}`}><Icon className={compact ? "h-3.5 w-3.5" : "h-4.5 w-4.5"} /></div>}
    </>
  );
  const className = `bg-card border border-border rounded-xl flex items-center justify-between transition-all print:break-inside-avoid ${compact ? "p-2.5" : "p-4"}`;
  return href ? (
    <Link href={href} className={`${className} cursor-pointer hover:border-border hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/20`}>{content}</Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

/** `schoolCount` is only ever passed on GVE's own dashboard (every other
 * company omits it) — adds a "Total Schools" card up front, since that's
 * the one number this grid otherwise has no room for. `compact` likewise
 * only ever true for GVE — see the same flag on the charts section. */
export function CrmKpiGrid({ crm, isChildCompany = false, schoolCount = null, compact = false }) {
  const cards = [
    ...(schoolCount === null ? [] : [{ label: "Total Schools", value: schoolCount, icon: "building", accent: "purple", href: "/workspace/settings/schools" }]),
    { label: isChildCompany ? "Total Students" : "Total Leads", value: crm.totalLeads, icon: "contact", accent: "indigo", href: "/workspace/lead-management" },
    ...(isChildCompany ? [] : [{ label: "Assigned to Me", value: crm.myLeads, icon: "users", accent: "blue", href: "/workspace/lead-management?assignedTo=me" }]),
    { label: "Unassigned", value: crm.unassignedLeads, icon: "sparkles", accent: crm.unassignedLeads > 0 ? "yellow" : "neutral", href: "/workspace/lead-management?assignedTo=unassigned" },
    { label: "Today's Follow-ups", value: crm.todaysFollowups, icon: "calendar", accent: "yellow", href: "/workspace/followups" },
    ...(isChildCompany ? [] : [{ label: "Conversion Rate", value: `${crm.conversionRate}%`, icon: "trending", accent: "green", href: "/workspace/lead-management" }]),
  ];
  const lgCols = isChildCompany ? "lg:grid-cols-3" : compact ? "lg:grid-cols-6" : "lg:grid-cols-5";
  return <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2.5 ${lgCols}`}>{cards.map((c) => <Kpi key={c.label} {...c} compact={compact} />)}</div>;
}

/** Platform subscription billing — what THIS company has actually paid the
 * platform, distinct from the "Payments" section above (which is money
 * this company collects FROM its own leads/customers). Rendered whenever
 * the company has a subscription at all (trial/manual/free included) —
 * previously gated on "at least one real payment exists", which hid the
 * whole section, "Current Plan" and all, for any company that hadn't paid
 * yet. Every card already links to Settings > Subscription, where the
 * actual Upgrade/Downgrade/Cancel actions live. */
export function SubscriptionKpiGrid({ planName, state, daysRemaining, cancelAtPeriodEnd, totalPaid, currency, lastPaymentAmount, lastPaymentDate, gateway }) {
  const planHint = cancelAtPeriodEnd
    ? `Cancels in ${daysRemaining ?? "?"} day${daysRemaining === 1 ? "" : "s"}`
    : state === "trial" && daysRemaining != null
    ? `Trial · ${daysRemaining} day${daysRemaining === 1 ? "" : "s"} left`
    : daysRemaining != null && daysRemaining >= 0 && daysRemaining <= 7
    ? `Renews in ${daysRemaining} day${daysRemaining === 1 ? "" : "s"}`
    : null;
  const cards = [
    { label: "Current Plan", value: planName || "—", icon: "calendarCheck", accent: cancelAtPeriodEnd ? "yellow" : "indigo", hint: planHint, href: "/workspace/settings/subscription" },
    { label: "Total Paid", value: `${currency} ${Number(totalPaid).toLocaleString()}`, icon: "card", accent: "green", href: "/workspace/settings/subscription" },
    { label: "Last Payment", value: lastPaymentAmount != null ? `${currency} ${Number(lastPaymentAmount).toLocaleString()}` : "—", icon: "receipt", accent: "blue", hint: lastPaymentDate ? `${lastPaymentDate}${gateway ? ` · ${gateway}` : ""}` : null, href: "/workspace/settings/subscription" },
  ];
  return <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{cards.map((c) => <Kpi key={c.label} {...c} />)}</div>;
}

export function OrgKpiGrid({ activeUsers, roles, lockedAccounts, org, anniversaryCount, unreadNotifications, recentLoginCount }) {
  const cards = [
    { label: "Employees", value: activeUsers, icon: "users", accent: "blue", href: "/workspace/users" },
    { label: "Departments", value: org.departments, icon: "building", accent: "indigo", href: "/workspace/settings/organization" },
    { label: "Branches", value: org.branches, icon: "network", accent: "purple", href: "/workspace/settings/organization" },
    { label: "Designations", value: org.designations, icon: "badge", accent: "indigo", href: "/workspace/settings/organization" },
    { label: "Roles", value: roles, icon: "shield", accent: "green", href: "/workspace/roles" },
    { label: "Permissions", value: org.permissions, icon: "key", accent: "neutral", href: "/workspace/roles" },
    { label: "Documents", value: org.documents, icon: "file", accent: "yellow", href: "/workspace/documents" },
    { label: "Pending Tasks", value: org.pendingTasks, icon: "list", accent: org.pendingTasks > 0 ? "yellow" : "neutral", href: "/workspace/reports/tasks" },
    { label: "Upcoming Anniversaries", value: anniversaryCount, icon: "party", accent: "purple", hint: "next 30 days", href: "/workspace/users" },
    { label: "Notifications", value: unreadNotifications, icon: "bell", accent: unreadNotifications > 0 ? "red" : "neutral", hint: "unread", href: "/workspace/notifications" },
    { label: "Recent Logins", value: recentLoginCount, icon: "login", accent: "blue", hint: "last 7 days", href: "/workspace/activity-logs" },
    { label: "Locked Accounts", value: lockedAccounts, icon: "lock", accent: lockedAccounts > 0 ? "red" : "neutral", href: "/workspace/users" },
  ];
  return <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{cards.map((c) => <Kpi key={c.label} {...c} />)}</div>;
}
