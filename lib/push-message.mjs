// New-order notifications: what a push says, and which subscriptions the server accepts.
// Shared by the server (lib/push.ts, the orders feed) and the tests.

/** "2× Veg Biryani, 1× Chicken Biryani (Full)" from order lines, in their order. */
export function itemsSummary(items) {
  return [...(Array.isArray(items) ? items : [])]
    .sort((a, b) => a.position - b.position)
    .map(i => `${i.quantity}× ${i.name}${i.option_label ? ` (${i.option_label})` : ""}`)
    .join(", ");
}

/**
 * The notification for one new order. The restaurant's name comes first in the title, since
 * staff may look after several; one tag per order, so a repeat replaces instead of piling up.
 * @param {{id:string, account_id:string, number:number, table_label:string, restaurant:string, venue?:string, items:object[]}} order
 */
export function orderPushMessage(order) {
  const where = [order.table_label, order.venue].filter(Boolean).join(" · ");
  const body = itemsSummary(order.items);
  return {
    title: `New order #${order.number}${where ? ` · ${where}` : ""}`,
    body: order.restaurant ? `${order.restaurant}: ${body}` : body,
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
