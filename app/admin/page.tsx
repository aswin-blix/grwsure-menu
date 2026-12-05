import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell, Notice, Pill } from "../../components/admin/shell";
import { requireUser } from "../../lib/admin/auth";

export const metadata: Metadata = { title: "Your restaurants" };

type Search = Promise<{ password?: string; deleted?: string }>;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const inDays = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
const longDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value));

export default function AdminHome({ searchParams }: { searchParams: Search }) {
  return <AdminShell><Dashboard searchParams={searchParams} /></AdminShell>;
}

async function Dashboard({ searchParams }: { searchParams: Search }) {
  const [{ db, user }, { password, deleted }] = await Promise.all([requireUser(), searchParams]);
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
    .select("id, name, kind, status, created_at, paid_until, plans(name), outlets(slug, deleted_at)")
    .is("deleted_at", null).order("name");
  if (error) throw new Error(`Could not load accounts: ${error.message}`);
  // Payments are tracked by hand: anyone online whose paid-until date has passed, or
  // passes within a week, is listed first so staff can follow up or take them offline.
  const now = today(), soon = inDays(7);
  const billable = data.filter(a => a.status === "active" || a.status === "trial");
  const overdue = billable.filter(a => a.paid_until && a.paid_until < now);
  const dueSoon = billable.filter(a => a.paid_until && a.paid_until >= now && a.paid_until <= soon);
  return <>
    {password === "saved" && <Notice><p>Your password is saved.</p></Notice>}
    {deleted && <Notice><p>The customer and all their data were deleted.</p></Notice>}
    <div className="admin-row" style={{ marginBottom: 16 }}>
      <div className="grow"><h1>Customers</h1><p className="admin-muted">{data.length} {data.length === 1 ? "account" : "accounts"}. You are signed in as GRWSURE staff.</p></div>
      <Link className="admin-button" href="/admin/accounts/new/">Add a customer</Link>
    </div>
    <p className="admin-actions"><Link className="admin-button secondary small" href="/admin/plans/">Plans and prices</Link></p>
    {(overdue.length > 0 || dueSoon.length > 0) && <section className="admin-card" aria-labelledby="payments-heading">
      <h2 id="payments-heading">Payments to follow up</h2>
      <ul className="admin-list">
        {[...overdue, ...dueSoon].map(a => <li key={a.id} className="admin-row">
          <Link className="grow" href={`/admin/${a.id}/settings/`}>{a.name}</Link>
          <span className={"admin-billing" + (a.paid_until! < now ? " overdue" : "")}>{a.paid_until! < now ? "Overdue since" : "Due"} {longDate(a.paid_until!)}</span>
        </li>)}
      </ul>
      <p className="admin-muted" style={{ marginBottom: 0 }}>Record a payment with "Paid until" in the customer's Settings. To take a customer offline, set the status to Cancelled.</p>
    </section>}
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
              {account.paid_until && <p className={"admin-billing" + (account.paid_until < now && account.status !== "cancelled" ? " overdue" : "")}>Paid until {longDate(account.paid_until)}</p>}
            </div>
            <Pill tone={account.status === "active" ? "live" : account.status === "trial" ? "warn" : "off"}>{account.status === "cancelled" ? "offline" : account.status}</Pill>
          </div>
        </li>;
      })}
    </ul>
  </>;
}
