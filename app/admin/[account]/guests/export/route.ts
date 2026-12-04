import { NextResponse } from "next/server";
import { toCsv } from "../../../../../lib/admin-fields.mjs";
import { isUuid } from "../../../../../lib/admin/auth";
import { sessionClient } from "../../../../../lib/supabase/session";

// The guest list as a spreadsheet. Row-level security returns rows only to the account's
// team (while the plan includes the list) and to staff.
export async function GET(_request: Request, { params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  const headers = { "cache-control": "private, no-store" };
  if (!isUuid(account)) return new NextResponse("Not found", { status: 404, headers });
  const db = await sessionClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) return new NextResponse("Please sign in again.", { status: 401, headers });
  const { data, error } = await db.from("guest_contacts")
    .select("name, phone, consented_at, unsubscribed_at, consent_text").eq("account_id", account).order("consented_at", { ascending: false });
  if (error) return new NextResponse("The guest list could not be loaded.", { status: 500, headers });
  const csv = toCsv([
    ["Name", "Phone", "May contact", "Agreed on", "Opted out on", "What they agreed to"],
    ...data.map(g => [g.name, g.phone, g.unsubscribed_at ? "No" : "Yes", g.consented_at.slice(0, 10), g.unsubscribed_at?.slice(0, 10) ?? "", g.consent_text]),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return new NextResponse("﻿" + csv, {
    headers: { ...headers, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="guest-list-${today}.csv"` },
  });
}
