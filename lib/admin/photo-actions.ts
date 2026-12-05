"use server";
import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { AdminError, authoriseAccount } from "./auth";
import { attempt, check, text, type ActionState } from "./form";
import { invalidateOutlets } from "./invalidate";

const BUCKET = "dish-photos";
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const STORED = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z0-9-]+\.(webp|jpg|png)$/;

type Session = Awaited<ReturnType<typeof authoriseAccount>>;

async function ownDish(session: Session, menuId: string, dishId: string) {
  const { data } = check(await session.db.from("dishes").select("id, image_path, categories!inner(menu_id)")
    .eq("id", dishId).eq("account_id", session.account.id).eq("categories.menu_id", menuId).is("deleted_at", null).maybeSingle());
  if (!data) throw new AdminError("This dish no longer exists. Please reload the page.");
  return data;
}

/**
 * Deletes a file that never went into use, or a replaced logo (logos are read live, not from
 * snapshots). Replaced or removed dish photos are kept: the live published menu (or an older
 * version made live again) may still show them.
 */
async function removeFile(session: Session, path: string) {
  if (!STORED.test(path) || !path.startsWith(session.account.id + "/")) return;
  const { error } = await session.db.storage.from(BUCKET).remove([path]);
  if (error) console.error("old dish photo not removed", path, error.message);
}

/**
 * Saves a dish photo. The browser has already resized it (components/admin/photo-field.tsx);
 * the server checks the type and size again, stores it under the account's folder with the
 * signed-in user's rights, and points the dish at it. Guests see it after publishing.
 */
export async function uploadDishPhoto(accountId: string, menuId: string, dishId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const dish = await ownDish(session, menuId, dishId);
    const file = form.get("photo");
    const imageAlt = text(form, "image_alt", { max: 160, label: "the photo description" });
    if (!(file instanceof Blob) || file.size === 0) {
      // No new file: just update the description of the current photo.
      if (!dish.image_path) throw new AdminError("Please choose a photo.");
      check(await session.db.from("dishes").update({ image_alt: imageAlt }).eq("id", dish.id).eq("account_id", session.account.id));
      refresh();
      return "Description saved.";
    }
    const extension = TYPES[file.type];
    if (!extension) throw new AdminError("Please use a JPEG, PNG or WebP photo.");
    if (file.size > MAX_BYTES) throw new AdminError("This photo is too large. Please choose one under 2 MB.");

    const path = `${session.account.id}/${dish.id}/${randomBytes(6).toString("hex")}.${extension}`;
    const upload = await session.db.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (upload.error) {
      console.error("dish photo upload failed", upload.error.message);
      throw new AdminError("The photo could not be saved. Please try again.");
    }
    const saved = await session.db.from("dishes").update({ image_path: path, image_alt: imageAlt })
      .eq("id", dish.id).eq("account_id", session.account.id);
    if (saved.error) {
      await removeFile(session, path);
      check(saved);
    }
    refresh();
    return "Photo saved. Publish to show it to guests.";
  });
}

export async function removeDishPhoto(accountId: string, menuId: string, dishId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const dish = await ownDish(session, menuId, dishId);
    check(await session.db.from("dishes").update({ image_path: null }).eq("id", dish.id).eq("account_id", session.account.id));
    // The file stays: published versions may still show it (see removeFile).
    refresh();
    return "Photo removed. Publish to update the guest menu.";
  });
}

/**
 * A venue's logo, shown on its menus and menu list straight away (no publishing: it is a
 * venue detail, not part of a menu). Stored as <account>/<venue>/logo-<random>.<ext>,
 * so the same storage rules as dish photos apply. The previous logo file is removed.
 */
export async function uploadLogo(accountId: string, outletId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outlet = session.account.outlets.find(o => o.id === outletId);
    if (!outlet) throw new AdminError("This venue no longer exists. Please reload the page.");
    const file = form.get("photo");
    if (!(file instanceof Blob) || file.size === 0) throw new AdminError("Please choose a logo.");
    const extension = TYPES[file.type];
    if (!extension) throw new AdminError("Please use a JPEG, PNG or WebP image.");
    if (file.size > MAX_BYTES) throw new AdminError("This image is too large. Please choose one under 2 MB.");
    const path = `${session.account.id}/${outlet.id}/logo-${randomBytes(6).toString("hex")}.${extension}`;
    const upload = await session.db.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (upload.error) {
      console.error("logo upload failed", upload.error.message);
      throw new AdminError("The logo could not be saved. Please try again.");
    }
    const saved = await session.db.from("outlets").update({ logo_path: path }).eq("id", outlet.id).eq("account_id", session.account.id);
    if (saved.error) {
      await removeFile(session, path);
      check(saved);
    }
    if (outlet.logo_path) await removeFile(session, outlet.logo_path);
    invalidateOutlets([outlet.slug]);
    refresh();
    return "Logo saved. Guests see it now.";
  });
}

export async function removeLogo(accountId: string, outletId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outlet = session.account.outlets.find(o => o.id === outletId);
    if (!outlet) throw new AdminError("This venue no longer exists. Please reload the page.");
    check(await session.db.from("outlets").update({ logo_path: null }).eq("id", outlet.id).eq("account_id", session.account.id));
    if (outlet.logo_path) await removeFile(session, outlet.logo_path);
    invalidateOutlets([outlet.slug]);
    refresh();
    return "Logo removed.";
  });
}
