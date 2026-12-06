import "server-only";
import { cookies } from "next/headers";
import { generateRequestDetails } from "web-push";
import { orderPushMessage, subscriptionGone, type OrderEvent } from "./push-message.mjs";
import { serviceClient } from "./supabase/server";

// Web Push for new orders. Each browser that turned notifications on is a row in
// push_subscriptions; a push reaches it through the browser's own push service even when
// the admin is closed or the phone is locked. Keys: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY
// (one pair per site, from `npx web-push generate-vapid-keys`); without them nothing is sent.

export type PushMessage = { title: string; body: string; url: string; tag: string };
type Subscription = { endpoint: string; p256dh: string; auth: string };

/** The public key browsers subscribe with, or null when push isn't set up. */
export function pushPublicKey() {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
}

/** Sends one message to one subscription; returns the push service's status (0 on failure). */
export async function sendPush(subscription: Subscription, message: PushMessage): Promise<number> {
  const publicKey = pushPublicKey();
  if (!publicKey) return 0;
  const details = generateRequestDetails(
    { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
    JSON.stringify(message),
    {
      vapidDetails: { subject: process.env.VAPID_SUBJECT || "https://grwsure-menu.vercel.app", publicKey, privateKey: process.env.VAPID_PRIVATE_KEY! },
      // An order not seen within half an hour is no longer news; high urgency wakes phones.
      TTL: 1800, urgency: "high",
    },
  );
  const headers = Object.fromEntries(Object.entries(details.headers).filter(([name]) => name.toLowerCase() !== "content-length").map(([k, v]) => [k, String(v)]));
  try {
    const response = await fetch(details.endpoint, {
      method: details.method, headers, body: details.body ? new Uint8Array(details.body as Buffer) : undefined, signal: AbortSignal.timeout(10_000),
    });
    return response.status;
  } catch {
    return 0;
  }
}

/** Sends to several subscriptions at once and forgets the ones the push service says have ended. */
export async function sendToSubscriptions(subscriptions: Subscription[], message: PushMessage) {
  const statuses = await Promise.all(subscriptions.map(s => sendPush(s, message)));
  const gone = subscriptions.filter((_, i) => subscriptionGone(statuses[i])).map(s => s.endpoint);
  if (gone.length) await serviceClient().from("push_subscriptions").delete().in("endpoint", gone);
  return statuses;
}

/**
 * Tells the restaurant's team (its owners and managers) and GRWSURE staff about an order (new,
 * or changed or cancelled by the guest) on every device where they turned notifications on. A
 * manager of another restaurant never receives it. Errors are swallowed: the order is already
 * saved and the admin shows it.
 */
export async function notifyOrder(orderId: string, event: OrderEvent = "new") {
  if (!pushPublicKey()) return;
  try {
    const db = serviceClient();
    const { data: order } = await db.from("orders")
      .select("id, account_id, outlet_id, number, table_label, reference, order_items(position, name, option_label, quantity)")
      .eq("id", orderId).maybeSingle();
    if (!order) return;
    const [account, members, staff, outlets] = await Promise.all([
      db.from("accounts").select("name").eq("id", order.account_id).maybeSingle(),
      db.from("memberships").select("user_id").eq("account_id", order.account_id),
      db.from("staff").select("user_id"),
      db.from("outlets").select("id, name").eq("account_id", order.account_id).is("deleted_at", null),
    ]);
    const users = [...new Set([...(members.data ?? []), ...(staff.data ?? [])].map(r => r.user_id))];
    if (!users.length) return;
    const { data: subscriptions } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").in("user_id", users);
    if (!subscriptions?.length) return;
    const venues = outlets.data ?? [];
    const message = orderPushMessage({
      id: order.id, account_id: order.account_id, number: order.number, table_label: order.table_label, reference: order.reference,
      restaurant: account.data?.name ?? "",
      venue: venues.length > 1 ? venues.find(v => v.id === order.outlet_id)?.name ?? "" : "",
      items: order.order_items,
    }, event);
    await sendToSubscriptions(subscriptions, message);
  } catch (error) {
    console.error("Order notification failed", error);
  }
}

/** Holds this browser's endpoint, so signing out can stop its notifications without the browser's help. */
export const PUSH_COOKIE = "grwsure_push";

/** For sign-out: this browser stops receiving the signed-out person's orders. */
export async function forgetThisBrowser(userId: string) {
  const jar = await cookies();
  const endpoint = jar.get(PUSH_COOKIE)?.value;
  if (!endpoint) return;
  await serviceClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", userId);
  jar.delete(PUSH_COOKIE);
}
