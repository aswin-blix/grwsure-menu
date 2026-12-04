import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Keeps admin sessions fresh. Runs only for /admin and /auth: guest menus never touch it.
// This is an early redirect for signed-out visitors, not the security check: every admin
// page and action verifies the user again (lib/admin/auth.ts), and the database applies
// row-level security as that user.
export async function proxy(request: NextRequest) {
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
  matcher: ["/admin/:path*", "/auth/:path*"],
};
