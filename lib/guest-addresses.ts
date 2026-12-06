import { createClient } from "@supabase/supabase-js";

// Which guest addresses exist, for Proxy to answer unknown ones with a real 404 before the page
// starts streaming (with Cache Components a page's own notFound() comes after a 200 is sent).
// The list is kept in memory: refreshed every minute, and at once (at most once a second) when
// an address isn't in it, so a venue or menu published a moment ago is never refused.
// Any failure lets the request through: the page still shows its own "not found".

const FRESH_MS = 60_000;
const RETRY_MS = 1_000;

type Directory = { at: number; venues: Map<string, Set<string>> };
let directory: Directory | null = null;
let loading: Promise<Directory | null> | null = null;

async function load(): Promise<Directory | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("guest_addresses");
  if (error || !Array.isArray(data)) return null;
  const venues = new Map<string, Set<string>>();
  for (const row of data as { outlet: string; menu: string | null }[]) {
    const menus = venues.get(row.outlet) ?? new Set<string>();
    if (row.menu) menus.add(row.menu);
    venues.set(row.outlet, menus);
  }
  return { at: Date.now(), venues };
}

function refresh(): Promise<Directory | null> {
  loading ??= load().then(found => {
    if (found) directory = found;
    return found;
  }).catch(() => null).finally(() => { loading = null; });
  return loading;
}

const has = (d: Directory, venue: string, menu?: string) => {
  const menus = d.venues.get(venue);
  return menus !== undefined && (menu === undefined || menus.has(menu));
};

/** false only when the address is known not to exist; true when it exists or we can't tell. */
export async function guestAddressExists(venue: string, menu?: string): Promise<boolean> {
  let current = directory;
  if (!current || Date.now() - current.at > FRESH_MS) current = (await refresh()) ?? current;
  if (!current) return true;
  if (has(current, venue, menu)) return true;
  if (Date.now() - current.at > RETRY_MS) {
    const again = await refresh();
    if (!again) return true;
    return has(again, venue, menu);
  }
  return false;
}
