"use server";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, text, type ActionState } from "./form";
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
    await insertQr(session.db, session.account.id, target.outletId, target.menuId, label);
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
    }).eq("id", qrId).eq("account_id", session.account.id));
    refresh();
    return "Saved. Printed copies of this code now follow the new setting.";
  });
}
