import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Guest access: the publishable key, limited by row-level security to public data. */
export function publicClient() {
  return createClient<Database>(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), options);
}

/** Public address of the dish-photos bucket; guest pages join stored photo paths to it. */
export function photoBase() {
  return `${env("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "")}/storage/v1/object/public/dish-photos`;
}

/** Server-only full access. Use only for actions the database grants to service_role. */
export function serviceClient() {
  return createClient<Database>(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), options);
}
