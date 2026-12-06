"use server";
import { randomInt } from "node:crypto";
import { after } from "next/server";
import { clientHash } from "./client-hash";
import { consentText, normalisePhone } from "./guest-menu.mjs";
import { notifyOrder } from "./push";
import { codeMessage, smsSender } from "./sms";
import { MAX_LINES, MAX_QUANTITY, cleanGuestCount, type CouponOffer, type OrderStatus, type WelcomeOffer } from "./order.mjs";
import { publicClient, serviceClient } from "./supabase/server";

export type OrderInput = {
  outlet: string; menu: string; table: string | null;
  items: { dish_id: string; option: string | null; quantity: number }[];
  name: string; note: string;
  /** Optional: a mobile number (for a welcome offer or a coupon that needs one), a coupon code,
   * and separately whether the guest agrees to the restaurant's offers list. */
  phone?: string; coupon?: string; offers?: boolean;
  /** From verifyPhoneCode: the number was checked with a code by text message. */
  phoneToken?: string | null;
  /** The bill this phone holds for the table (or joined by an invite), and how many guests. */
  party?: string | null; guests?: number | null;
};
export type OrderResult =
  | { ok: true; demo: true }
  | { ok: true; demo: false; token: string; number: number; party: string }
  | { ok: false; error: string };

export type OrderView = {
  number: number; reference: string; status: OrderStatus; table_label: string; guest_name: string; note: string; total: number; currency: string;
  created_at: string; updated_at: string; outlet_name: string; outlet_slug: string; menu_slug: string | null;
  cancelled_by: "guest" | "restaurant" | null; guest_changed_at: string | null;
  subtotal: number; discount_label: string; discount_amount: number; discount_note: string; phone_hint: string; phone_verified: boolean;
  /** pending: staff confirm the number at the counter; removed: staff took it off. */
  discount_status: "none" | "pending" | "applied" | "removed";
  /** While the restaurant hasn't accepted it: the guest may still cancel, and change it if ordering is open. */
  can_cancel: boolean; can_change: boolean;
  /** The bill: friends at the table can add to it while it is open (by the table's code and the token). */
  party_token: string | null; party_open: boolean; party_guests: number | null; party_orders: number; party_total: number;
  table_code: string | null;
  items: { dish_id: string | null; name: string; option: string; price: number; quantity: number }[];
};
export type GuestChangeResult = { ok: true; order: OrderView } | { ok: false; error: string; order?: OrderView };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// place_order, guest_change_order and guest_cancel_order raise these with wording written for guests.
const GUEST_MESSAGES = new Set(["GR001", "GR002", "GR003", "GR004", "42501", "54000", "22023"]);
const COUPON = /^[A-Z0-9]{3,20}$/;

/** What the order sheet offers: the welcome offer, whether coupons exist, and the offers list. */
export type OrderOffers = { welcome: WelcomeOffer | null; coupons: boolean; guestList: boolean; consent: string;
  /** A code by text message can check the number now (an SMS service is set up). */
  verifyByText: boolean };

/** The basket, name and note as the guest sent them, checked; or the reason they can't be sent. */
type Cleaned = { ok: true; clean: { dish_id: string; option: string | null; quantity: number }[]; name: string; note: string } | { ok: false; error: string };
function cleanOrder(input: { items: OrderInput["items"]; name: string; note: string }): Cleaned {
  const items = Array.isArray(input?.items) ? input.items : [];
  if (items.length === 0) return { ok: false, error: "Please add at least one dish." };
  if (items.length > MAX_LINES) return { ok: false, error: "Please keep one order under 30 different dishes." };
  const clean = [];
  for (const item of items) {
    const quantity = Number(item?.quantity);
    const option = item?.option === null || item?.option === undefined ? null : String(item.option);
    if (typeof item?.dish_id !== "string" || !UUID.test(item.dish_id) || (option !== null && option.length > 40)
        || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return { ok: false, error: "Something in your order isn't right. Please check it and try again." };
    }
    clean.push({ dish_id: item.dish_id, option, quantity });
  }
  const name = String(input?.name ?? "").trim();
  const note = String(input?.note ?? "").trim();
  if (name.length > 60) return { ok: false, error: "Please keep your name under 60 characters." };
  if (note.length > 300) return { ok: false, error: "Please keep the note under 300 characters." };
  return { ok: true, clean, name, note };
}

