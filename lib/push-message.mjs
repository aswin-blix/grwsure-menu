// New-order notifications: what a push says, and which subscriptions the server accepts.
// Shared by the server (lib/push.ts, the orders feed) and the tests.

/** "2× Veg Biryani, 1× Chicken Biryani (Full)" from order lines, in their order. */
export function itemsSummary(items) {
  return [...(Array.isArray(items) ? items : [])]
    .sort((a, b) => a.position - b.position)
    .map(i => `${i.quantity}× ${i.name}${i.option_label ? ` (${i.option_label})` : ""}`)
    .join(", ");
}

const EVENT_WORDS = { new: "New order", changed: "Order changed", cancelled: "Order cancelled by guest" };

/**
 * The notification for an order: new, changed by the guest, or cancelled by the guest. The
 * restaurant's name leads the body, since staff may look after several; one tag per order,
 * so a later notice about the same order replaces the earlier one.
 * @param {{id:string, account_id:string, number:number, table_label:string, restaurant:string, venue?:string, reference?:string, items:object[]}} order
 * @param {"new"|"changed"|"cancelled"} [event]
 */
export function orderPushMessage(order, event = "new") {
  const where = [order.table_label, order.venue].filter(Boolean).join(" · ");
  const summary = event === "cancelled" ? `Was: ${itemsSummary(order.items)}` : itemsSummary(order.items);
  const body = [order.restaurant, summary].filter(Boolean).join(": ") + (order.reference ? ` · ${order.reference}` : "");
  return {
    title: `${EVENT_WORDS[event] ?? EVENT_WORDS.new} #${order.number}${where ? ` · ${where}` : ""}`,
    body,
    url: `/admin/${order.account_id}/orders/`,
    tag: `grwsure-order-${order.id}`,
  };
}

// Browsers' push services. Only these may receive pushes, so a signed-in user can't make the
// server send requests anywhere else.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value.length <= 1000 && PUSH_HOSTS.some(host => host.test(url.hostname));
  } catch { return false; }
}

const KEY = /^[A-Za-z0-9_-]+=*$/;

/** A browser's PushSubscription as JSON, checked; or null. */
export function cleanSubscription(input) {
  const endpoint = input?.endpoint, p256dh = input?.keys?.p256dh, auth = input?.keys?.auth;
  if (typeof endpoint !== "string" || !isPushEndpoint(endpoint)) return null;
  if (typeof p256dh !== "string" || !KEY.test(p256dh) || p256dh.length < 40 || p256dh.length > 200) return null;
  if (typeof auth !== "string" || !KEY.test(auth) || auth.length < 8 || auth.length > 100) return null;
  return { endpoint, p256dh, auth };
}

/** "Android · Chrome" from a user agent, so people can tell their devices apart. */
export function deviceName(userAgent) {
  const ua = String(userAgent ?? "");
  const system = /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? "iPad" : "iPhone") : /Android/.test(ua) ? "Android"
    : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux|CrOS/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox"
    : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return [system, browser].filter(Boolean).join(" · ") || "This device";
}

/** Push services answer 404 or 410 when a subscription has ended; such rows are deleted. */
export const subscriptionGone = status => status === 404 || status === 410;
