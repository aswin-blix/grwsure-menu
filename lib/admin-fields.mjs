// Pure helpers for admin forms and exports. No server or browser APIs, so they are
// unit tested directly (tests/admin-fields.test.mjs).

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A web address made from a name: "Kaveri Kitchen, Adyar" → "kaveri-kitchen-adyar". */
export function slugify(name) {
  return String(name ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60).replace(/-+$/, "");
}

export function isValidSlug(value) {
  return typeof value === "string" && value.length >= 3 && value.length <= 60 && SLUG.test(value);
}

/** "₹1,250.50" → 1250.5; blank → null; anything else → NaN. */
export function parseMoney(raw) {
  const cleaned = String(raw ?? "").replace(/[,₹\s]/g, "").replace(/^rs\.?/i, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,3})?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** Event pricing lines, one per line as "Label | Value". */
export function parsePricing(textValue) {
  return String(textValue ?? "").split("\n").map(line => line.trim()).filter(Boolean).slice(0, 10).map(line => {
    const at = line.indexOf("|");
    return at < 0 ? {label: line.slice(0, 80), value: ""} : {label: line.slice(0, at).trim().slice(0, 80), value: line.slice(at + 1).trim().slice(0, 80)};
  }).filter(entry => entry.label && entry.value);
}

export function formatPricing(entries) {
  return (Array.isArray(entries) ? entries : []).map(entry => `${entry?.label ?? ""} | ${entry?.value ?? ""}`).join("\n");
}

/** A random QR short code: 8 lowercase letters and digits, without look-alikes (0/o, 1/l/i). */
export function randomCode(random = Math.random) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += alphabet[Math.floor(random() * alphabet.length)];
  return code;
}

