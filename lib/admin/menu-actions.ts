"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { THEMES } from "../guest-menu.mjs";
import type { Database, Json } from "../supabase/database.types";
import { moveId, parsePricing, slugify } from "../admin-fields.mjs";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, checked, date, id, money, oneOf, slug, text, type ActionState } from "./form";
import { invalidateMenu, invalidateSoldOut } from "./invalidate";

type Session = Awaited<ReturnType<typeof authoriseAccount>>;

/** The menu, checked to belong to this account. */
async function ownMenu({ db, account }: Session, menuId: string) {
  const { data } = check(await db.from("menus").select("id, slug, kind, settings, published_version_id")
    .eq("id", menuId).eq("account_id", account.id).is("deleted_at", null).maybeSingle());
  if (!data) throw new AdminError("This menu no longer exists. Please reload the page.");
  return data;
}

async function ownCategory({ db, account }: Session, menuId: string, categoryId: string) {
  const { data } = check(await db.from("categories").select("id").eq("id", categoryId)
    .eq("menu_id", menuId).eq("account_id", account.id).is("deleted_at", null).maybeSingle());
  if (!data) throw new AdminError("This category no longer exists. Please reload the page.");
}

// ---- Menus ------------------------------------------------------------------

export async function createMenu(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  let created = "";
  const result = await attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outletId = id(form, "outlet");
    if (!session.account.outlets.some(o => o.id === outletId)) throw new AdminError("Please choose a venue.");
    const title = text(form, "title", { required: true, label: "a title", max: 120 });
    const kind = oneOf(form, "kind", ["standard", "event"] as const, "a menu type");
    const theme = oneOf(form, "theme", THEMES as ("classic" | "christmas" | "indian" | "diwali")[], "a look");
    const address = slug(text(form, "slug", { max: 60 }) || slugify(title));
    const startsOn = date(form, "starts_on"), endsOn = date(form, "ends_on");
    if (startsOn && endsOn && endsOn < startsOn) throw new AdminError("The last day must be on or after the first day.");
    const { data } = check(await session.db.from("menus").insert({
      account_id: session.account.id, outlet_id: outletId, slug: address, kind, theme, title,
      starts_on: startsOn, ends_on: endsOn,
    }).select("id").single());
    created = data.id;
  });
  if (result?.error) return result;
  redirect(`/admin/${accountId}/menus/${created}/`);
}

export async function updateMenu(accountId: string, menuId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    const startsOn = date(form, "starts_on"), endsOn = date(form, "ends_on");
    if (startsOn && endsOn && endsOn < startsOn) throw new AdminError("The last day must be on or after the first day.");
    const settings = { ...(menu.settings as Record<string, unknown>) };
    if (menu.kind === "event") {
      settings.eyebrow = text(form, "eyebrow", { max: 80, label: "the small heading" });
      settings.occasion = text(form, "occasion", { max: 120, label: "the occasion" });
      settings.note = text(form, "note", { max: 300, label: "the closing note" });
      settings.pricing = parsePricing(form.get("pricing"));
      const highlightTitle = text(form, "highlight_title", { max: 120, label: "the highlight title" });
      settings.highlight = highlightTitle ? {
        title: highlightTitle,
        description: text(form, "highlight_description", { max: 300, label: "the highlight description" }),
        label: text(form, "highlight_label", { max: 60, label: "the highlight label" }),
      } : null;
    } else {
      const offerTitle = text(form, "offer_title", { max: 120, label: "the offer title" });
      const offerPrice = money(form, "offer_price", "the offer price");
      if (offerTitle && offerPrice === null) throw new AdminError("Please enter the offer price, or clear the offer title to remove the offer.");
      settings.offer = offerTitle ? {
        title: offerTitle, price: offerPrice,
        description: text(form, "offer_description", { max: 300, label: "the offer description" }),
        terms: text(form, "offer_terms", { max: 200, label: "the offer terms" }),
        dish_ids: form.getAll("offer_dish").map(String).filter(v => /^[0-9a-f-]{36}$/.test(v)).slice(0, 10),
      } : null;
    }
    const changes: Database["public"]["Tables"]["menus"]["Update"] = {
      title: text(form, "title", { required: true, label: "a title", max: 120 }),
      subtitle: text(form, "subtitle", { max: 160, label: "the subtitle" }),
      intro: text(form, "intro", { max: 600, label: "the introduction" }),
      theme: oneOf(form, "theme", THEMES as ("classic" | "christmas" | "indian" | "diwali")[], "a look"),
      starts_on: startsOn, ends_on: endsOn, settings: settings as { [key: string]: Json | undefined },
    };
    const newSlug = text(form, "slug", { max: 60 });
    if (newSlug && newSlug !== menu.slug) changes.slug = slug(newSlug);
    check(await session.db.from("menus").update(changes).eq("id", menu.id).eq("account_id", session.account.id));
    // The venue's menu list shows titles and dates straight from the menu.
    await invalidateMenu(session.db, menu.id);
    return menu.published_version_id ? "Saved. Publish to show these changes to guests." : "Saved.";
  });
}

