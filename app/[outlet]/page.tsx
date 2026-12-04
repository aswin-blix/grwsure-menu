import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { Suspense } from "react";
import { getMenuList, getOutlet } from "../../lib/menu-data";
import "../../components/guest/guest.css";

type Params = Promise<{ outlet: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const outlet = await getOutlet((await params).outlet);
  return { title: outlet ? `${outlet.name} | Menus` : "Restaurant not found", robots: { index: false, follow: false } };
}

export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p className="guest-loading" role="status">Opening the menus…</p>}>
    <OutletMenus params={params} />
  </Suspense>;
}

function today(timeZone: string): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()); }
  catch { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()); }
}

async function OutletMenus({ params }: { params: Params }) {
  const outlet = await getOutlet((await params).outlet);
  if (!outlet) notFound();
  await io(); // today's date must be read per request, not frozen into the page
  const date = today(outlet.timezone);
  // Event menus appear only between their start and end dates; their own links keep working.
  const menus = (await getMenuList(outlet.slug, outlet.id))
    .filter(menu => (!menu.starts_on || menu.starts_on <= date) && (!menu.ends_on || menu.ends_on >= date));
  return <main className="outlet-menus">
    {outlet.is_demo && <p className="outlet-demo">Sample restaurant · menu demo</p>}
    <p className="feedback-eyebrow">Welcome to</p>
    <h1>{outlet.name}</h1>
    {outlet.tagline && <p className="outlet-tagline">{outlet.tagline}</p>}
    {menus.length ? <ul>{menus.map(menu => <li key={menu.slug}>
      <a href={`/${outlet.slug}/${menu.slug}/`}><strong>{menu.title}</strong>{menu.subtitle && <span>{menu.subtitle}</span>}<span aria-hidden="true" className="outlet-arrow">→</span></a>
    </li>)}</ul> : <p>The menu will be available here soon.</p>}
    <footer>Powered by GRWSURE · No app needed</footer>
  </main>;
}
