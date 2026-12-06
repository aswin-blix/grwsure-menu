import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

export type GuestRow = {
  id: string; name: string; phone: string; consented_at: string; unsubscribed_at: string | null; consent_text: string;
  /** From orders placed with the guest's number (cancelled ones left out). */
  orders: number; spent: number; last_order_at: string | null; favourite: string | null;
  /** Where they joined: an order or feedback. */
  source: "order" | "feedback";
};

/**
 * The guest list with each guest's orders, for the Guest list page and its spreadsheet. Row-level
 * security limits both queries to the account's team (while the plan includes the list) and staff.
 */
export async function loadGuests(db: SupabaseClient<Database>, accountId: string): Promise<{ guests: GuestRow[]; error: string | null }> {
  const [contacts, insights] = await Promise.all([
    db.from("guest_contacts").select("id, name, phone, consented_at, unsubscribed_at, consent_text, first_order_id")
      .eq("account_id", accountId).order("consented_at", { ascending: false }).limit(5000),
    db.rpc("guest_insights", { p_account: accountId }),
  ]);
  const error = contacts.error?.message ?? insights.error?.message ?? null;
  if (error) return { guests: [], error };
  const stats = new Map((insights.data ?? []).map(i => [i.contact_id, i]));
  return {
    error: null,
    guests: (contacts.data ?? []).map(c => {
      const s = stats.get(c.id);
      return {
        id: c.id, name: c.name, phone: c.phone, consented_at: c.consented_at, unsubscribed_at: c.unsubscribed_at, consent_text: c.consent_text,
        orders: Number(s?.orders ?? 0), spent: Number(s?.spent ?? 0), last_order_at: s?.last_order_at ?? null, favourite: s?.favourite ?? null,
        source: c.first_order_id ? "order" : "feedback",
      };
    }),
  };
}
