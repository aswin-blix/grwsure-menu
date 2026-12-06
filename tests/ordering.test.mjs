import test from "node:test";
import assert from "node:assert/strict";
import {ORDER_STATUS, ORDER_STEPS, MAX_GUESTS, basketCount, cleanGuestCount, cleanParty, partyKey, basketFromOrder, cleanEditing, discountAmount, editingKey, offerTerms, previewDiscount, basketLines, basketTotal, cleanBasket, isFinished, orderableVariants, setQuantity, toOrderItems, variantKey} from "../lib/order.mjs";

const dosa = {id: "d1", name: "Dosa", price: 80, options: []};
const biryani = {id: "d2", name: "Biryani", price: null, options: [{label: "Half", price: 180}, {label: "Full", price: 320}]};
const pickle = {id: "d3", name: "Pickle", price: null, options: []};
const vada = {id: "d4", name: "Vada", price: 40, options: [], soldOut: true};
const dishes = [dosa, biryani, pickle, vada];

test("a dish is ordered at its price, or per size; sold-out and unpriced dishes cannot be ordered", () => {
  assert.deepEqual(orderableVariants(dosa), [{key: "d1", dishId: "d1", option: null, price: 80}]);
  assert.deepEqual(orderableVariants(biryani).map(v => [v.key, v.price]), [["d2|Half", 180], ["d2|Full", 320]]);
  assert.deepEqual(orderableVariants(pickle), []);
  assert.deepEqual(orderableVariants(vada), []);
  assert.deepEqual(orderableVariants(null), []);
  assert.deepEqual(orderableVariants({id: "x", price: 0, options: []}).map(v => v.price), [0], "a free dish can be ordered");
});

test("quantities stay between 0 and 20; 0 removes the line and the basket is copied", () => {
  const empty = {};
  const one = setQuantity(empty, "d1", 1);
  assert.deepEqual(empty, {}, "the original basket is unchanged");
  assert.deepEqual(one, {d1: 1});
  assert.deepEqual(setQuantity(one, "d1", 25), {d1: 20});
  assert.deepEqual(setQuantity(one, "d1", 0), {});
  assert.deepEqual(setQuantity(one, "d1", -3), {});
  assert.deepEqual(setQuantity(one, "d1", "abc"), {});
  assert.deepEqual(setQuantity(one, "d1", 2.7), {d1: 2});
});

test("basket lines use menu prices, total correctly and drop what can no longer be ordered", () => {
  const basket = {d1: 2, [variantKey("d2", "Full")]: 1, "d2|Large": 1, d3: 1, d4: 3, gone: 1};
  const lines = basketLines(basket, dishes);
  assert.deepEqual(lines.map(l => [l.name, l.option, l.quantity, l.lineTotal]), [["Dosa", null, 2, 160], ["Biryani", "Full", 1, 320]]);
  assert.equal(basketTotal(lines), 480);
  assert.equal(basketCount(lines), 3);
  assert.deepEqual(toOrderItems(lines), [{dish_id: "d1", option: null, quantity: 2}, {dish_id: "d2", option: "Full", quantity: 1}]);
  assert.deepEqual(basketLines({d1: 0}, dishes), [], "zero quantities are dropped");
  assert.deepEqual(basketLines(null, dishes), []);
  assert.equal(basketLines({d1: 99}, dishes)[0].quantity, 20);
});

test("a stored basket is cleaned before use", () => {
  assert.deepEqual(cleanBasket({d1: 2, d2: "3", d3: 0, d4: -1, d5: "x", d6: 50}), {d1: 2, d2: 3, d6: 20});
  assert.deepEqual(cleanBasket([1, 2]), {});
  assert.deepEqual(cleanBasket("d1"), {});
  assert.deepEqual(cleanBasket(null), {});
  assert.equal(Object.keys(cleanBasket(Object.fromEntries(Array.from({length: 40}, (_, i) => [`d${i}`, 1])))).length, 30);
});

test("every status has guest and staff wording; served and cancelled are final", () => {
  for (const status of ["new", "accepted", "served", "cancelled"]) {
    assert.ok(ORDER_STATUS[status].guest && ORDER_STATUS[status].detail && ORDER_STATUS[status].staff, status);
  }
  assert.deepEqual(ORDER_STEPS, ["new", "accepted", "served"]);
  assert.equal(isFinished("served"), true);
  assert.equal(isFinished("cancelled"), true);
  assert.equal(isFinished("new"), false);
  assert.equal(isFinished("accepted"), false);
});

test("a placed order becomes a basket again; lines of deleted dishes are counted as missing", () => {
  const {basket, missing} = basketFromOrder([
    {dish_id: "d1", option: "", quantity: 2},
    {dish_id: "d2", option: "Full", quantity: 1},
    {dish_id: "d2", option: "Full", quantity: 19},
    {dish_id: null, option: "", quantity: 1},
    null,
  ]);
  assert.deepEqual(basket, {d1: 2, "d2|Full": 20}, "same dish and size add up, capped at 20");
  assert.equal(missing, 2);
  assert.deepEqual(basketLines(basket, [dosa, biryani]).map(l => [l.key, l.quantity]), [["d1", 2], ["d2|Full", 20]], "the keys match the menu's");
  assert.deepEqual(basketFromOrder(undefined), {basket: {}, missing: 0});
});

