// The menu shape guest pages render, built either from a published database
// snapshot or from the legacy JSON demo files. Pure functions; safe on server and client.

export const THEMES = ["classic", "christmas", "indian", "diwali"];

export function formatPrice(amount, currency) {
  if (amount === null || amount === undefined || amount === "" || !Number.isFinite(Number(amount))) return "";
  try {
    return new Intl.NumberFormat("en-IN", {style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 3}).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount)}`;
  }
}

export function currencyName(currency) {
  try { return new Intl.DisplayNames(["en"], {type: "currency"}).of(currency) ?? currency; } catch { return currency; }
}

const text = (value, fallback = "") => typeof value === "string" ? value : fallback;
const numberOrNull = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const boolOrNull = value => value === true ? true : value === false ? false : null;
const object = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};

function pricingEntries(value) {
  return Array.isArray(value) ? value.map(object).filter(entry => text(entry.label) && text(entry.value)).map(entry => ({label: entry.label, value: entry.value})) : [];
}

function highlight(value) {
  const h = object(value);
  return text(h.title) ? {title: h.title, description: text(h.description), label: text(h.label)} : null;
}

// The combo offer is shown only when its dishes are on the menu and the saving is real.
export function computeOffer(value, dishes) {
  const offer = object(value);
  const price = numberOrNull(offer.price);
  if (!text(offer.title) || price === null || price < 0) return null;
  const ids = Array.isArray(offer.dish_ids) ? offer.dish_ids : [];
  const parts = ids.map(id => dishes.find(dish => dish.id === id));
  const regular = ids.length && parts.every(dish => dish && dish.price !== null)
    ? parts.reduce((sum, dish) => sum + dish.price, 0) : null;
  return {
    title: offer.title, description: text(offer.description), terms: text(offer.terms), price,
    regularPrice: regular !== null && regular > price ? regular : null,
  };
}

/**
 * A dish photo's address. Site paths ("/images/menu/…", the JSON demo) stay as they are;
 * storage paths ("<account>/<dish>/<file>") are joined to the photo bucket's public address.
 */
export function photoUrl(path, photoBase) {
  const value = text(path).trim();
  if (!value) return "";
  if (value.startsWith("/")) return value;
  if (!photoBase || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z0-9-]+\.(webp|jpg|png)$/.test(value)) return "";
  return photoBase.replace(/\/+$/, "") + "/" + value;
}

/**
 * @param {object} input
 * @param {{slug:string,name:string,tagline?:string,currency?:string,is_demo?:boolean,google_review_url?:string|null}} input.outlet
 * @param {object} input.snapshot  menu_versions.snapshot
 * @param {string[]} [input.soldOutIds]
 * @param {{dish_id:string,average:number|string,ratings:number|string}[]} [input.ratings]
 * @param {{feedback:boolean,guest_list:boolean}} [input.features]
 * @param {string} [input.photoBase]  public address of the dish-photos bucket
 */
export function snapshotToGuestMenu({outlet, snapshot, soldOutIds = [], ratings = [], features, photoBase}) {
  const menu = object(object(snapshot).menu);
  const settings = object(menu.settings);
  const soldOut = new Set(soldOutIds);
  const ratingByDish = new Map(ratings.map(r => [r.dish_id, r]));
  const categories = (Array.isArray(snapshot?.categories) ? snapshot.categories : []).map(object).map(category => ({
    id: text(category.id), name: text(category.name),
    dishes: (Array.isArray(category.dishes) ? category.dishes : []).map(object).map(dish => {
      const r = ratingByDish.get(dish.id);
      return {
        id: text(dish.id), name: text(dish.name), detail: text(dish.detail),
        price: numberOrNull(dish.price), veg: boolOrNull(dish.veg),
        image: photoUrl(dish.image_path, photoBase), imageAlt: text(dish.image_alt),
        isSpecial: dish.is_special === true, soldOut: soldOut.has(dish.id),
        rating: r ? {value: Number(r.average).toFixed(1), count: Number(r.ratings), sample: false} : null,
      };
    }).filter(dish => dish.id && dish.name),
  })).filter(category => category.id && category.name);
  const allDishes = categories.flatMap(category => category.dishes);
  const isDemo = outlet.is_demo === true;
  return {
    outlet: {slug: outlet.slug, name: outlet.name, tagline: text(outlet.tagline), isDemo, googleReviewUrl: outlet.google_review_url || null},
    slug: text(menu.slug), kind: menu.kind === "event" ? "event" : "standard",
    theme: THEMES.includes(menu.theme) ? menu.theme : "classic",
    title: text(menu.title), subtitle: text(menu.subtitle), intro: text(menu.intro),
    currency: text(settings.currency) || text(outlet.currency) || "INR",
    eyebrow: text(settings.eyebrow), occasion: text(settings.occasion), note: text(settings.note),
    pricing: pricingEntries(settings.pricing), highlight: highlight(settings.highlight),
    offer: computeOffer(settings.offer, allDishes),
    categories,
    feedback: {enabled: features?.feedback === true, guestList: features?.guest_list === true, demo: isDemo},
    links: {home: null, menus: `/${outlet.slug}/`, presentation: isDemo ? "/" : null},
  };
}

// Shown next to the phone field and stored with the contact, so the wording a guest
// agreed to is on record. The server builds it; the browser only displays it.
export function consentText(restaurantName) {
  return `I agree that ${restaurantName} may contact me on this number about offers and updates. I can ask to be removed at any time.`;
}

// Accepts common Indian formats; returns +<country><number> or null.
export function normalisePhone(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  let digits = raw.replace(/[\s().-]/g, "");
  if (/^0\d{10}$/.test(digits)) digits = digits.slice(1);
  if (/^\d{10}$/.test(digits)) digits = "+91" + digits;
  else if (/^91\d{10}$/.test(digits)) digits = "+" + digits;
  else if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
