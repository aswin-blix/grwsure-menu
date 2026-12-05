import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventMenu from "../../../components/guest/event-menu";
import StandardMenu from "../../../components/guest/standard-menu";
import Unavailable from "../../../components/guest/unavailable";
import { getOutlet, loadGuestMenu } from "../../../lib/menu-data";
import "../../demo/menu.css";
import "../../menus/events.css";
import "../../../components/guest/guest.css";

type Params = Promise<{ outlet: string; menu: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { outlet, menu } = await params;
  const data = await loadGuestMenu(outlet, menu);
  if (!data) {
    const venue = await getOutlet(outlet);
    return { title: venue && !venue.features.online ? `${venue.name} | Menu not available` : "Menu not found", robots: { index: false, follow: false } };
  }
  const title = data.kind === "event" ? `${data.title} | ${data.outlet.name}` : `${data.outlet.name} | Menu`;
  return { title, description: data.intro || data.subtitle || undefined, robots: { index: false, follow: false } };
}

export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p className="guest-loading" role="status">Opening the menu…</p>}>
    <MenuContent params={params} />
  </Suspense>;
}

async function MenuContent({ params }: { params: Params }) {
  const { outlet, menu } = await params;
  const data = await loadGuestMenu(outlet, menu);
  if (!data) {
    const venue = await getOutlet(outlet);
    if (venue && !venue.features.online) return <Unavailable name={venue.name} />;
    notFound();
  }
  return data.kind === "event" ? <EventMenu menu={data} /> : <StandardMenu menu={data} />;
}
