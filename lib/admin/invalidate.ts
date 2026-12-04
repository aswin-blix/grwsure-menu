import "server-only";
import { updateTag } from "next/cache";
import { tags } from "../menu-data";
import type { sessionClient } from "../supabase/session";

type Db = Awaited<ReturnType<typeof sessionClient>>;

// Guest pages are cached by tag (lib/menu-data.ts). Admin actions expire the tags their
// change affects with updateTag, so guests see the change on their next visit.

/** A menu's page and its venue's menu list. */
export async function invalidateMenu(db: Db, menuId: string) {
  const { data } = await db.from("menus").select("slug, outlets!inner(slug)").eq("id", menuId).maybeSingle();
  if (!data) return;
  updateTag(tags.menu(data.outlets.slug, data.slug));
  updateTag(tags.outlet(data.outlets.slug));
}

/** Everything cached for these venues: details, menu lists, menus (via the outlet tag), ratings. */
export function invalidateOutlets(slugs: string[]) {
  for (const slug of slugs) {
    updateTag(tags.outlet(slug));
    updateTag(tags.ratings(slug));
  }
}

export function invalidateSoldOut(accountId: string) {
  updateTag(tags.soldOut(accountId));
}

export function invalidateRatings(outletSlug: string) {
  updateTag(tags.ratings(outletSlug));
}