export async function publishMenu(accountId: string, menuId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    const { count } = check(await session.db.from("dishes").select("id, categories!inner(menu_id, deleted_at)", { count: "exact", head: true })
      .eq("categories.menu_id", menu.id).is("categories.deleted_at", null).is("deleted_at", null));
    if (!count) throw new AdminError("Add at least one dish before publishing.");
    check(await session.db.rpc("publish_menu", { p_menu: menu.id }));
    await invalidateMenu(session.db, menu.id);
    return "Published. Guests now see this version.";
  });
}

export async function makeVersionLive(accountId: string, menuId: string, versionId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    check(await session.db.from("menus").update({ published_version_id: versionId }).eq("id", menu.id).eq("account_id", session.account.id));
    await invalidateMenu(session.db, menu.id);
    return "Done. Guests now see that version. Your draft is unchanged.";
  });
}

export async function unpublishMenu(accountId: string, menuId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    check(await session.db.from("menus").update({ published_version_id: null }).eq("id", menu.id).eq("account_id", session.account.id));
    await invalidateMenu(session.db, menu.id);
    return "Hidden from guests. Publish again whenever you're ready.";
  });
}

export async function deleteMenu(accountId: string, menuId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  const result = await attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    check(await session.db.from("menus").update({ deleted_at: new Date().toISOString() }).eq("id", menu.id).eq("account_id", session.account.id));
    await invalidateMenu(session.db, menu.id);
  });
  if (result?.error) return result;
  redirect(`/admin/${accountId}/`);
}

// ---- Categories ---------------------------------------------------------------

async function categoryIds(session: Session, menuId: string) {
  const { data } = check(await session.db.from("categories").select("id").eq("menu_id", menuId)
    .eq("account_id", session.account.id).is("deleted_at", null).order("sort_order").order("name"));
  return data.map(row => row.id);
}

async function renumber(session: Session, table: "categories" | "dishes", ids: string[]) {
  const results = await Promise.all(ids.map((rowId, index) =>
    session.db.from(table).update({ sort_order: (index + 1) * 10 }).eq("id", rowId).eq("account_id", session.account.id)));
  for (const result of results) check(result);
}

export async function addCategory(accountId: string, menuId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const menu = await ownMenu(session, menuId);
    const name = text(form, "name", { required: true, label: "a category name", max: 60 });
    const existing = await categoryIds(session, menu.id);
    check(await session.db.from("categories").insert({ account_id: session.account.id, menu_id: menu.id, name, sort_order: (existing.length + 1) * 10 }));
    refresh();
    return `Added "${name}".`;
  });
}

export async function renameCategory(accountId: string, menuId: string, categoryId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownMenu(session, menuId);
    await ownCategory(session, menuId, categoryId);
    const name = text(form, "name", { required: true, label: "a category name", max: 60 });
    check(await session.db.from("categories").update({ name }).eq("id", categoryId).eq("account_id", session.account.id));
    refresh();
  });
}

