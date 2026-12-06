"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, checked, money, oneOf, text, whole, type ActionState } from "./form";

// The restaurant's offers on table orders: one welcome offer (a first-order discount for a
// mobile number, which staff confirm at the counter) and coupon codes for events and seasons.
// The database repeats every rule (supabase/migrations/20261211000000_guest_discounts.sql).

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^[A-Z0-9]{3,20}$/;

/** Discount, cap and minimum from a form; the same fields for the welcome offer and coupons. */
function terms(form: FormData) {
  const value_type = oneOf(form, "value_type", ["percent", "amount"] as const, "percent or amount");
  const value = money(form, "value", "the discount");
  if (value === null || value <= 0) throw new AdminError("Please enter the discount, for example 10.");
  if (value_type === "percent" && value > 100) throw new AdminError("A percentage discount can be at most 100.");
  const max = money(form, "max_discount", "the maximum discount");
  if (max !== null && max <= 0) throw new AdminError("Leave the maximum discount blank, or enter more than 0.");
  return {
    name: text(form, "name", { required: true, max: 60, label: "the offer's name" }),
    value_type, value,
    max_discount: value_type === "percent" ? max : null,
    min_order: money(form, "min_order", "the minimum order") ?? 0,
  };
}

function dates(form: FormData) {
  const read = (name: string) => {
    const value = String(form.get(name) ?? "").trim();
    if (value && !DATE.test(value)) throw new AdminError("Please choose dates from the calendar.");
    return value || null;
  };
  const starts_on = read("starts_on"), ends_on = read("ends_on");
  if (starts_on && ends_on && ends_on < starts_on) throw new AdminError("The last day must be on or after the first day.");
  return { starts_on, ends_on };
}

function couponFields(form: FormData) {
  const code = text(form, "code", { required: true, max: 20, label: "the code" }).toUpperCase().replace(/\s+/g, "");
  if (!CODE.test(code)) throw new AdminError("A code is 3 to 20 letters and digits, for example DIWALI20.");
  const once = checked(form, "once_per_phone");
  const maxUses = String(form.get("max_uses") ?? "").trim();
  return {
    ...terms(form), ...dates(form), code,
    // One use per number needs the number.
    needs_phone: once || checked(form, "needs_phone"),
    once_per_phone: once,
    max_uses: maxUses ? whole(form, "max_uses", "the number of uses", { min: 1, max: 100_000 }) : null,
    is_active: checked(form, "is_active"),
  };
}

/** Code taken, or another refusal the database explains better than the generic message. */
function taken(error: { code?: string } | null) {
  if (error?.code === "23505") throw new AdminError("That code is already in use here. Please choose another.");
}

export async function saveWelcomeOffer(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const fields = { ...terms(form), is_active: checked(form, "is_active") };
    const existing = check(await session.db.from("discounts").select("id").eq("account_id", session.account.id).eq("kind", "welcome").maybeSingle());
    if (existing.data) {
      check(await session.db.from("discounts").update(fields).eq("id", existing.data.id).eq("account_id", session.account.id));
    } else {
      check(await session.db.from("discounts").insert({ ...fields, account_id: session.account.id, kind: "welcome", needs_phone: true, once_per_phone: true }));
    }
    refresh();
    return fields.is_active ? "Welcome offer saved. Guests see it when they order." : "Welcome offer saved, and switched off.";
  });
}

export async function createCoupon(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const fields = couponFields(form);
    const result = await session.db.from("discounts").insert({ ...fields, account_id: session.account.id, kind: "coupon" });
    taken(result.error);
    check(result);
    refresh();
    return `Coupon ${fields.code} added.`;
  });
}

export async function updateCoupon(accountId: string, couponId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const fields = couponFields(form);
    const result = await session.db.from("discounts").update(fields)
      .eq("id", couponId).eq("account_id", session.account.id).eq("kind", "coupon").select("id");
    taken(result.error);
    if (check(result).data.length === 0) throw new AdminError("This coupon no longer exists. Please reload the page.");
    refresh();
    return `Coupon ${fields.code} saved.`;
  });
}

/** Orders that used it keep its name and amount. */
export async function deleteCoupon(accountId: string, couponId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    check(await session.db.from("discounts").delete().eq("id", couponId).eq("account_id", session.account.id).eq("kind", "coupon"));
    refresh();
    return "Coupon deleted.";
  });
}

/** Staff confirm the guest's number at the counter (applied), or take the discount off (removed). */
export async function setOrderDiscount(accountId: string, orderId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const discount = oneOf(form, "discount", ["applied", "removed"] as const, "apply or remove");
    const { data } = check(await session.db.from("orders").update({ discount_status: discount })
      .eq("id", orderId).eq("account_id", session.account.id).select("id"));
    if (data.length === 0) throw new AdminError("This order no longer exists. Please reload the page.");
    refresh();
    return discount === "applied" ? "Discount confirmed." : "Discount removed. The guest pays the full amount.";
  });
}
