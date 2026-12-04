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

/** Scales width × height down to fit `max` on the longer side; never enlarges. */
export function fitWithin(width, height, max) {
  if (!(width > 0) || !(height > 0)) return {width: 0, height: 0};
  const scale = Math.min(1, max / Math.max(width, height));
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}
