"use server";
import { after } from "next/server";
import { clientHash } from "./client-hash";
import { notifyNewOrder } from "./push";
import { MAX_LINES, MAX_QUANTITY, type OrderStatus } from "./order.mjs";
import { publicClient, serviceClient } from "./supabase/server";

export type OrderInput = {
  outlet: string; menu: string; table: string | null;
  items: { dish_id: string; option: string | null; quantity: number }[];
  name: string; note: string;
};
export type OrderResult =
  | { ok: true; demo: true }
  | { ok: true; demo: false; token: string; number: number }
  | { ok: false; error: string };

export type OrderView = {
  number: number; status: OrderStatus; table_label: string; note: string; total: number; currency: string;
  created_at: string; updated_at: string; outlet_name: string; outlet_slug: string; menu_slug: string | null;
  items: { name: string; option: string; price: number; quantity: number }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// place_order raises these with wording written for guests.
const GUEST_MESSAGES = new Set(["GR001", "GR002", "42501", "54000", "22023"]);

export async function placeOrder(input: OrderInput): Promise<OrderResult> {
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

  const db = serviceClient();
  const outlet = await db.from("outlets").select("slug, is_demo").eq("slug", String(input?.outlet ?? "")).is("deleted_at", null).maybeSingle();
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
  });
  if (error) {
    if (GUEST_MESSAGES.has(error.code)) return { ok: false, error: error.message };
    if (error.code === "P0002") return { ok: false, error: "This menu doesn't take orders. Please ask the staff." };
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  const placed = data as { order_id: string; status_token: string; number: number };
  // Notify the restaurant's devices once the guest has their answer, so ordering isn't slowed.
  after(() => notifyNewOrder(placed.order_id));
  return { ok: true, demo: false, token: placed.status_token, number: placed.number };
}

/** The guest's view of an order by its private link, or null. Used by the status page. */
export async function getOrderStatus(token: string): Promise<OrderView | null> {
  if (typeof token !== "string" || !UUID.test(token)) return null;
  const { data, error } = await publicClient().rpc("order_status", { p_token: token });
  if (error) throw new Error(`Could not load the order: ${error.message}`);
  return (data as OrderView | null) ?? null;
}
