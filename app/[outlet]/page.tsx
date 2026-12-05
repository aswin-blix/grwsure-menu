import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import Unavailable from "../../components/guest/unavailable";
import { photoUrl, withinHours } from "../../lib/guest-menu.mjs";
import { getMenuList, getOutlet } from "../../lib/menu-data";
import { photoBase } from "../../lib/supabase/server";
import "../../components/guest/guest.css";

type Params = Promise<{ outlet: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const outlet = await getOutlet((await params).outlet);
  const title = !outlet ? "Restaurant not found" : outlet.features.online ? `${outlet.name} | Menus` : `${outlet.name} | Menu not available`;
  return { title, robots: { index: false, follow: false } };
}

export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p className="guest-loading" role="status">Opening the menus…</p>}>
    <OutletMenus params={params} />
  </Suspense>;
}

/** Today's date ("2026-12-06") and time ("19:45") where the venue is. */
function localNow(timeZone: string): { date: string; time: string } {
  const read = (zone: string) => {
    const now = new Date();
    return {
      date: new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now),
      time: new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now),
    };
  };
  try { return read(timeZone); } catch { return read("Asia/Kolkata"); }
}

async function OutletMenus({ params }: { params: Params }) {
  const outlet = await getOutlet((await params).outlet);
  if (!outlet) notFound();
  if (!outlet.features.online) return <Unavailable name={outlet.name} />;
  await io(); // today's date and time must be read per request, not frozen into the page
  const { date, time } = localNow(outlet.timezone);
  // Menus appear only between their start and end dates and within their daily hours;
  // their own links keep working.
  const menus = (await getMenuList(outlet.slug, outlet.id))
    .filter(menu => (!menu.starts_on || menu.starts_on <= date) && (!menu.ends_on || menu.ends_on >= date))
    .filter(menu => withinHours(menu.shown_from, menu.shown_until, time));
  const logo = photoUrl(outlet.logo_path, photoBase());
  return <main className="outlet-menus">
    {outlet.is_demo && <p className="outlet-demo">Sample restaurant · menu demo</p>}
    {logo && <img className="outlet-logo" src={logo} alt={`${outlet.name} logo`} />}
    <p className="feedback-eyebrow">Welcome to</p>
    <h1>{outlet.name}</h1>
    {outlet.tagline && <p className="outlet-tagline">{outlet.tagline}</p>}
    {menus.length ? <ul>{menus.map(menu => <li key={menu.slug}>
      <a href={`/${outlet.slug}/${menu.slug}/`}><strong>{menu.title}</strong>{menu.subtitle && <span>{menu.subtitle}</span>}<span aria-hidden="true" className="outlet-arrow">→</span></a>
    </li>)}</ul> : <p>The menu will be available here soon.</p>}
    <footer>Powered by GRWSURE · No app needed</footer>
  </main>;
}
