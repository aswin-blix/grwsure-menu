import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "./database.types";

/**
 * The signed-in admin user's client: the publishable key plus the session cookie, so
 * row-level security applies as that user. Create one per request; never cache it.
 */
export async function sessionClient() {
  const cookieStore = await cookies();
  // The client starts reading the session (and the clock, for token expiry) as soon as it
  // is created, so it must only ever exist at request time.
  await io();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
          } catch {
            // Server Components cannot set cookies. proxy.ts refreshes the session instead.
          }
        },
      },
    },
  );
}
