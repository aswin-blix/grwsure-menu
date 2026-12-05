import Link from "next/link";
import type { ReactNode } from "react";
import { AccountTabs } from "../../../components/admin/account-tabs";
import { AdminShell, Notice, Pill } from "../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../lib/admin/auth";

type Params = Promise<{ account: string }>;

export default function AccountLayout({ children, params }: { children: ReactNode; params: Params }) {
  return <AdminShell><AccountHeader params={params} />{children}</AdminShell>;
}

async function AccountHeader({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { user, account } = await requireAccount(accountId);
  const tabs = [
    { path: "", label: "Menus" },
    ...(planAllows(account, "ordering") || user.isStaff ? [{ path: "orders/", label: "Orders" }] : []),
    { path: "qr/", label: "QR codes" },
    ...(planAllows(account, "feedback") || user.isStaff ? [{ path: "feedback/", label: "Feedback" }] : []),
    ...(planAllows(account, "guest_list") || user.isStaff ? [{ path: "guests/", label: "Guest list" }] : []),
    ...(planAllows(account, "monthly_report") || user.isStaff ? [{ path: "report/", label: "Report" }] : []),
    { path: "settings/", label: "Settings" },
    ...(user.isStaff ? [{ path: "team/", label: "Team" }] : []),
  ];
  return <>
    {(user.isStaff || user.accounts.length > 1) && <p className="admin-crumb"><Link href="/admin/">← {user.isStaff ? "Customers" : "Your restaurants"}</Link></p>}
    <div className="admin-row" style={{ marginBottom: 12 }}>
      <h1 className="grow" style={{ margin: 0 }}>{account.name}</h1>
      {account.status !== "active" && <Pill tone={account.status === "trial" ? "warn" : "off"}>{account.status === "cancelled" ? "offline" : account.status}</Pill>}
    </div>
    {account.status === "cancelled" && <Notice><p>{user.isStaff
      ? "This customer is offline: guests see \"Menu not available\". Change the status in Settings to bring the menus back."
      : "Your menus are offline at the moment and guests can't see them. Please contact the GRWSURE team."}</p></Notice>}
    <AccountTabs accountId={account.id} tabs={tabs} />
  </>;
}
