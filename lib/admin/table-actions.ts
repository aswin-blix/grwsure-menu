"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, dbMessage, type ActionState } from "./form";
import { formatPrice } from "../guest-menu.mjs";
import { cleanGuestCount, MAX_GUESTS } from "../order.mjs";

// The table board's actions. The database checks the rules (supabase/migrations/20261213000000_tables.sql
// and 20261214000000_seats_and_bills.sql).

/**
 * The guests paid: the ticked orders of the table are settled (all of them, or one party's when
 * two share a table). When none are left open the table shows free again.
 */
export async function settleTable(accountId: string, qrId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const orders = form.getAll("order").map(String).filter(Boolean);
    if (orders.length === 0) throw new AdminError("Tick the orders being paid.");
    const { data, error } = await session.db.rpc("settle_table", { p_account: session.account.id, p_qr_link: qrId, p_orders: orders });
    // The database's refusals here are written for staff ("Order #5 is still new. Accept or cancel it first").
    if (error) throw new AdminError(error.code === "42501" && /^(Order #\d+|Confirm|This table|Tick)/.test(error.message) ? `${error.message}.` : dbMessage(error));
    const done = data as { orders: number; total: number };
    const currency = session.account.outlets[0]?.currency ?? "INR";
    refresh();
    return `Bill settled: ${done.orders} ${done.orders === 1 ? "order" : "orders"}, ${formatPrice(Number(done.total), currency)}.`;
  });
}

/** Put an order on another table of the same venue, for example when a guest scanned the wrong code. */
export async function moveOrder(accountId: string, orderId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const qrId = String(form.get("table") ?? "");
    if (!qrId) throw new AdminError("Please choose a table.");
    const { data } = check(await session.db.from("orders").update({ qr_link_id: qrId })
      .eq("id", orderId).eq("account_id", session.account.id).select("table_label"));
    if (data.length === 0) throw new AdminError("This order no longer exists. Please reload the page.");
    refresh();
    return `Moved to ${data[0].table_label}.`;
  });
}

/** Staff correct how many guests are on a bill (blank: not known). Drives guests vs seats and spend per guest. */
export async function setPartyGuests(accountId: string, partyId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const raw = String(form.get("guests") ?? "").trim();
    const guests = cleanGuestCount(raw);
    if (raw && guests === null) throw new AdminError(`Please enter between 1 and ${MAX_GUESTS} guests, or leave it blank.`);
    const { data } = check(await session.db.from("table_parties").update({ guest_count: guests })
      .eq("id", partyId).eq("account_id", session.account.id).select("id"));
    if (data.length === 0) throw new AdminError("This bill no longer exists. Please reload the page.");
    refresh();
    return guests === null ? "Guest count cleared." : `${guests} ${guests === 1 ? "guest" : "guests"} on this bill.`;
  });
}
