"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { tableLabels } from "../admin-fields.mjs";
import { attempt, check, checked, text, whole, type ActionState } from "./form";
import { insertQr } from "./qr";

/** "<venue id>:" opens the venue's list of menus; "<venue id>:<menu id>" opens that menu. */
async function destination(session: Awaited<ReturnType<typeof authoriseAccount>>, form: FormData) {
  const [outletId = "", menuId = ""] = String(form.get("destination") ?? "").split(":");
  if (!session.account.outlets.some(o => o.id === outletId)) throw new AdminError("Please choose where the code opens.");
  if (!menuId) return { outletId, menuId: null };
  const { data } = check(await session.db.from("menus").select("id").eq("id", menuId)
    .eq("outlet_id", outletId).eq("account_id", session.account.id).is("deleted_at", null).maybeSingle());
  if (!data) throw new AdminError("Please choose a menu at that venue.");
  return { outletId, menuId: data.id };
}

export async function createQr(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const label = text(form, "label", { required: true, label: "a label, for example Table 4", max: 60 });
    const target = await destination(session, form);
    await insertQr(session.db, session.account.id, target.outletId, target.menuId, label, { isTable: checked(form, "is_table"), seats: seats(form) });
    refresh();
    return `Created the QR code for ${label}.`;
  });
}

export async function updateQr(accountId: string, qrId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const target = await destination(session, form);
    check(await session.db.from("qr_links").update({
      label: text(form, "label", { required: true, label: "a label", max: 60 }),
      outlet_id: target.outletId, menu_id: target.menuId,
      is_active: form.get("is_active") === "on",
      is_table: checked(form, "is_table"),
      seats: seats(form),
    }).eq("id", qrId).eq("account_id", session.account.id));
    refresh();
    return "Saved. Printed copies of this code now follow the new setting.";
  });
}

/** Seats at a table from a form: blank means not said. */
function seats(form: FormData): number | null {
  return String(form.get("seats") ?? "").trim() ? whole(form, "seats", "the seats", { min: 1, max: 50 }) : null;
}

/** The same number of seats at every table of a venue, for example 4. Blank clears it. */
export async function setVenueSeats(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outlet = session.account.outlets.find(o => o.id === String(form.get("outlet") ?? ""));
    if (!outlet) throw new AdminError("Please choose a venue.");
    const value = seats(form);
    const { data } = check(await session.db.from("qr_links").update({ seats: value })
      .eq("account_id", session.account.id).eq("outlet_id", outlet.id).eq("is_table", true).select("id"));
    refresh();
    if (data.length === 0) return `${outlet.name} has no table codes yet.`;
    return value ? `${data.length} ${data.length === 1 ? "table" : "tables"} at ${outlet.name} now have ${value} ${value === 1 ? "seat" : "seats"}.`
      : `Seats cleared for ${data.length} ${data.length === 1 ? "table" : "tables"} at ${outlet.name}.`;
  });
}

/** One code per table in one go: "Table 1" to "Table 20" at a venue, skipping names it has. */
export async function createTableCodes(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const target = await destination(session, form);
    const { data: existing } = check(await session.db.from("qr_links").select("label").eq("account_id", session.account.id).eq("outlet_id", target.outletId));
    const run = tableLabels(form.get("prefix"), String(form.get("from") ?? "").trim(), String(form.get("to") ?? "").trim(), existing.map(e => e.label));
    if ("error" in run) throw new AdminError(run.error);
    if (run.labels.length === 0) throw new AdminError(`All of these already exist: ${run.skipped.join(", ")}.`);
    const perTable = seats(form);
    for (const label of run.labels) await insertQr(session.db, session.account.id, target.outletId, target.menuId, label, { seats: perTable });
    refresh();
    const made = `Created ${run.labels.length} table ${run.labels.length === 1 ? "code" : "codes"} (${run.labels[0]}${run.labels.length > 1 ? ` to ${run.labels.at(-1)}` : ""}).`;
    return run.skipped.length ? `${made} Already there: ${run.skipped.join(", ")}.` : made;
  });
}
