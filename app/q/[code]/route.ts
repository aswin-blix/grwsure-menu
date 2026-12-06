import { NextResponse } from "next/server";
import { publicClient } from "../../../lib/supabase/server";

// Every printed QR code points here. The code is counted, then the guest is sent to
// its current menu, so a restaurant can change where a code leads without reprinting.
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const noStore = { "Cache-Control": "no-store" };
  if (!/^[a-z0-9]{4,16}$/.test(code)) return new NextResponse("This QR code is not valid.", { status: 404, headers: noStore });
  const { data, error } = await publicClient().rpc("record_scan", { p_code: code });
  if (error) return new NextResponse("The menu is briefly unavailable. Please try again in a moment.", { status: 503, headers: noStore });
  const target = data?.[0];
  if (!target) return new NextResponse("This QR code is no longer active. Please ask the staff for the menu.", { status: 404, headers: noStore });
  const path = target.menu_slug ? `/${target.outlet_slug}/${target.menu_slug}/` : `/${target.outlet_slug}/`;
  // A relative Location keeps the domain the guest actually used; request.url can be
  // the server's internal address when the app runs behind a proxy.
  // An invite from a guest's order page adds their bill, so a friend's orders go on it.
  const party = new URL(request.url).searchParams.get("party") ?? "";
  const invite = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(party) ? `&party=${party}` : "";
  return new NextResponse(null, { status: 302, headers: { ...noStore, Location: `${path}?t=${code}${invite}` } });
}
