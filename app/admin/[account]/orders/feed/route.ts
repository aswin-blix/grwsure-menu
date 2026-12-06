import { NextResponse } from "next/server";
import { isUuid } from "../../../../../lib/admin/auth";
import { sessionClient } from "../../../../../lib/supabase/session";

type Row = { id: string; number: number; table_label: string; created_at: string; order_items: { position: number; name: string; option_label: string; quantity: number }[] };

// The orders still waiting to be accepted (last 18 hours), for the new-order alerts on every
// admin page. Row-level security returns rows only to the account's team and to staff.
export async function GET(_request: Request, { params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  const headers = { "cache-control": "private, no-store" };
  if (!isUuid(account)) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
  const db = await sessionClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers });
  const since = new Date(Date.now() - 18 * 3600_000).toISOString();
  const { data, error } = await db.from("orders").select("id, number, table_label, created_at, order_items(position, name, option_label, quantity)")
    .eq("account_id", account).eq("status", "new").gte("created_at", since).order("created_at", { ascending: true }).limit(100);
  if (error) return NextResponse.json({ error: "Orders could not be loaded." }, { status: 500, headers });
  const orders = (data as Row[]).map(o => ({
    id: o.id, number: o.number, table: o.table_label, at: o.created_at,
    items: [...o.order_items].sort((a, b) => a.position - b.position)
      .map(i => `${i.quantity}× ${i.name}${i.option_label ? ` (${i.option_label})` : ""}`).join(", "),
  }));
  return NextResponse.json({ orders }, { headers });
}
