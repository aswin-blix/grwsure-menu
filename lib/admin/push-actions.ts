"use server";
import { cookies, headers } from "next/headers";
import { cleanSubscription, deviceName } from "../push-message.mjs";
import { PUSH_COOKIE, sendToSubscriptions } from "../push";
import { serviceClient } from "../supabase/server";
import { authoriseUser } from "./auth";

// Turning new-order notifications on and off for one browser. The row belongs to whoever is
// signed in; which orders reach it is decided when an order arrives (lib/push.ts): their own
// restaurants' orders, or every order for GRWSURE staff.

export type PushResult = { ok: true } | { ok: false; error: string };

export async function savePushSubscription(subscription: unknown): Promise<PushResult> {
  const { user } = await authoriseUser();
  const clean = cleanSubscription(subscription);
  if (!clean) return { ok: false, error: "This browser's notification details weren't accepted." };
  const device = deviceName((await headers()).get("user-agent"));
  // One browser, one person: signing in as someone else on it moves the row to them.
  const { error } = await serviceClient().from("push_subscriptions")
    .upsert({ ...clean, user_id: user.id, device, last_seen_at: new Date().toISOString() }, { onConflict: "endpoint" });
  if (error) return { ok: false, error: "Notifications couldn't be turned on. Please try again." };
  (await cookies()).set(PUSH_COOKIE, clean.endpoint, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 400 * 86_400 });
  return { ok: true };
}

export async function removePushSubscription(endpoint: unknown): Promise<PushResult> {
  const { user } = await authoriseUser();
  if (typeof endpoint !== "string") return { ok: false, error: "Nothing to turn off." };
  const { error } = await serviceClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user.id);
  if (error) return { ok: false, error: "Notifications couldn't be turned off. Please try again." };
  (await cookies()).delete(PUSH_COOKIE);
  return { ok: true };
}

/** A test notification to this browser, so people can check it works before service. */
export async function sendTestPush(endpoint: unknown): Promise<PushResult> {
  const { user } = await authoriseUser();
  if (typeof endpoint !== "string") return { ok: false, error: "Turn notifications on first." };
  const { data } = await serviceClient().from("push_subscriptions").select("endpoint, p256dh, auth")
    .eq("endpoint", endpoint).eq("user_id", user.id).maybeSingle();
  if (!data) return { ok: false, error: "Turn notifications on first." };
  const [status] = await sendToSubscriptions([data], {
    title: "Notifications are on", body: "New orders will appear here, even when the admin is closed.", url: "/admin/", tag: "grwsure-test",
  });
  return status >= 200 && status < 300 ? { ok: true } : { ok: false, error: "The test couldn't be delivered. Turn notifications off and on again." };
}
