import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventMenu from "../../../../components/guest/event-menu";
import StandardMenu from "../../../../components/guest/standard-menu";
import { OrderAlerts } from "../../../../components/admin/order-alerts";
import { isUuid, requireAccount, requireUser } from "../../../../lib/admin/auth";
import { snapshotToGuestMenu } from "../../../../lib/guest-menu.mjs";
import { photoBase } from "../../../../lib/supabase/server";
import { pushPublicKey } from "../../../../lib/push";
import "../../../../components/guest/guest.css";

export const metadata: Metadata = { title: "Preview" };

type Params = Promise<{ menu: string }>;

export default function PreviewPage({ params }: { params: Params }) {
  return <Suspense fallback={<p className="admin-loading" role="status">Building the preview…</p>}><Preview params={params} /></Suspense>;
}

/** The draft as guests will see it after publishing, built the same way as a published snapshot. */
async function Preview({ params }: { params: Params }) {
  const { menu: menuId } = await params;
  if (!isUuid(menuId)) notFound();
  const { db } = await requireUser();
  // Row-level security returns drafts only to the menu's own team and to staff.
  const { data: menu, error } = await db.from("menus")
    .select("id, account_id, slug, kind, theme, title, subtitle, intro, settings, starts_on, ends_on, translations, outlets!inner(slug, name, tagline, currency, is_demo, google_review_url, logo_path, price_note)")
    .eq("id", menuId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`Could not load the menu: ${error.message}`);
  if (!menu) notFound();
  // Published menus are public rows, so also confirm this person manages the account.
  await requireAccount(menu.account_id);
  const [categories, dishes, soldOut] = await Promise.all([
    db.from("categories").select("id, name, translations").eq("menu_id", menu.id).is("deleted_at", null).order("sort_order").order("name"),
    db.from("dishes").select("id, category_id, name, detail, price, veg, image_path, image_alt, is_special, options, tags, translations, categories!inner(menu_id)")
      .eq("categories.menu_id", menu.id).is("deleted_at", null).order("sort_order").order("name"),
    db.from("sold_out").select("dish_id").eq("account_id", menu.account_id),
  ]);
  for (const r of [categories, dishes, soldOut]) if (r.error) throw new Error(`Could not load the menu: ${r.error.message}`);
  const snapshot = {
    menu: { slug: menu.slug, kind: menu.kind, theme: menu.theme, title: menu.title, subtitle: menu.subtitle, intro: menu.intro, settings: menu.settings, starts_on: menu.starts_on, ends_on: menu.ends_on, translations: menu.translations },
    categories: categories.data!.map(c => ({ id: c.id, name: c.name, translations: c.translations, dishes: dishes.data!.filter(d => d.category_id === c.id) })),
  };
  const guestMenu = snapshotToGuestMenu({
    outlet: menu.outlets, snapshot, soldOutIds: soldOut.data!.map(r => r.dish_id),
    features: { feedback: false, guest_list: false }, photoBase: photoBase(),
  });
  // Links on a preview would lead to the live pages; keep the visitor in the preview.
  guestMenu.links = { home: null, menus: null, presentation: null };
  // New-order alerts reach this page too.
  return <OrderAlerts pushKey={pushPublicKey()}>
    <div className="admin-preview-bar" role="note">
      <span><strong>Preview.</strong> Guests see this after you publish. Feedback is switched off here.</span>
      <Link href={`/admin/${menu.account_id}/menus/${menu.id}/`}>Back to editing</Link>
    </div>
    {guestMenu.kind === "event" ? <EventMenu menu={guestMenu} /> : <StandardMenu menu={guestMenu} />}
  </OrderAlerts>;
}
