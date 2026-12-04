import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

// Invitation and password-reset emails link here (supabase/templates).
// Opening the link (GET) only shows a "Continue" button; pressing it (POST) uses the
// one-time token. Email link scanners therefore cannot use up the token, and nobody can
// be signed into someone else's account just by being sent a link.
const TYPES: EmailOtpType[] = ["invite", "recovery", "email", "email_change"];

const noStore = { "cache-control": "private, no-store" };
const safeNext = (next: string | null) => next && /^\/admin\/[a-z0-9/_-]*$/i.test(next) ? next : "/admin/";
const escape = (value: string) => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Relative locations keep the host the person actually used (see app/q/[code]/route.ts).
const redirect = (location: string) => new NextResponse(null, { status: 303, headers: { location, ...noStore } });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash") ?? "";
  const type = params.get("type") ?? "";
  if (!tokenHash || !TYPES.includes(type as EmailOtpType)) return redirect("/admin/login/?error=link");
  const heading = type === "invite" ? "Welcome to GRWSURE" : "Reset your password";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${heading}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f7f4ec;color:#112e53;margin:0;padding:40px 20px}main{max-width:420px;margin:auto}button{font:inherit;font-weight:600;min-height:48px;padding:10px 24px;border:0;border-radius:24px;background:#204f3e;color:#fff;cursor:pointer}</style></head>
<body><main><h1>${heading}</h1><p>Continue to choose your password for the GRWSURE menu admin.</p>
<form method="post"><input type="hidden" name="token_hash" value="${escape(tokenHash)}"><input type="hidden" name="type" value="${escape(type)}"><input type="hidden" name="next" value="${escape(safeNext(params.get("next")))}"><button type="submit">Continue</button></form></main></body></html>`;
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "same-origin", ...noStore } });
}

export async function POST(request: NextRequest) {
  // Only our own "Continue" page may submit, not a form on another website.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let sameSite = false;
  try { sameSite = Boolean(origin && host && new URL(origin).host === host); } catch {}
  if (!sameSite) return redirect("/admin/login/?error=link");
  const form = await request.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "") as EmailOtpType;
  const response = redirect(safeNext(String(form.get("next") ?? "")));
  if (tokenHash && TYPES.includes(type)) {
    // The session cookie must be written onto this redirect, or the browser never gets it.
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    });
    const { error } = await db.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return response;
  }
  return redirect("/admin/login/?error=link");
}
