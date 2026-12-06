import { NextResponse } from "next/server";
import { itemsSummary } from "../../../lib/push-message.mjs";
import { sessionClient } from "../../../lib/supabase/session";

type Row = {
  id: string; account_id: string; number: number; table_label: string; created_at: string; guest_changed_at: string | null;
  order_items: { position: number; name: string; option_label: string; quantity: number }[];
};

// Orders still waiting to be accepted (last 18 hours, with when the guest last changed each) in every restaurant the signed-in user
// manages, for the new-order alerts on every admin page. Row-level security returns rows only
// to each account's team and to staff.
export async function GET() {
  const headers = { "cache-control": "private, no-store" };
  const db = await sessionClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers });
  const since = new Date(Date.now() - 18 * 3600_000).toISOString();
  const { data, error } = await db.from("orders").select("id, account_id, number, table_label, created_at, guest_changed_at, order_items(position, name, option_label, quantity)")
    .eq("status", "new").gte("created_at", since).order("created_at", { ascending: true }).limit(200);
  if (error) return NextResponse.json({ error: "Orders could not be loaded." }, { status: 500, headers });
  const rows = data as Row[];
  const ids = [...new Set(rows.map(o => o.account_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const accounts = await db.from("accounts").select("id, name").in("id", ids);
    if (accounts.error) return NextResponse.json({ error: "Orders could not be loaded." }, { status: 500, headers });
    for (const a of accounts.data) names.set(a.id, a.name);
  }
  const orders = rows.map(o => ({
    id: o.id, account: o.account_id, restaurant: names.get(o.account_id) ?? "", number: o.number, table: o.table_label, at: o.created_at, changed: o.guest_changed_at,
    items: itemsSummary(o.order_items),
  }));
  return NextResponse.json({ orders }, { headers });
}
