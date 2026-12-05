import "server-only";
import { unstable_rethrow } from "next/navigation";
import { isValidSlug, parseMoney } from "../admin-fields.mjs";
import { LANGUAGES, type LanguageCode } from "../guest-menu.mjs";
import { AdminError } from "./auth";

/** What an admin form shows after its action runs. */
export type ActionState = { ok?: string; error?: string; at?: number } | null;

type DbError = { code?: string; message: string } | null;

/** Turns a database refusal into words an owner can act on. */
export function dbMessage(error: NonNullable<DbError>): string {
  switch (error.code) {
    case "23505": return "That name or web address is already in use. Please choose another.";
    case "23514": return "Some values are not allowed. Please check the form.";
    case "23503": return "Something this refers to no longer exists. Please reload the page.";
    // Our own refusals (raised in the migrations) are written for people; pass them on.
    case "42501": return /^[a-z][a-z', ]+$/i.test(error.message) && error.message.length < 120
      ? error.message.charAt(0).toUpperCase() + error.message.slice(1) + "."
      : "You don't have permission to do this.";
    case "P0002": return "This item no longer exists. Please reload the page.";
    default: return "Something went wrong. Please try again.";
  }
}

/** Throws an AdminError for a failed query so the form shows a clear message; otherwise the successful result. */
export function check<R extends { error: DbError }>(result: R): Extract<R, { error: null }> {
  if (result.error) {
    console.error("admin query failed", result.error.code, result.error.message);
    throw new AdminError(dbMessage(result.error));
  }
  return result as Extract<R, { error: null }>;
}

/**
 * Wraps an action body: known problems become a form message, success returns ok.
 * Redirects and other Next.js control flow pass through; anything unexpected is logged
 * and shown as a generic error.
 */
export async function attempt(body: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await body();
    return { ok: ok || "Saved.", at: Date.now() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AdminError) return { error: error.message, at: Date.now() };
    console.error("admin action failed", error);
    return { error: "Something went wrong. Please try again.", at: Date.now() };
  }
}

// ---- Reading form fields ------------------------------------------------------

export function text(form: FormData, name: string, { max = 500, required = false, label = name } = {}): string {
  const value = String(form.get(name) ?? "").trim();
  if (required && !value) throw new AdminError(`Please enter ${label}.`);
  if (value.length > max) throw new AdminError(`Please keep ${label} under ${max} characters.`);
  return value;
}

export function money(form: FormData, name: string, label = "the price"): number | null {
  const value = parseMoney(form.get(name));
  if (value !== null && (!Number.isFinite(value) || value > 1e9)) {
    throw new AdminError(`Please enter ${label} as a number, for example 220 or 220.50.`);
  }
  return value;
}

export function whole(form: FormData, name: string, label: string, { min = 0, max = 1_000_000 } = {}): number {
  const value = Number(String(form.get(name) ?? "").trim());
  if (!Number.isInteger(value) || value < min || value > max) throw new AdminError(`Please enter ${label} as a whole number from ${min} to ${max}.`);
  return value;
}

export const checked = (form: FormData, name: string) => form.get(name) === "on" || form.get(name) === "true";

export function slug(value: string, label = "the web address"): string {
  const s = value.trim().toLowerCase();
  if (!isValidSlug(s)) {
    throw new AdminError(`Please use 3 to 60 lowercase letters, numbers and single hyphens for ${label}, for example "kaveri-kitchen".`);
  }
  return s;
}

export function date(form: FormData, name: string): string | null {
  const value = String(form.get(name) ?? "").trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new AdminError("Please enter dates as day, month and year.");
  return value;
}

/**
 * Translations typed by the owner, from fields named "<field>_<language>" such as
 * "name_ta". Blank fields are left out; the guest then sees the English text.
 */
export function translations<F extends string>(form: FormData, fields: Record<F, { max: number; label: string }>) {
  const result: Partial<Record<LanguageCode, Partial<Record<F, string>>>> = {};
  for (const language of LANGUAGES) {
    const entry: Partial<Record<F, string>> = {};
    for (const [field, rule] of Object.entries(fields) as [F, { max: number; label: string }][]) {
      const value = text(form, `${field}_${language.code}`, { max: rule.max, label: `the ${language.english} ${rule.label}` });
      if (value) entry[field] = value;
    }
    if (Object.keys(entry).length) result[language.code] = entry;
  }
  return result;
}

export function lines(form: FormData, name: string, max = 20): string[] {
  return String(form.get(name) ?? "").split("\n").map(line => line.trim()).filter(Boolean).slice(0, max).map(line => line.slice(0, 200));
}

export function oneOf<T extends string>(form: FormData, name: string, allowed: readonly T[], label: string): T {
  const value = String(form.get(name) ?? "");
  if (!(allowed as readonly string[]).includes(value)) throw new AdminError(`Please choose ${label}.`);
  return value as T;
}

export function id(form: FormData, name: string): string {
  const value = String(form.get(name) ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)) throw new AdminError("This item could not be found. Please reload the page.");
  return value;
}
