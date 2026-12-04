"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, type ActionState } from "./form";
import { invalidateRatings } from "./invalidate";

/** Hidden feedback stays on record but no longer counts toward guest-facing ratings. */
export async function setFeedbackHidden(accountId: string, feedbackId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const hidden = form.get("hidden") === "yes";
    const { data } = check(await session.db.from("feedback").update({ is_hidden: hidden })
      .eq("id", feedbackId).eq("account_id", session.account.id).select("outlet_id"));
    if (!data.length) throw new AdminError("This feedback no longer exists. Please reload the page.");
    for (const outlet of session.account.outlets) if (outlet.id === data[0].outlet_id) invalidateRatings(outlet.slug);
    return hidden ? "Hidden from dish ratings." : "Counted in dish ratings again.";
  });
}

/** Keeps the record of consent but stops the guest being contacted. */
export async function unsubscribeGuest(accountId: string, contactId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    check(await session.db.from("guest_contacts").update({ unsubscribed_at: new Date().toISOString() })
      .eq("id", contactId).eq("account_id", session.account.id).is("unsubscribed_at", null));
    refresh();
    return "Marked as not to be contacted.";
  });
}

/** Erases the guest's details completely, for example when they ask to be forgotten. */
export async function deleteGuest(accountId: string, contactId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    check(await session.db.from("guest_contacts").delete().eq("id", contactId).eq("account_id", session.account.id));
    refresh();
    return "Deleted.";
  });
}
