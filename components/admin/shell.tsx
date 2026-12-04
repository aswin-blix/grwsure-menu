import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { signOut } from "../../lib/admin/session-actions";

/** The top bar and page frame for signed-in admin pages. Session reads go inside `children`. */
export function AdminShell({ children }: { children: ReactNode }) {
  return <>
    <header className="admin-bar">
      <div className="admin-bar-inner">
        <Link className="admin-brand" href="/admin/">GRWSURE<span>Admin</span></Link>
        <form action={signOut}><button className="admin-link-button" type="submit">Sign out</button></form>
      </div>
    </header>
    <main className="admin-main" id="main">
      <Suspense fallback={<p className="admin-loading" role="status">Loading…</p>}>{children}</Suspense>
    </main>
  </>;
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