export async function placeOrder(input: OrderInput): Promise<OrderResult> {
  const checked = cleanOrder(input);
  if (!checked.ok) return { ok: false, error: checked.error };
  const { clean, name, note } = checked;
  const rawPhone = String(input?.phone ?? "").trim();
  const phone = rawPhone ? normalisePhone(rawPhone) : null;
  if (rawPhone && !phone) return { ok: false, error: "Please enter a valid mobile number, for example 98765 43210." };
  const coupon = String(input?.coupon ?? "").trim().toUpperCase();
  if (coupon && !COUPON.test(coupon)) return { ok: false, error: "This coupon code isn't valid." };

  const db = serviceClient();
  const outlet = await db.from("outlets").select("slug, name, is_demo").eq("slug", String(input?.outlet ?? "")).is("deleted_at", null).maybeSingle();
  if (outlet.error) return { ok: false, error: "Something went wrong. Please try again." };
  if (!outlet.data) return { ok: false, error: "We couldn't find this restaurant." };
  // The demo restaurant shows the journey but never stores an order.
  if (outlet.data.is_demo) return { ok: true, demo: true };

  const table = String(input?.table ?? "");
  if (!/^[a-z0-9]{4,16}$/.test(table)) return { ok: false, error: "Please scan the QR code on your table to order." };

  const { data, error } = await db.rpc("place_order", {
    p_outlet_slug: outlet.data.slug,
    p_menu_slug: String(input?.menu ?? ""),
    p_qr_code: table,
    p_items: clean,
    p_guest_name: name,
    p_note: note,
    p_client_hash: await clientHash(),
    p_phone: phone ?? undefined,
    p_coupon: coupon || undefined,
    // The wording is built here, never taken from the browser, and stored with the contact.
    p_offers_consent: phone && input?.offers === true ? consentText(outlet.data.name) : undefined,
    // The database checks the bill is this venue's and still open; otherwise it starts a new one.
    p_party: typeof input?.party === "string" && UUID.test(input.party) ? input.party : undefined,
    p_guest_count: cleanGuestCount(input?.guests) ?? undefined,
  });
  if (error) {
    if (GUEST_MESSAGES.has(error.code)) return { ok: false, error: error.message };
    if (error.code === "P0002") return { ok: false, error: "This menu doesn't take orders. Please ask the staff." };
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  const placed = data as { order_id: string; status_token: string; number: number; party_token: string };
  // A number checked by text: the discount applies now, no counter check. The database checks
  // the token is this venue's and this number's, unused and recent; otherwise nothing changes.
  if (phone && typeof input?.phoneToken === "string" && UUID.test(input.phoneToken)) {
    await db.rpc("confirm_order_phone", { p_order: placed.order_id, p_token: input.phoneToken });
  }
  // Notify the restaurant's devices once the guest has their answer, so ordering isn't slowed.
  after(() => notifyOrder(placed.order_id, "new"));
  return { ok: true, demo: false, token: placed.status_token, number: placed.number, party: placed.party_token };
}

/** For a friend who opened an invite: whose bill it is, at which table, and whether it is open. */
export type PartyInvite = { open: boolean; host: string; table_label: string };
export async function getPartyInvite(outletSlug: string, token: string): Promise<PartyInvite | null> {
  if (typeof token !== "string" || !UUID.test(token)) return null;
  const { data, error } = await serviceClient().rpc("party_invite", { p_outlet_slug: String(outletSlug ?? ""), p_token: token });
  // A failure is not "no such bill": the caller keeps the bill and the order checks it again.
  if (error) throw new Error("Could not check the bill");
  return data ? data as PartyInvite : null;
}

/** For the order sheet: the restaurant's offers right now, or null when it has none. */
export async function getOrderOffers(outletSlug: string): Promise<OrderOffers | null> {
  const db = serviceClient();
  const outlet = await db.from("outlets").select("slug, name").eq("slug", String(outletSlug ?? "")).is("deleted_at", null).maybeSingle();
  if (outlet.error || !outlet.data) return null;
  const { data, error } = await db.rpc("order_offers", { p_outlet_slug: outlet.data.slug });
  if (error || !data) return null;
  const offers = data as { welcome: WelcomeOffer | null; coupons: boolean; guest_list: boolean };
  if (!offers.welcome && !offers.coupons) return null;
  return { welcome: offers.welcome, coupons: offers.coupons, guestList: offers.guest_list, consent: consentText(outlet.data.name),
    verifyByText: smsSender() !== null };
}

/** A coupon's terms for the sheet's preview, or why it can't be used. */
export async function checkCoupon(outletSlug: string, code: string): Promise<{ ok: true; coupon: CouponOffer } | { ok: false; error: string }> {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!COUPON.test(clean)) return { ok: false, error: "Please check the code: 3 to 20 letters and digits." };
  const { data, error } = await serviceClient().rpc("check_coupon", { p_outlet_slug: String(outletSlug ?? ""), p_code: clean });
  if (error) return { ok: false, error: error.code === "GR004" ? error.message : "We couldn't check the code. Please try again." };
  return { ok: true, coupon: data as CouponOffer };
}

