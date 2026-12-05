"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, oneOf, type ActionState } from "./form";
import { invalidateOutlets } from "./invalidate";

const STATUSES = ["new", "accepted", "served", "cancelled"] as const;
const DONE: Record<(typeof STATUSES)[number], string> = {
  new: "Moved back to new.", accepted: "Accepted. The guest sees \"Being prepared\".",
  served: "Marked served.", cancelled: "Cancelled. The guest is asked to speak to the staff.",
};

export async function setOrderStatus(accountId: string, orderId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const status = oneOf(form, "status", STATUSES, "a status");
    const { data } = check(await session.db.from("orders").update({ status })
      .eq("id", orderId).eq("account_id", session.account.id).select("id"));
    if (data.length === 0) throw new AdminError("This order no longer exists. Please reload the page.");
    refresh();
    return DONE[status];
  });
}

/** Pause or resume ordering at one venue, for example when the kitchen is busy or closing. */
export async function setOrderingPaused(accountId: string, outletId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outlet = session.account.outlets.find(o => o.id === outletId);
    if (!outlet) throw new AdminError("Please choose a venue.");
    const paused = form.get("paused") === "yes";
    check(await session.db.from("outlets").update({ ordering_paused: paused }).eq("id", outlet.id).eq("account_id", session.account.id));
    invalidateOutlets([outlet.slug]);
    refresh();
    return paused ? `Ordering paused at ${outlet.name}. Guests can still read the menu.` : `${outlet.name} is taking orders again.`;
  });
}
