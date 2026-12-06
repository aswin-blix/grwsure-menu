import test from "node:test";
import assert from "node:assert/strict";
import {cleanSubscription, deviceName, isPushEndpoint, itemsSummary, orderPushMessage, subscriptionGone} from "../lib/push-message.mjs";

const p256dh = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
const auth = "tBHItJI5svbpez7KI4CCXg";

test("the message names the order, table, restaurant and dishes, and opens that restaurant's orders", () => {
  const message = orderPushMessage({
    id: "o1", account_id: "a1", number: 12, table_label: "Table 7", restaurant: "Hotel Mano",
    items: [{position: 2, name: "Tea", option_label: "", quantity: 1}, {position: 1, name: "Biryani", option_label: "Full", quantity: 2}],
  });
  assert.deepEqual(message, {title: "New order #12 · Table 7", body: "Hotel Mano: 2× Biryani (Full), 1× Tea", url: "/admin/a1/orders/", tag: "grwsure-order-o1"});
  assert.equal(orderPushMessage({id: "o", account_id: "a", number: 1, table_label: "", restaurant: "", venue: "Rooftop", items: []}).title, "New order #1 · Rooftop");
  assert.equal(orderPushMessage({id: "o", account_id: "a", number: 1, table_label: "", restaurant: "", items: []}).title, "New order #1");
  assert.equal(itemsSummary(null), "");
});

test("a guest's change or cancel gets its own title, the same tag, and the reference at the end", () => {
  const order = {id: "o1", account_id: "a1", number: 12, table_label: "Table 7", restaurant: "Hotel Mano", reference: "GR-7K2QXM",
    items: [{position: 1, name: "Tea", option_label: "", quantity: 2}]};
  assert.deepEqual(orderPushMessage(order), {title: "New order #12 · Table 7", body: "Hotel Mano: 2× Tea · GR-7K2QXM", url: "/admin/a1/orders/", tag: "grwsure-order-o1"});
  assert.equal(orderPushMessage(order, "changed").title, "Order changed #12 · Table 7");
  assert.equal(orderPushMessage(order, "changed").body, "Hotel Mano: 2× Tea · GR-7K2QXM");
  assert.equal(orderPushMessage(order, "cancelled").title, "Order cancelled by guest #12 · Table 7");
  assert.equal(orderPushMessage(order, "cancelled").body, "Hotel Mano: Was: 2× Tea · GR-7K2QXM");
  assert.equal(orderPushMessage(order, "cancelled").tag, orderPushMessage(order).tag, "a later notice replaces the earlier one");
  assert.equal(orderPushMessage(order, "bogus").title, "New order #12 · Table 7");
  assert.equal(orderPushMessage({...order, restaurant: "", reference: ""}).body, "2× Tea");
});

test("only browsers' push services over https are accepted as endpoints", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://web.push.apple.com/QK1", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(isPushEndpoint(ok), true, ok);
  for (const bad of ["http://fcm.googleapis.com/fcm/send/abc", "https://evil.example/fcm.googleapis.com", "https://fcm.googleapis.com.evil.example/x",
    "https://127.0.0.1/push", "https://localhost/x", "not a url", "https://web.push.apple.com/" + "x".repeat(1000)]) assert.equal(isPushEndpoint(bad), false, bad);
});

test("a subscription needs a push endpoint and well-formed keys", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
  assert.deepEqual(cleanSubscription({endpoint, keys: {p256dh, auth}}), {endpoint, p256dh, auth});
  assert.equal(cleanSubscription({endpoint: "https://intranet.local/x", keys: {p256dh, auth}}), null);
  assert.equal(cleanSubscription({endpoint, keys: {p256dh: "short", auth}}), null);
  assert.equal(cleanSubscription({endpoint, keys: {p256dh, auth: "bad key!"}}), null);
  assert.equal(cleanSubscription({endpoint}), null);
  assert.equal(cleanSubscription(null), null);
});

test("devices get a readable name, and ended subscriptions are recognised", () => {
  assert.equal(deviceName("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), "Android · Chrome");
  assert.equal(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "iPhone · Safari");
  assert.equal(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), "Windows · Edge");
  assert.equal(deviceName(""), "This device");
  assert.deepEqual([404, 410, 201, 429, 500].map(subscriptionGone), [true, true, false, false, false]);
});
