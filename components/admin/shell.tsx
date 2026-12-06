import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { signOut } from "../../lib/admin/session-actions";
import { pushPublicKey } from "../../lib/push";
import { OrderAlerts, OrderAlertsPrompt } from "./order-alerts";

export function Brand() {
  return <Link className="admin-brand" href="/admin/">GRWSURE<span>Admin</span></Link>;
}

export function SignOut({ className = "admin-link-button" }: { className?: string }) {
  return <form action={signOut}><button className={className} type="submit">Sign out</button></form>;
}

/** The page frame. Session reads go inside `children`, which wait behind one loading line. */
export function AdminFrame({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="admin-loading" role="status">Loading…</p>}>{children}</Suspense>;
}

/**
 * Signed-in pages outside one restaurant (staff customer list, plans): a top bar and one
 * column, with alerts for new orders in any restaurant the user manages.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return <OrderAlerts pushKey={pushPublicKey()}>
    <header className="admin-bar">
      <div className="admin-bar-inner"><Brand /><SignOut /></div>
    </header>
    <main className="admin-main admin-narrow" id="main"><OrderAlertsPrompt /><AdminFrame>{children}</AdminFrame></main>
  </OrderAlerts>;
}

export function Pill({ tone, children }: { tone?: "live" | "warn" | "off"; children: ReactNode }) {
  return <span className={"admin-pill" + (tone ? " " + tone : "")}>{children}</span>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className="admin-notice">{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="admin-field">{label}{hint && <small>{hint}</small>}{children}</label>;
}
