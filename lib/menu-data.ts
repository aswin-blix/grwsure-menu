import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { snapshotToGuestMenu, type GuestMenu } from "./guest-menu.mjs";
import { photoBase, publicClient } from "./supabase/server";

/** Cache tags. The admin invalidates these when it changes the matching data. */
export const tags = {
  outlet: (outlet: string) => `outlet:${outlet}`,
  menu: (outlet: string, menu: string) => `menu:${outlet}:${menu}`,
  soldOut: (accountId: string) => `soldout:${accountId}`,
  ratings: (outlet: string) => `ratings:${outlet}`,
};

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const isSlug = (value: string) => value.length <= 60 && SLUG.test(value);

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not load ${what}: ${error.message}`);
}

export type Outlet = {
  id: string; account_id: string; slug: string; name: string; tagline: string; currency: string;
  timezone: string; is_demo: boolean; google_review_url: string | null;
  logo_path: string | null; price_note: string;
  /** online is false for a cancelled customer: guests see "menu not available". ordering: guests can order now.
   * ordering_paused: the venue would take orders but has paused them. */
  features: { feedback: boolean; guest_list: boolean; online: boolean; ordering: boolean; ordering_paused: boolean };
};

export async function getOutlet(slug: string): Promise<Outlet | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(tags.outlet(slug));
  if (!isSlug(slug)) return null;
  const db = publicClient();
  const { data, error } = await db.from("outlets")
    .select("id, account_id, slug, name, tagline, currency, timezone, is_demo, google_review_url, logo_path, price_note")
    .eq("slug", slug).is("deleted_at", null).maybeSingle();
  if (error) fail("restaurant", error);
  if (!data) return null;
  const features = await db.rpc("outlet_features", { p_slug: slug });
  if (features.error) fail("restaurant features", features.error);
  const found = features.data?.[0];
  return { ...data, features: found
    ? { ...found, ordering_paused: found.ordering_paused === true }
    : { feedback: false, guest_list: false, online: false, ordering: false, ordering_paused: false } };
}

export type MenuSummary = {
  slug: string; kind: string; theme: string; title: string; subtitle: string;
  starts_on: string | null; ends_on: string | null; shown_from: string | null; shown_until: string | null;
};

export async function getMenuList(outletSlug: string, outletId: string): Promise<MenuSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(tags.outlet(outletSlug));
  const { data, error } = await publicClient().from("menus")
    .select("slug, kind, theme, title, subtitle, starts_on, ends_on, shown_from, shown_until")
    .eq("outlet_id", outletId).is("deleted_at", null).not("published_version_id", "is", null)
    .order("kind", { ascending: false }).order("starts_on", { ascending: true, nullsFirst: true }).order("title");
  if (error) fail("menus", error);
  return data;
}

async function getPublishedMenu(outletSlug: string, outletId: string, menuSlug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(tags.menu(outletSlug, menuSlug), tags.outlet(outletSlug));
  if (!isSlug(menuSlug)) return null;
  const db = publicClient();
  const menu = await db.from("menus").select("id, published_version_id")
    .eq("outlet_id", outletId).eq("slug", menuSlug).is("deleted_at", null).maybeSingle();
  if (menu.error) fail("menu", menu.error);
  if (!menu.data?.published_version_id) return null;
  const version = await db.from("menu_versions").select("snapshot").eq("id", menu.data.published_version_id).maybeSingle();
  if (version.error) fail("menu version", version.error);
  return version.data ? { menuId: menu.data.id, snapshot: version.data.snapshot } : null;
}

async function getSoldOut(accountId: string): Promise<string[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(tags.soldOut(accountId));
  const { data, error } = await publicClient().from("sold_out").select("dish_id").eq("account_id", accountId);
  if (error) fail("sold-out dishes", error);
  return data.map(row => row.dish_id);
}

async function getRatings(outletSlug: string, menuId: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(tags.ratings(outletSlug));
  const { data, error } = await publicClient().rpc("menu_dish_ratings", { p_menu: menuId });
  if (error) fail("ratings", error);
  return data;
}

/** Everything a guest menu page needs, or null when the menu is not published. */
export async function loadGuestMenu(outletSlug: string, menuSlug: string): Promise<GuestMenu | null> {
  const outlet = await getOutlet(outletSlug);
  if (!outlet || !outlet.features.online) return null;
  const published = await getPublishedMenu(outlet.slug, outlet.id, menuSlug);
  if (!published) return null;
  const [soldOutIds, ratings] = await Promise.all([
    getSoldOut(outlet.account_id),
    outlet.features.feedback ? getRatings(outlet.slug, published.menuId) : Promise.resolve([]),
  ]);
  return snapshotToGuestMenu({ outlet, snapshot: published.snapshot, soldOutIds, ratings, features: outlet.features, photoBase: photoBase() });
}
