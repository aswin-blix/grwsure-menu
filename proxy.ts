import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { guestAddressExists } from "./lib/guest-addresses";

// Two jobs. For /admin and /auth: keeps admin sessions fresh (below). For guest addresses
// (/<venue>/, /<venue>/<menu>/, /order/<link>/, /optout/<link>/): answers ones that don't exist
// with a real 404 before the page starts, from a list kept in memory (lib/guest-addresses.ts),
// so guest pages wait for no extra database call.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// The site's own top-level pages; venue addresses can't take these names.
const SITE = new Set(["", "demo", "menus", "q"]);

const NOT_FOUND = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#14213d;background:#f6f4ef;padding:24px;box-sizing:border-box}main{max-width:420px;text-align:center}h1{font-size:24px;margin:0 0 8px}p{margin:0 0 6px;color:#4b5563}</style></head>
<body><main><h1>This page could not be found</h1><p>Please check the address, or scan the QR code on your table again.</p></main></body></html>`;

function notFound() {
  return new NextResponse(NOT_FOUND, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function proxy(request: NextRequest) {
  const parts = request.nextUrl.pathname.split("/").filter(Boolean);
  const first = parts[0] ?? "";
  if (first !== "admin" && first !== "auth") return guestAddress(parts);
  return adminSession(request);
}

async function guestAddress(parts: string[]) {
  const [first = "", second, third] = parts;
  if (SITE.has(first)) return NextResponse.next();
  // Private links: a malformed one can't exist. (A well-formed unknown one gets the page's own
  // "not found", marked noindex; checking it here would cost every order page a database call.)
  if (first === "order" || first === "optout") return second && UUID.test(second) && !third ? NextResponse.next() : notFound();
  if (third !== undefined || !SLUG.test(first) || (second !== undefined && !SLUG.test(second))) return notFound();
  return (await guestAddressExists(first, second)) ? NextResponse.next() : notFound();
}

// Keeps admin sessions fresh.
// This is an early redirect for signed-out visitors, not the security check: every admin
// page and action verifies the user again (lib/admin/auth.ts), and the database applies
// row-level security as that user.
async function adminSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    },
  );

  // Nothing may run between creating the client and getClaims(); it refreshes the token.
  const { data } = await supabase.auth.getClaims();

  const path = request.nextUrl.pathname;
  const open = path.startsWith("/admin/login") || path.startsWith("/admin/forgot") || path.startsWith("/auth/");
  if (!data?.claims && !open) {
    // Keep the host the visitor used (their cookies live there); request.nextUrl can carry
    // the server's own hostname instead.
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
    const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
    const redirect = NextResponse.redirect(new URL("/admin/login/", `${proto}://${host}`));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("cache-control", "private, no-store");
    return redirect;
  }
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export const config = {
  // Everything but Next's own paths (starting with _) and files with an extension (icons,
  // fonts, images, the service worker); the site's own pages pass straight through.
  matcher: ["/((?!_|.*\\.[a-z0-9]+$).*)"],
};
