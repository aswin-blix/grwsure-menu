import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell, Notice, Pill } from "../../components/admin/shell";
import { requireUser } from "../../lib/admin/auth";

export const metadata: Metadata = { title: "Your restaurants" };

type Search = Promise<{ password?: string }>;

export default function AdminHome({ searchParams }: { searchParams: Search }) {
  return <AdminShell><Dashboard searchParams={searchParams} /></AdminShell>;
}

async function Dashboard({ searchParams }: { searchParams: Search }) {
  const [{ db, user }, { password }] = await Promise.all([requireUser(), searchParams]);
  if (!user.isStaff) {
    // Most owners have one restaurant: take them straight to it.
    if (user.accounts.length === 1 && password !== "saved") redirect(`/admin/${user.accounts[0].id}/`);
    return <>
      {password === "saved" && <Notice><p>Your password is saved.</p></Notice>}
      <h1>Your restaurants</h1>
      {user.accounts.length === 0
        ? <p className="admin-empty">Your login isn't linked to a restaurant yet. Please contact the GRWSURE team.</p>
        : <ul className="admin-list">{user.accounts.map(a => <li key={a.id} className="admin-card">
            <Link href={`/admin/${a.id}/`}><h2>{a.name}</h2></Link>
          </li>)}</ul>}
    </>;
  }

  const { data, error } = await db.from("accounts")
    .select("id, name, kind, status, created_at, plans(name), outlets(slug, deleted_at)")
    .is("deleted_at", null).order("name");
  if (error) throw new Error(`Could not load accounts: ${error.message}`);
  return <>
    {password === "saved" && <Notice><p>Your password is saved.</p></Notice>}
    <div className="admin-row" style={{ marginBottom: 16 }}>
      <div className="grow"><h1>Customers</h1><p className="admin-muted">{data.length} {data.length === 1 ? "account" : "accounts"}. You are signed in as GRWSURE staff.</p></div>
      <Link className="admin-button" href="/admin/accounts/new/">Add a customer</Link>
    </div>
    <p className="admin-actions"><Link className="admin-button secondary small" href="/admin/plans/">Plans and prices</Link></p>
    <ul className="admin-list">
      {data.map(account => {
        const outlets = account.outlets.filter(o => !o.deleted_at);
        return <li key={account.id} className="admin-card">
          <div className="admin-row">
            <div className="grow">
              <Link href={`/admin/${account.id}/`}><h2 style={{ marginBottom: 4 }}>{account.name}</h2></Link>
              <p className="admin-muted" style={{ margin: 0 }}>
                {account.kind === "hotel" ? "Hotel" : "Restaurant"} · {account.plans?.name ?? "No plan"} · {outlets.map(o => `/${o.slug}/`).join(", ") || "no venue"}
              </p>
            </div>
            <Pill tone={account.status === "active" ? "live" : account.status === "suspended" ? "off" : "warn"}>{account.status}</Pill>
          </div>
        </li>;
      })}
    </ul>
  </>;
}
