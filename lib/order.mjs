// Ordering from the table: the guest's basket, which dishes can be ordered, and how an
// order's status reads. Shared by the guest menu, the status page and the tests. The
// database (place_order) checks everything again and sets the prices; this only shows them.

export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;

/** What each status means, for guests and for staff. */
export const ORDER_STATUS = {
  new: {guest: "Sent to the restaurant", detail: "Waiting for the restaurant to confirm your order.", staff: "New"},
  accepted: {guest: "Being prepared", detail: "The kitchen has your order.", staff: "Preparing"},
  served: {guest: "Served", detail: "Enjoy your meal! Please pay at the counter.", staff: "Served"},
  cancelled: {guest: "Cancelled", detail: "The restaurant cancelled this order. Please ask the staff.", staff: "Cancelled"},
};
export const ORDER_STEPS = ["new", "accepted", "served"];
/** Statuses after which nothing changes, so the status page can stop checking. */
export const isFinished = status => status === "served" || status === "cancelled";

/** A basket key: the dish, plus the size when the dish has sizes. */
export const variantKey = (dishId, option) => option ? `${dishId}|${option}` : dishId;

/**
 * The ways a dish can be ordered: one per size, or one at its single price.
 * Sold-out dishes and dishes without a price (part of a set price) give none.
 * @param {{id:string,price:number|null,options?:{label:string,price:number}[],soldOut?:boolean}} dish
 */
export function orderableVariants(dish) {
  if (!dish || dish.soldOut) return [];
  const options = Array.isArray(dish.options) ? dish.options.filter(o => o && o.label && Number.isFinite(o.price)) : [];
  if (options.length) return options.map(o => ({key: variantKey(dish.id, o.label), dishId: dish.id, option: o.label, price: o.price}));
  return Number.isFinite(dish.price) ? [{key: variantKey(dish.id, null), dishId: dish.id, option: null, price: dish.price}] : [];
}

/** A copy of the basket with one quantity changed; 0 removes the line. */
export function setQuantity(basket, key, quantity) {
  const next = {...basket};
  const n = Math.max(0, Math.min(MAX_QUANTITY, Math.trunc(Number(quantity) || 0)));
  if (n === 0) delete next[key];
  else next[key] = n;
  return next;
}

/**
 * The basket as lines with names and prices from the menu. Lines for dishes that have
 * since sold out or left the menu are dropped, so the guest never sends them.
 * @param {Record<string,number>} basket  key -> quantity
 * @param {{id:string,name:string,price:number|null,options?:{label:string,price:number}[],soldOut?:boolean}[]} dishes
 */
export function basketLines(basket, dishes) {
  const variants = new Map();
  for (const dish of dishes) for (const v of orderableVariants(dish)) variants.set(v.key, {...v, name: dish.name});
  return Object.entries(basket ?? {}).flatMap(([key, quantity]) => {
    const v = variants.get(key);
    const n = Math.trunc(Number(quantity));
    if (!v || !(n >= 1)) return [];
    const q = Math.min(n, MAX_QUANTITY);
    return [{...v, quantity: q, lineTotal: v.price * q}];
  }).slice(0, MAX_LINES);
}

export const basketTotal = lines => lines.reduce((sum, line) => sum + line.lineTotal, 0);
export const basketCount = lines => lines.reduce((sum, line) => sum + line.quantity, 0);

/** What the server receives: dish, size and quantity only. Prices come from the database. */
export const toOrderItems = lines => lines.map(line => ({dish_id: line.dishId, option: line.option, quantity: line.quantity}));

/** A basket read back from storage, keeping only sensible entries. */
export function cleanBasket(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const basket = {};
  for (const [key, quantity] of Object.entries(value).slice(0, MAX_LINES)) {
    const n = Math.trunc(Number(quantity));
    if (typeof key === "string" && key.length <= 80 && n >= 1) basket[key] = Math.min(n, MAX_QUANTITY);
  }
  return basket;
}

// Changing a placed order. The status page turns the order back into a basket and leaves it,
// with the order's link, in the browser tab; the menu then sends it as an update instead of
// a new order. The database decides whether the order can still be changed.

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Where a guest's order being changed waits in the tab, per restaurant. */
export const editingKey = outlet => `grwsure-editing:${outlet}`;

/**
 * A placed order's dishes as a basket. Lines whose dish has since been deleted (no dish_id)
 * can't be sent again; they are counted as missing so the guest can be told.
 * @param {{dish_id:string|null, option:string, quantity:number}[]} items
 */
