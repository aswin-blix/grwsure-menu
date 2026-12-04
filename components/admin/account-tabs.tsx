"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function AccountTabs({ accountId, tabs }: { accountId: string; tabs: { path: string; label: string }[] }) {
  const pathname = usePathname();
  const base = `/admin/${accountId}/`;
  return <nav className="admin-tabs" aria-label="Account sections">
    {tabs.map(tab => {
      const href = base + tab.path;
      const current = tab.path === "" ? pathname === base || pathname.startsWith(base + "menus/") : pathname.startsWith(href);
      return <Link key={tab.path} href={href} aria-current={current ? "page" : undefined}>{tab.label}</Link>;
    })}
  </nav>;
}