/** One CSV cell. Values a spreadsheet would run as a formula get a leading apostrophe. */
export function csvCell(value) {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Moves the item with `id` one place up (-1) or down (+1); returns ids in the new order. */
export function moveId(ids, id, direction) {
  const list = [...ids];
  const from = list.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return list;
  [list[from], list[to]] = [list[to], list[from]];
  return list;
}

/** "2026-12" or "2026-12-04" → first day of that month, or null. */
export function monthStart(value) {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(String(value ?? ""));
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return `${match[1]}-${match[2]}-01`;
}

// ---- Dish sizes ----------------------------------------------------------------

const MAX_OPTIONS = 6;

/**
 * Sizes with their own prices, one per line or separated by "/":
 * "Half | 180\nFull | 320" or "Half 180 / Full ₹320". Blank → no sizes.
 * Returns {options, error}; error is a sentence an owner can act on.
 */
export function parseOptions(raw) {
  const entries = String(raw ?? "").split(/\n|\//).map(entry => entry.trim()).filter(Boolean);
  if (entries.length > MAX_OPTIONS) return {options: [], error: `Please list at most ${MAX_OPTIONS} sizes.`};
  const options = [];
  for (const entry of entries) {
    const at = entry.lastIndexOf("|");
    const [label, priceText] = at >= 0
      ? [entry.slice(0, at).trim(), entry.slice(at + 1).trim()]
      : (/^(.*?)\s*((?:₹|rs\.?)?\s*[\d,]+(?:\.\d+)?)$/i.exec(entry) ?? [null, entry, ""]).slice(1);
    const price = parseMoney(priceText);
    if (!label) return {options: [], error: `Please name each size, for example "Half | 180" (problem: "${entry}").`};
    if (label.length > 30) return {options: [], error: `Please keep size names under 30 characters ("${label}").`};
    if (price === null || !Number.isFinite(price) || price > 1e9) return {options: [], error: `Please give "${label}" a price, for example "${label} | 180".`};
    if (options.some(option => option.label.toLowerCase() === label.toLowerCase())) return {options: [], error: `"${label}" is listed twice.`};
    options.push({label, price});
  }
  return {options, error: null};
}

export function formatOptions(options) {
  return (Array.isArray(options) ? options : []).map(option => `${option?.label ?? ""} | ${option?.price ?? ""}`).join("\n");
}

// ---- Adding many dishes at once ---------------------------------------------------

const MAX_BULK_DISHES = 300;
const FOOD_TYPES = new Map([
  ["veg", {veg: true}], ["v", {veg: true}], ["vegetarian", {veg: true}], ["pure veg", {veg: true}],
  ["non-veg", {veg: false}], ["nonveg", {veg: false}], ["non veg", {veg: false}], ["nv", {veg: false}], ["non-vegetarian", {veg: false}],
  ["egg", {veg: false, egg: true}], ["contains egg", {veg: false, egg: true}],
]);

/**
 * Reads a pasted list of dishes. A line ending in ":" (or starting with "#") starts a
 * category; every other line is a dish: "Name | Price | Type | Description". Cells copied
 * from a spreadsheet arrive separated by tabs, which work the same way. Price may be a
 * number or sizes ("Half 180 / Full 320"); Type is veg, non-veg, egg or blank.
 * Returns {groups: [{category, dishes}], count, errors: [{line, message}]}. A group's
 * category is null for dishes listed before the first heading.
 */
export function parseBulkDishes(raw) {
  const groups = [];
  const errors = [];
  let current = null;
  let count = 0;
  String(raw ?? "").split(/\r?\n/).forEach((original, index) => {
    const line = original.trim();
    const number = index + 1;
    if (!line) return;
    const isHeading = !line.includes("|") && !original.includes("\t") && (line.endsWith(":") || line.startsWith("#"));
    if (isHeading) {
      const name = line.replace(/^#+/, "").replace(/:+$/, "").trim();
      if (!name) { errors.push({line: number, message: "A heading needs a category name."}); return; }
      if (name.length > 60) { errors.push({line: number, message: "Category names must be under 60 characters."}); return; }
      current = groups.find(group => group.category?.toLowerCase() === name.toLowerCase()) ?? null;
      if (!current) { current = {category: name, dishes: []}; groups.push(current); }
      return;
    }
    const cells = (original.includes("\t") ? original.split("\t") : line.split("|")).map(cell => cell.trim());
    const [name = "", priceCell = "", typeCell = "", ...rest] = cells;
    const detail = rest.join(" | ").trim();
    // A header row copied from a spreadsheet.
    if (count === 0 && /^(dish|name|dish name|item)$/i.test(name) && /^(price|rate|amount|)$/i.test(priceCell)) return;
    if (!name) { errors.push({line: number, message: "Each dish needs a name before the first |."}); return; }
    if (name.length > 80) { errors.push({line: number, message: `"${name.slice(0, 30)}…" is longer than 80 characters.`}); return; }
    if (detail.length > 240) { errors.push({line: number, message: `The description of "${name}" is longer than 240 characters.`}); return; }
    let price = null, options = [];
    if (priceCell) {
      const single = parseMoney(priceCell);
      if (single !== null && Number.isFinite(single)) price = single;
      else {
        const sizes = parseOptions(priceCell);
        if (sizes.error || sizes.options.length === 0) { errors.push({line: number, message: `The price of "${name}" isn't clear. Use a number, or sizes such as "Half 180 / Full 320".`}); return; }
        options = sizes.options;
      }
    }
    const type = typeCell ? FOOD_TYPES.get(typeCell.toLowerCase()) : {veg: null};
    if (!type) { errors.push({line: number, message: `Type for "${name}" must be veg, non-veg, egg or blank (found "${typeCell}").`}); return; }
    if (!current) { current = {category: null, dishes: []}; groups.push(current); }
    if (current.dishes.some(dish => dish.name.toLowerCase() === name.toLowerCase())) {
      errors.push({line: number, message: `"${name}" is listed twice in the same category.`}); return;
    }
    count++;
    current.dishes.push({name, detail, price, options, veg: type.veg ?? null, tags: type.egg ? ["egg"] : []});
  });
  if (count > MAX_BULK_DISHES) errors.unshift({line: 0, message: `Please add at most ${MAX_BULK_DISHES} dishes at a time (found ${count}).`});
  return {groups: groups.filter(group => group.dishes.length), count, errors};
}

/** "07:00" or "07:00:00" → "07:00"; blank → null; anything else → undefined. */
export function parseTime(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  return match ? `${match[1]}:${match[2]}` : undefined;
}

/** Scales width × height down to fit `max` on the longer side; never enlarges. */
export function fitWithin(width, height, max) {
  if (!(width > 0) || !(height > 0)) return {width: 0, height: 0};
  const scale = Math.min(1, max / Math.max(width, height));
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}

/** The password rule for admin logins: at least 10 characters, letters and a number. */
export const strongEnough = password => typeof password === "string" && password.length >= 10 && /[a-z]/i.test(password) && /\d/.test(password);

/**
 * A temporary password staff read out or send to a new manager: 12 characters in three
 * groups (about 60 bits), without look-alikes such as 0/o or 1/l, always with letters and a
 * number. Uses the platform's secure random numbers.
 * @param {(bytes: Uint8Array) => Uint8Array} [fill]
 */
export function temporaryPassword(fill = bytes => globalThis.crypto.getRandomValues(bytes)) {
  const letters = "abcdefghjkmnpqrstuvwxyz", digits = "23456789", all = letters + digits;
  for (;;) {
    // Rejection sampling keeps every character equally likely.
    const chars = [];
    while (chars.length < 12) {
      for (const byte of fill(new Uint8Array(24))) {
        if (byte < 256 - (256 % all.length) && chars.length < 12) chars.push(all[byte % all.length]);
      }
    }
    const password = `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
    if (strongEnough(password)) return password;
  }
}

// Guest-list groups for marketing. Only guests who may be contacted are in a group; the
// numbers come from public.guest_insights (orders placed with the guest's number).
export const GUEST_SEGMENTS = {
  all: {label: "Everyone", hint: ""},
  regulars: {label: "Regulars", hint: "3 or more orders"},
  lapsed: {label: "Not seen for 30 days", hint: "ordered before, nothing in the last 30 days"},
  new: {label: "New this month", hint: "joined in the last 30 days"},
};

/**
 * Whether a guest belongs to a group.
 * @param {{unsubscribed_at:string|null, consented_at:string, orders:number, last_order_at:string|null}} guest
 * @param {keyof typeof GUEST_SEGMENTS} segment
 */
export function inSegment(guest, segment, now = Date.now()) {
  if (segment === "all") return true;
  if (guest.unsubscribed_at) return false;
  const days = value => (now - new Date(value).getTime()) / 86_400_000;
  if (segment === "regulars") return Number(guest.orders) >= 3;
  if (segment === "lapsed") return Boolean(guest.last_order_at) && days(guest.last_order_at) > 30;
  if (segment === "new") return days(guest.consented_at) <= 30;
  return false;
}

/** A known group name from the address, or "all". */
export const segmentFrom = value => Object.hasOwn(GUEST_SEGMENTS, String(value)) ? String(value) : "all";

// Tables. Labels for a run of table codes, and the order people expect ("Table 2" before
// "Table 10").
export const MAX_TABLE_CODES = 100;

/**
 * "Table 1" … "Table 20", leaving out names the venue already has (any case or spacing).
 * @returns {{labels:string[], skipped:string[]} | {error:string}}
 */
export function tableLabels(prefix, from, to, existing = []) {
  const name = String(prefix ?? "").trim().replace(/\s+/g, " ");
  const first = Number(from), last = Number(to);
  if (!name || name.length > 50) return {error: "Please enter a name of up to 50 characters, for example Table."};
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first) return {error: "Please enter numbers from low to high, for example 1 to 20."};
  if (last - first + 1 > MAX_TABLE_CODES) return {error: `Please create at most ${MAX_TABLE_CODES} codes at a time.`};
  const key = label => label.trim().replace(/\s+/g, " ").toLowerCase();
  const taken = new Set(existing.map(key));
  const labels = [], skipped = [];
  for (let n = first; n <= last; n++) {
    const label = `${name} ${n}`;
    (taken.has(key(label)) ? skipped : labels).push(label);
  }
  return {labels, skipped};
}

const collator = new Intl.Collator("en", {numeric: true, sensitivity: "base"});
/** Compares labels so numbers sort by value. */
export const byLabel = (a, b) => collator.compare(String(a ?? ""), String(b ?? ""));

/**
 * A table's guests against its seats for the board: "5 guests · 4 seats" (over: true), "4 seats",
 * "3 guests", or "" when neither is known.
 */
export function seatsLine(guests, seats) {
  const g = Number.isInteger(guests) && guests > 0 ? guests : null;
  const s = Number.isInteger(seats) && seats > 0 ? seats : null;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const text = [g && plural(g, "guest"), s && plural(s, "seat")].filter(Boolean).join(" · ");
  return {text, over: g !== null && s !== null && g > s};
}

/**
 * What staff call a bill: the first name a guest gave ("Anil's bill"), else its first order's
 * number ("Bill #12"). Neither changes while the table's bills are paid one by one.
 */
export function billName(names, firstOrder) {
  const first = (names ?? []).map(n => String(n ?? "").trim().split(/\s+/)[0]).find(Boolean);
  return first ? `${first}'s bill` : `Bill #${firstOrder}`;
}