export function basketFromOrder(items) {
  const basket = {};
  let missing = 0;
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item.dish_id !== "string" || !item.dish_id) { missing++; continue; }
    const key = variantKey(item.dish_id, item.option || null);
    const n = Math.max(1, Math.trunc(Number(item.quantity)) || 1);
    basket[key] = Math.min(MAX_QUANTITY, (basket[key] ?? 0) + n);
  }
  return {basket: cleanBasket(basket), missing};
}

/** The order being changed, read back from the tab; null when there is none or it is damaged. */
export function cleanEditing(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const {token, number, menu} = value;
  if (typeof token !== "string" || !TOKEN.test(token) || !Number.isInteger(number) || number < 1) return null;
  if (typeof menu !== "string" || !menu || menu.length > 80) return null;
  return {
    token, number, menu, basket: cleanBasket(value.basket),
    name: String(value.name ?? "").slice(0, 60), note: String(value.note ?? "").slice(0, 300),
    missing: Math.max(0, Math.trunc(Number(value.missing)) || 0),
  };
}

// Discounts. The database works out the real amount when the order is placed
// (app.pick_discount); this previews it in the order sheet with the same rules: percent of
// the subtotal (to the paisa) or a fixed amount, never above the cap or the subtotal; one
// discount per order, the larger one, the coupon on a tie.

/** @param {{value_type:"percent"|"amount", value:number, max_discount?:number|null}} terms */
export function discountAmount(terms, subtotal) {
  const total = Math.max(0, Number(subtotal) || 0);
  const value = Number(terms?.value) || 0;
  const raw = terms?.value_type === "percent" ? Math.round(Number((total * value).toFixed(6))) / 100 : value;
  const cap = terms?.max_discount == null ? total : Number(terms.max_discount);
  return Math.max(0, Math.min(raw, cap, total));
}

/**
 * The discount the guest will see before sending. welcome applies only with a number and from
 * its minimum order; coupon (already checked by the server) needs its minimum and, if
 * needs_phone, a number. pending: staff confirm the number at the counter.
 * @returns {{label:string, amount:number, pending:boolean} | null}
 */
export function previewDiscount({welcome, coupon, hasPhone, subtotal}) {
  const fits = terms => terms && subtotal >= (Number(terms.min_order) || 0);
  const w = hasPhone && fits(welcome) ? discountAmount(welcome, subtotal) : null;
  const c = fits(coupon) && (!coupon.needs_phone || hasPhone) ? discountAmount(coupon, subtotal) : null;
  if (c !== null && (w === null || c >= w)) return {label: `${coupon.name} (${coupon.code})`, amount: c, pending: Boolean(coupon.needs_phone)};
  if (w !== null) return {label: welcome.name, amount: w, pending: true};
  return null;
}

/** How a welcome offer or coupon reads to guests: "10% off (up to ₹50) on orders of ₹100 or more". */
export function offerTerms(terms, money) {
  const off = terms.value_type === "percent" ? `${Number(terms.value)}% off` : `${money(Number(terms.value))} off`;
  const cap = terms.value_type === "percent" && terms.max_discount != null ? ` (up to ${money(Number(terms.max_discount))})` : "";
  const min = Number(terms.min_order) > 0 ? ` on orders of ${money(Number(terms.min_order))} or more` : "";
  return off + cap + min;
}

// Bills at a table. The guest's phone keeps its bill's token per table, so its next orders go on
// the same bill; a friend joins by the invite code. Bills and their rules live in the database
// (supabase/migrations/20261214000000_seats_and_bills.sql).
export const MAX_GUESTS = 50;
export const PARTY_HOURS = 18;

/** A guest count from the sheet or a form: a whole number from 1 to 50, or null. */
export function cleanGuestCount(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_GUESTS ? n : null;
}

/** Where the phone keeps its bill for one table of a venue. */
export const partyKey = (outlet, table) => `grwsure-party:${outlet}:${table}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A stored bill, if it is well formed and recent enough to still be open. */
export function cleanParty(value, now = Date.now()) {
  if (!value || typeof value !== "object" || typeof value.token !== "string" || !UUID.test(value.token)) return null;
  if (typeof value.at !== "number" || value.at < now - PARTY_HOURS * 3600_000 || value.at > now + 60_000) return null;
  return {token: value.token, at: value.at, invited: value.invited === true};
}