export async function moveCategory(accountId: string, menuId: string, categoryId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownMenu(session, menuId);
    const direction = form.get("direction") === "up" ? -1 : 1;
    await renumber(session, "categories", moveId(await categoryIds(session, menuId), categoryId, direction));
    refresh();
    return "Moved.";
  });
}

export async function archiveCategory(accountId: string, menuId: string, categoryId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownMenu(session, menuId);
    await ownCategory(session, menuId, categoryId);
    check(await session.db.from("categories").update({ deleted_at: new Date().toISOString() }).eq("id", categoryId).eq("account_id", session.account.id));
    refresh();
    return "Category removed. Publish to update the guest menu.";
  });
}

// ---- Dishes -------------------------------------------------------------------

function dishFields(form: FormData) {
  const veg = String(form.get("veg") ?? "");
  return {
    name: text(form, "name", { required: true, label: "the dish name", max: 80 }),
    detail: text(form, "detail", { max: 240, label: "the description" }),
    price: money(form, "price"),
    veg: veg === "veg" ? true : veg === "nonveg" ? false : null,
    is_special: checked(form, "is_special"),
  };
}

async function dishIds(session: Session, categoryId: string) {
  const { data } = check(await session.db.from("dishes").select("id").eq("category_id", categoryId)
    .eq("account_id", session.account.id).is("deleted_at", null).order("sort_order").order("name"));
  return data.map(row => row.id);
}

export async function addDish(accountId: string, menuId: string, categoryId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownMenu(session, menuId);
    await ownCategory(session, menuId, categoryId);
    const fields = dishFields(form);
    const existing = await dishIds(session, categoryId);
    check(await session.db.from("dishes").insert({ ...fields, account_id: session.account.id, category_id: categoryId, sort_order: (existing.length + 1) * 10 }));
    refresh();
    return `Added "${fields.name}". Publish when you're ready for guests to see it.`;
  });
}

async function ownDish(session: Session, menuId: string, dishId: string) {
  const { data } = check(await session.db.from("dishes").select("id, category_id, categories!inner(menu_id)")
    .eq("id", dishId).eq("account_id", session.account.id).eq("categories.menu_id", menuId).is("deleted_at", null).maybeSingle());
  if (!data) throw new AdminError("This dish no longer exists. Please reload the page.");
  return data;
}

export async function updateDish(accountId: string, menuId: string, dishId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownDish(session, menuId, dishId);
    check(await session.db.from("dishes").update(dishFields(form)).eq("id", dishId).eq("account_id", session.account.id));
    refresh();
  });
}

export async function moveDish(accountId: string, menuId: string, dishId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const dish = await ownDish(session, menuId, dishId);
    const direction = form.get("direction") === "up" ? -1 : 1;
    await renumber(session, "dishes", moveId(await dishIds(session, dish.category_id), dishId, direction));
    refresh();
    return "Moved.";
  });
}

export async function deleteDish(accountId: string, menuId: string, dishId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    await ownDish(session, menuId, dishId);
    check(await session.db.from("dishes").update({ deleted_at: new Date().toISOString() }).eq("id", dishId).eq("account_id", session.account.id));
    refresh();
    return "Dish removed. Publish to update the guest menu.";
  });
}

/** Sold out is live: guests see it straight away, without publishing. */
export async function setSoldOut(accountId: string, dishId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const soldOut = form.get("sold_out") === "yes";
    if (soldOut) {
      const { error } = await session.db.from("sold_out").insert({ dish_id: dishId, account_id: session.account.id });
      if (error && error.code !== "23505") check({ error });
    } else {
      check(await session.db.from("sold_out").delete().eq("dish_id", dishId).eq("account_id", session.account.id));
    }
    invalidateSoldOut(session.account.id);
    return soldOut ? "Marked sold out. Guests see it now." : "Back on the menu.";
  });
}

export async function clearSoldOut(accountId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    check(await session.db.from("sold_out").delete().eq("account_id", session.account.id));
    invalidateSoldOut(session.account.id);
    return "Every dish is available again.";
  });
}
