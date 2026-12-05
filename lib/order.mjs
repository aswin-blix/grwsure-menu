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
