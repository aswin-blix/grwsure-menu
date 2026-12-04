import { NextResponse } from "next/server";
import { isUuid } from "../../../../../../lib/admin/auth";
import { qrPng, qrSvg, qrUrl, siteUrl } from "../../../../../../lib/admin/qr";
import { sessionClient } from "../../../../../../lib/supabase/session";

type Params = Promise<{ account: string; qr: string; file: string }>;

// Print-ready QR files. The signed-in user's own database access decides whether the
// code exists for them, so another account's codes return "not found".
export async function GET(_request: Request, { params }: { params: Params }) {
  const { account, qr, file } = await params;
  const headers = { "cache-control": "private, no-store" };
  if (!isUuid(account) || !isUuid(qr) || (file !== "png" && file !== "svg")) return new NextResponse("Not found", { status: 404, headers });
  const db = await sessionClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) return new NextResponse("Please sign in again.", { status: 401, headers });
  // Both reads are limited by row-level security to the account's team and staff.
  const [{ data: member }, { data }] = await Promise.all([
    db.from("accounts").select("id").eq("id", account).maybeSingle(),
    db.from("qr_links").select("code").eq("id", qr).eq("account_id", account).maybeSingle(),
  ]);
  if (!member) return new NextResponse("Not found", { status: 404, headers });
  if (!data) return new NextResponse("Not found", { status: 404, headers });
  const url = qrUrl(await siteUrl(), data.code);
  const name = `qr-${data.code}.${file}`;
  const disposition = `attachment; filename="${name}"`;
  if (file === "svg") {
    return new NextResponse(await qrSvg(url), { headers: { ...headers, "content-type": "image/svg+xml", "content-disposition": disposition } });
  }
  return new NextResponse(new Uint8Array(await qrPng(url)), { headers: { ...headers, "content-type": "image/png", "content-disposition": disposition } });
}