/** The guest's view of an order by its private link, or null. Used by the status page. */
export async function getOrderStatus(token: string): Promise<OrderView | null> {
  if (typeof token !== "string" || !UUID.test(token)) return null;
  const { data, error } = await publicClient().rpc("order_status", { p_token: token });
  if (error) throw new Error(`Could not load the order: ${error.message}`);
  return (data as OrderView | null) ?? null;
}

/** The order's id, for notifying the restaurant; null if the link is unknown. */
async function orderIdFor(token: string) {
  const { data } = await serviceClient().from("orders").select("id").eq("status_token", token).maybeSingle();
  return data?.id ?? null;
}

function guestError(error: { code?: string; message: string }) {
  if (GUEST_MESSAGES.has(error.code ?? "") || error.code === "P0002") return error.message;
  return "Something went wrong. Please try again.";
}

/** The guest cancels their order from its page; allowed until the restaurant accepts it. */
export async function cancelMyOrder(token: string): Promise<GuestChangeResult> {
  if (typeof token !== "string" || !UUID.test(token)) return { ok: false, error: "This order could not be found." };
  const { data, error } = await serviceClient().rpc("guest_cancel_order", { p_token: token });
  if (error) return { ok: false, error: guestError(error), order: (await getOrderStatus(token)) ?? undefined };
  const order = data as OrderView;
  const id = await orderIdFor(token);
  if (id) after(() => notifyOrder(id, "cancelled"));
  return { ok: true, order };
}

/** The guest replaces the dishes, name and note of their order; allowed until the restaurant accepts it. */
export async function changeMyOrder(token: string, input: { items: OrderInput["items"]; name: string; note: string }): Promise<GuestChangeResult> {
  if (typeof token !== "string" || !UUID.test(token)) return { ok: false, error: "This order could not be found." };
  const checked = cleanOrder(input);
  if (!checked.ok) return { ok: false, error: checked.error };
  const { data, error } = await serviceClient().rpc("guest_change_order", {
    p_token: token, p_items: checked.clean, p_guest_name: checked.name, p_note: checked.note,
  });
  if (error) return { ok: false, error: guestError(error), order: (await getOrderStatus(token)) ?? undefined };
  const order = data as OrderView;
  const id = await orderIdFor(token);
  if (id) after(() => notifyOrder(id, "changed"));
  return { ok: true, order };
}

/** Send a 6-digit code by text message to check the guest's number for an offer. */
export async function sendPhoneCode(outletSlug: string, rawPhone: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const send = smsSender();
  if (!send) return { ok: false, error: "Codes by text aren't available here. The staff will check your number when you pay." };
  const phone = normalisePhone(String(rawPhone ?? "").trim());
  if (!phone) return { ok: false, error: "Please enter a valid mobile number, for example 98765 43210." };
  const db = serviceClient();
  const outlet = await db.from("outlets").select("slug, name").eq("slug", String(outletSlug ?? "")).is("deleted_at", null).maybeSingle();
  if (outlet.error || !outlet.data) return { ok: false, error: "We couldn't find this restaurant." };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { data: id, error } = await db.rpc("request_phone_code", { p_outlet_slug: outlet.data.slug, p_phone: phone, p_code: code });
  if (error) return { ok: false, error: error.code === "GR005" ? `${error.message}.` : "We couldn't send a code. Please try again." };
  try {
    await send(phone, codeMessage(code, outlet.data.name));
  } catch {
    // Not sent: it mustn't count against the guest's limit.
    await db.rpc("drop_phone_code", { p_id: id as string });
    return { ok: false, error: "We couldn't send the code. You can still order: the staff will check your number when you pay." };
  }
  return { ok: true };
}

/** Check the code the guest typed; a token for the order, or why not. */
export async function verifyPhoneCode(outletSlug: string, rawPhone: string, rawCode: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const phone = normalisePhone(String(rawPhone ?? "").trim());
  if (!phone) return { ok: false, error: "Please enter a valid mobile number, for example 98765 43210." };
  const code = String(rawCode ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "The code is 6 digits." };
  const { data, error } = await serviceClient().rpc("verify_phone_code", { p_outlet_slug: String(outletSlug ?? ""), p_phone: phone, p_code: code });
  if (error) return { ok: false, error: error.code === "GR005" ? `${error.message}.` : "We couldn't check the code. Please try again." };
  if (!data) return { ok: false, error: "That code isn't right. Please check the message and try again." };
  return { ok: true, token: data as string };
}
