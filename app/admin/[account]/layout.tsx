import Link from "next/link";
import type { ReactNode } from "react";
import { AccountTabs, type Tab } from "../../../components/admin/account-tabs";
import { OrderAlerts, OrderAlertsPrompt } from "../../../components/admin/order-alerts";
import { AdminFrame, Brand, Notice, Pill, SignOut } from "../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../lib/admin/auth";
import { pushPublicKey } from "../../../lib/push";

type Params = Promise<{ account: string }>;

export default function AccountLayout({ children, params }: { children: ReactNode; params: Params }) {
  return <AdminFrame><AccountFrame params={params}>{children}</AccountFrame></AdminFrame>;
}

/** One restaurant's admin: side bar (wide screens) or top bar and bottom tabs (phones), then the page. */
async function AccountFrame({ params, children }: { params: Params; children: ReactNode }) {
  const { account: accountId } = await params;
  const { db, user, account } = await requireAccount(accountId);
  const ordering = planAllows(account, "ordering") || user.isStaff;
  // New orders from the last 18 hours (a day's service), for the count beside Orders.
  const fresh = ordering
    ? await db.from("orders").select("id", { count: "exact", head: true }).eq("account_id", account.id).eq("status", "new")
      .gte("created_at", new Date(Date.now() - 18 * 3600_000).toISOString())
    : null;
  const tabs: Tab[] = [
    { path: "", label: "Menus", icon: "menus" },
    ...(ordering ? [{ path: "orders/", label: "Orders", icon: "orders" as const, count: fresh?.count ?? 0 }] : []),
    ...(ordering ? [{ path: "tables/", label: "Tables", icon: "tables" as const }] : []),
    { path: "qr/", label: "QR codes", icon: "qr" },
    ...(planAllows(account, "feedback") || user.isStaff ? [{ path: "feedback/", label: "Feedback", icon: "feedback" as const }] : []),
    ...(planAllows(account, "guest_list") || user.isStaff ? [{ path: "guests/", label: "Guest list", icon: "guests" as const }] : []),
    ...(ordering ? [{ path: "offers/", label: "Offers", icon: "offers" as const }] : []),
    ...(planAllows(account, "monthly_report") || user.isStaff ? [{ path: "report/", label: "Report", icon: "report" as const }] : []),
    { path: "settings/", label: "Settings", icon: "settings" },
    ...(user.isStaff ? [{ path: "team/", label: "Team", icon: "team" as const }] : []),
  ];
  const status = account.status === "cancelled" ? "offline" : account.status;
  const page = <div className="admin-app">
    <header className="admin-top"><Brand /><SignOut /></header>
    <AccountTabs accountId={account.id} accountName={account.name} tabs={tabs}
      detail={[account.plan?.name ? `${account.plan.name} plan` : "No plan", account.status !== "active" ? status : ""].filter(Boolean).join(" · ")}
      signOut={<SignOut className="admin-side-out" />} />
    <main className="admin-main" id="main">
      {(user.isStaff || user.accounts.length > 1) && <p className="admin-crumb"><Link href="/admin/">← {user.isStaff ? "Customers" : "Your restaurants"}</Link></p>}
      <div className="admin-title">
        <h1>{account.name}</h1>
        {account.status !== "active" && <Pill tone={account.status === "trial" ? "warn" : "off"}>{status}</Pill>}
      </div>
      {account.status === "cancelled" && <Notice><p>{user.isStaff
        ? "This customer is offline: guests see \"Menu not available\". Change the status in Settings to bring the menus back."
        : "Your menus are offline at the moment and guests can't see them. Please contact the GRWSURE team."}</p></Notice>}
      {ordering && <OrderAlertsPrompt />}
      {children}
    </main>
  </div>;
  // Alerts for new orders on every page: this restaurant's, and any other the user manages.
  // Skipped only for an owner of this one restaurant whose plan has no ordering.
  return ordering || user.accounts.length > 1
    ? <OrderAlerts accountId={account.id} initialCount={fresh?.count ?? 0} pushKey={pushPublicKey()}>{page}</OrderAlerts>
    : page;
}