test("the order being changed is read back from the tab only when it is sound", () => {
  const token = "3f0c1a52-8f4e-4c1b-9d2a-6b7e5f1a2c3d";
  const good = cleanEditing({token, number: 4, menu: "dinner", basket: {d1: 2, bad: 0}, name: "Asha", note: "x".repeat(400), missing: 1});
  assert.deepEqual(good, {token, number: 4, menu: "dinner", basket: {d1: 2}, name: "Asha", note: "x".repeat(300), missing: 1});
  assert.equal(cleanEditing({...good, token: "not-a-token"}), null);
  assert.equal(cleanEditing({...good, number: 0}), null);
  assert.equal(cleanEditing({...good, menu: null}), null);
  assert.equal(cleanEditing([good]), null);
  assert.equal(cleanEditing(null), null);
  assert.equal(cleanEditing({...good, missing: "x"}).missing, 0);
  assert.equal(editingKey("kaveri-kitchen"), "grwsure-editing:kaveri-kitchen");
});

// The same cases as tests/db/discounts.test.sql, so the sheet's preview matches what is charged.
const welcome = {name: "Welcome offer", value_type: "percent", value: 10, max_discount: 50, min_order: 100};
const diwali = {name: "Diwali special", code: "DIWALI20", value_type: "percent", value: 20, max_discount: 100, min_order: 0, needs_phone: false};
const flat = {name: "Flat 30", code: "FLAT30", value_type: "amount", value: 30, max_discount: null, min_order: 0, needs_phone: false};
const oneper = {name: "One each", code: "ONEPER", value_type: "amount", value: 10, max_discount: null, min_order: 0, needs_phone: true};

test("discount amounts: percent to the paisa, capped, never above the order", () => {
  assert.equal(discountAmount(welcome, 160), 16);
  assert.equal(discountAmount(welcome, 640), 50, "capped");
  assert.equal(discountAmount(diwali, 640), 100);
  assert.equal(discountAmount(flat, 20), 20, "a fixed amount never exceeds the order");
  assert.equal(discountAmount({value_type: "percent", value: 12.5, max_discount: null}, 99.99), 12.5, "12.5% of 99.99 rounds to 12.50");
  assert.equal(discountAmount({value_type: "percent", value: 15, max_discount: null}, 33.33), 5, "15% of 33.33 = 4.9995 rounds to 5.00");
  assert.equal(discountAmount(null, 100), 0);
});

test("the preview gives one discount: the larger, the coupon on a tie, with the rules for numbers and minimums", () => {
  assert.deepEqual(previewDiscount({welcome, coupon: null, hasPhone: true, subtotal: 160}), {label: "Welcome offer", amount: 16, pending: true});
  assert.equal(previewDiscount({welcome, coupon: null, hasPhone: false, subtotal: 160}), null, "the welcome offer needs a number");
  assert.equal(previewDiscount({welcome, coupon: null, hasPhone: true, subtotal: 40}), null, "and its minimum order");
  assert.deepEqual(previewDiscount({welcome, coupon: diwali, hasPhone: true, subtotal: 640}), {label: "Diwali special (DIWALI20)", amount: 100, pending: false});
  assert.deepEqual(previewDiscount({welcome, coupon: flat, hasPhone: true, subtotal: 160}), {label: "Flat 30 (FLAT30)", amount: 30, pending: false});
  assert.deepEqual(previewDiscount({welcome, coupon: oneper, hasPhone: true, subtotal: 160}), {label: "Welcome offer", amount: 16, pending: true}, "welcome 16 beats coupon 10");
  assert.equal(previewDiscount({welcome: null, coupon: oneper, hasPhone: false, subtotal: 40}), null, "a coupon for numbers needs one");
  assert.deepEqual(previewDiscount({welcome: null, coupon: oneper, hasPhone: true, subtotal: 40}), {label: "One each (ONEPER)", amount: 10, pending: true});
  assert.deepEqual(previewDiscount({welcome: {...welcome, value_type: "amount", value: 30, max_discount: null}, coupon: flat, hasPhone: true, subtotal: 160}).label, "Flat 30 (FLAT30)", "a tie goes to the coupon");
});

test("offers read plainly", () => {
  const money = n => `₹${n}`;
  assert.equal(offerTerms(welcome, money), "10% off (up to ₹50) on orders of ₹100 or more");
  assert.equal(offerTerms(flat, money), "₹30 off");
});

test("a guest count is a whole number from 1 to 50, or nothing", () => {
  assert.equal(cleanGuestCount(4), 4);
  assert.equal(cleanGuestCount("3"), 3);
  assert.equal(cleanGuestCount(MAX_GUESTS), 50);
  for (const bad of [0, 51, -2, 2.5, "two", "", null, undefined, {}]) assert.equal(cleanGuestCount(bad), null, String(bad));
});

test("the phone keeps its bill per table, for up to 18 hours", () => {
  const now = Date.UTC(2026, 11, 6, 12);
  const token = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(partyKey("hotel-mano", "abcd1234"), "grwsure-party:hotel-mano:abcd1234");
  assert.deepEqual(cleanParty({token, at: now - 3600_000}, now), {token, at: now - 3600_000, invited: false});
  assert.deepEqual(cleanParty({token, at: now, invited: true}, now), {token, at: now, invited: true});
  assert.equal(cleanParty({token, at: now - 19 * 3600_000}, now), null, "too old");
  assert.equal(cleanParty({token: "not-a-token", at: now}, now), null);
  assert.equal(cleanParty({token, at: now + 3600_000}, now), null, "from the future");
  assert.equal(cleanParty(null, now), null);
});
