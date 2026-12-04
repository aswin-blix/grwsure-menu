// Gives a person GRWSURE staff access to the admin (every customer account).
// Staff are added here, never from the website, so no admin login can create another.
//
//   node scripts/create-staff.mjs --email you@example.com --invite
//       Sends an invitation email (production; needs the email provider set up).
//   node scripts/create-staff.mjs --email you@example.com --password 'long-password-1'
//       Creates the login with that password straight away (local development).
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment or .env.local.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { values } = parseArgs({ options: { email: { type: "string" }, password: { type: "string" }, invite: { type: "boolean" } } });
const email = values.email?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (!values.password && !values.invite)) {
  console.error("Usage: node scripts/create-staff.mjs --email <address> (--invite | --password <password>)");
  process.exit(1);
}
if (values.password && (values.password.length < 10 || !/[a-z]/i.test(values.password) || !/\d/.test(values.password))) {
  console.error("The password needs at least 10 characters, with letters and at least one number.");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let { data: userId, error } = await db.rpc("user_id_by_email", { p_email: email });
if (error) throw error;
if (!userId) {
  const result = values.invite
    ? await db.auth.admin.inviteUserByEmail(email)
    : await db.auth.admin.createUser({ email, password: values.password, email_confirm: true });
  if (result.error) throw result.error;
  userId = result.data.user.id;
  console.log(values.invite ? `Invitation sent to ${email}.` : `Created the login for ${email}.`);
} else {
  console.log(`${email} already has a login.`);
}
const staff = await db.from("staff").upsert({ user_id: userId }, { onConflict: "user_id" });
if (staff.error) throw staff.error;
console.log(`${email} is now GRWSURE staff and can open /admin/.`);
