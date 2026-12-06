"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useLiveOrders } from "./order-alerts";

export type Tab = { path: string; label: string; icon: keyof typeof ICONS; count?: number };

// Line icons drawn for these sections; one stroke style, 24px grid.
const ICONS = {
  menus: <path d="M5 6h14M5 12h14M5 18h9" />,
  orders: <path d="M4 17h16M6 17a6 6 0 0 1 12 0M12 8V6M10 6h4" />,
  qr: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></>,
  feedback: <path d="M5 5h14v10H10l-5 4z" />,
  tables: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  offers: <><path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z" /><circle cx="8.5" cy="8.5" r="1.4" /></>,
  guests: <><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6.5a3 3 0 0 1 0 5.5M17.5 19a5 5 0 0 0-2-4" /></>,
  report: <path d="M5 19V11M12 19V5M19 19v-6" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  team: <><circle cx="12" cy="8" r="3.2" /><path d="M5.5 19a6.5 6.5 0 0 1 13 0" /></>,
  more: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3.2" />,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>;
}

/**
 * The sections of one restaurant: a side bar from 1024px, and on smaller screens a bar at
 * the bottom with the first three sections and More for the rest. CSS shows one or the
 * other, so each link is visible (and announced) once.
 */
export function AccountTabs({ accountId, accountName, detail, tabs, signOut }: {
  accountId: string; accountName: string; detail: string; tabs: Tab[]; signOut: ReactNode;
}) {
  const pathname = usePathname();
  const live = useLiveOrders();
  const more = useRef<HTMLDetailsElement>(null);
  const base = `/admin/${accountId}/`;
  const current = (tab: Tab) => tab.path === "" ? pathname === base || pathname.startsWith(base + "menus/") : pathname.startsWith(base + tab.path);
  // The layout stays mounted between sections, so close More after moving to one.
  useEffect(() => { if (more.current) more.current.open = false; }, [pathname]);
  // A tap anywhere outside More closes it, as people expect of a menu.
  useEffect(() => {
    const close = (event: PointerEvent) => { if (more.current?.open && !more.current.contains(event.target as Node)) more.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  const count = (tab: Tab) => tab.icon === "orders" && live ? live.count : tab.count;
  const link = (tab: Tab) => <Link key={tab.path} href={base + tab.path} aria-current={current(tab) ? "page" : undefined}>
    <Icon name={tab.icon} /><span>{tab.label}</span>
    {count(tab) ? <em>{count(tab)}<span className="admin-sr"> new</span></em> : null}
  </Link>;
  const first = tabs.slice(0, 3), rest = tabs.slice(3);
  const inRest = rest.some(current);

  return <>
    <aside className="admin-side">
      <span className="admin-side-brand">GRWSURE<span>Admin</span></span>
      <div className="admin-venue"><strong>{accountName}</strong>{detail}</div>
      <nav className="admin-tabs" aria-label="Account sections">{tabs.map(link)}</nav>
      <div className="admin-side-foot">{signOut}</div>
    </aside>
    <nav className="admin-tabbar" aria-label="Account sections">
      {first.map(link)}
      {rest.length > 0 && <details ref={more} className="admin-more">
        <summary aria-current={inRest ? "page" : undefined}><Icon name="more" /><span>More</span></summary>
        <div className="admin-more-panel">{rest.map(link)}</div>
      </details>}
    </nav>
  </>;
}
