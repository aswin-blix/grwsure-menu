import { NextResponse } from "next/server";
import { GUEST_SEGMENTS, inSegment, segmentFrom, toCsv } from "../../../../../lib/admin-fields.mjs";
import { loadGuests } from "../../../../../lib/admin/guests";
import { isUuid } from "../../../../../lib/admin/auth";
import { sessionClient } from "../../../../../lib/supabase/session";

// The guest list (or one group of it: ?show=regulars, lapsed, new) as a spreadsheet, with each
// guest's orders for planning offers. Row-level security returns rows only to the account's
// team (while the plan includes the list) and to staff.
export async function GET(request: Request, { params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  const headers = { "cache-control": "private, no-store" };
  if (!isUuid(account)) return new NextResponse("Not found", { status: 404, headers });
  const db = await sessionClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) return new NextResponse("Please sign in again.", { status: 401, headers });
  const segment = segmentFrom(new URL(request.url).searchParams.get("show"));
  const { guests, error } = await loadGuests(db, account);
  if (error) return new NextResponse("The guest list could not be loaded.", { status: 500, headers });
  const now = Date.now();
  const csv = toCsv([
    ["Name", "Phone", "May contact", "Orders", "Spent", "Last order", "Favourite dish", "Joined from", "Agreed on", "Opted out on", "What they agreed to"],
    ...guests.filter(g => inSegment(g, segment, now)).map(g => [g.name, g.phone, g.unsubscribed_at ? "No" : "Yes",
      String(g.orders), g.spent.toFixed(2), g.last_order_at?.slice(0, 10) ?? "", g.favourite ?? "", g.source === "order" ? "Order" : "Feedback",
      g.consented_at.slice(0, 10), g.unsubscribed_at?.slice(0, 10) ?? "", g.consent_text]),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const name = segment === "all" ? "guest-list" : `guests-${GUEST_SEGMENTS[segment].label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return new NextResponse("﻿" + csv, {
    headers: { ...headers, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-${today}.csv"` },
  });
}
