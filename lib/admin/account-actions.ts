"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { slugify } from "../admin-fields.mjs";
import type { Database } from "../supabase/database.types";
import { serviceClient } from "../supabase/server";
import { AdminError, authoriseAccount, authoriseStaff, isUuid } from "./auth";
import { attempt, check, id, oneOf, slug, text, type ActionState } from "./form";
import { invalidateOutlets } from "./invalidate";
import { insertQr } from "./qr";

const KINDS = ["restaurant", "hotel"] as const;
const STATUSES = ["trial", "active", "suspended"] as const;
const ROLES = ["owner", "manager"] as const;

function reviewUrl(form: FormData): string | null {
  const value = text(form, "google_review_url", { max: 500, label: "the Google review link" });
  if (!value) return null;
  let url: URL;
  try { url = new URL(value); } catch { throw new AdminError("Please paste the full Google review link, starting with https://"); }
  if (url.protocol !== "https:") throw new AdminError("The Google review link must start with https://");
  return url.toString();
}

/**
 * Invites (or re-links) a login for an account. New addresses get an invitation email;
 * an address that already has a login is simply given access.
 */
async function addMember(accountId: string, email: string, role: (typeof ROLES)[number]) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminError("Please enter a valid email address.");
  const admin = serviceClient();
  let userId = (await admin.rpc("user_id_by_email", { p_email: email })).data as string | null;
  let invited = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
    if (error || !data.user) {
      console.error("invite failed", error?.status, error?.message);
      throw new AdminError(error?.status === 429
        ? "The email limit was reached. Please try again in an hour, or set up the email provider (see AI-HANDOFF.md)."
        : "The invitation could not be sent. Please check the address and try again.");
    }
    userId = data.user.id;
    invited = true;
  }
  const { error } = await admin.from("memberships").upsert({ account_id: accountId, user_id: userId, role }, { onConflict: "account_id,user_id" });
  if (error) check({ error });
  return invited;
}

// ---- Staff: customers ---------------------------------------------------------

export async function createAccount(_state: ActionState, form: FormData): Promise<ActionState> {
  let accountId = "";
  const result = await attempt(async () => {
    const { db } = await authoriseStaff();
    const name = text(form, "name", { required: true, label: "the restaurant or hotel name", max: 120 });
    const kind = oneOf(form, "kind", KINDS, "restaurant or hotel");
    const planId = id(form, "plan");
    const venue = text(form, "outlet_name", { max: 120 }) || name;
    const address = slug(text(form, "slug", { max: 60 }) || slugify(venue));
    const ownerEmail = text(form, "owner_email", { max: 200 }).toLowerCase();

    const taken = check(await db.from("outlets").select("id").eq("slug", address).maybeSingle()).data;
    if (taken) throw new AdminError(`The web address "${address}" is taken. Please choose another.`);

    const account = check(await db.from("accounts").insert({ name, kind, plan_id: planId, status: "trial" }).select("id").single()).data;
    accountId = account.id;
    const outlet = check(await db.from("outlets").insert({ account_id: account.id, slug: address, name: venue }).select("id").single()).data;
    // A first draft menu and its QR code, so the owner can start adding dishes straight away.
    const menu = check(await db.from("menus").insert({ account_id: account.id, outlet_id: outlet.id, slug: "menu", title: "Menu" }).select("id").single()).data;
    await insertQr(db, account.id, outlet.id, menu.id, "Menu");
    if (ownerEmail) await addMember(account.id, ownerEmail, "owner");
  });
  if (result?.error) {
    // Keep what was created; staff can finish it from the account page.
    if (accountId) redirect(`/admin/${accountId}/settings/?created=partial`);
    return result;
  }
  redirect(`/admin/${accountId}/`);
}

export async function updateAccount(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await authoriseStaff();
    const session = await authoriseAccount(accountId);
    check(await db.from("accounts").update({
      name: text(form, "name", { required: true, label: "the name", max: 120 }),
      kind: oneOf(form, "kind", KINDS, "restaurant or hotel"),
      status: oneOf(form, "status", STATUSES, "a status"),
      plan_id: id(form, "plan"),
    }).eq("id", session.account.id));
    // Plan and status decide whether guests see feedback.
    invalidateOutlets(session.account.outlets.map(o => o.slug));
  });
}

export async function createOutlet(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await authoriseStaff();
    const session = await authoriseAccount(accountId);
    const name = text(form, "name", { required: true, label: "the venue name", max: 120 });
    const address = slug(text(form, "slug", { max: 60 }) || slugify(name));
    const outlet = check(await db.from("outlets").insert({ account_id: session.account.id, slug: address, name }).select("id").single()).data;
    const menu = check(await db.from("menus").insert({ account_id: session.account.id, outlet_id: outlet.id, slug: "menu", title: "Menu" }).select("id").single()).data;
    await insertQr(db, session.account.id, outlet.id, menu.id, "Menu");
    refresh();
    return `Added ${name} at /${address}/.`;
  });
}

export async function updateOutlet(accountId: string, outletId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const session = await authoriseAccount(accountId);
    const outlet = session.account.outlets.find(o => o.id === outletId);
    if (!outlet) throw new AdminError("This venue no longer exists. Please reload the page.");
    const changes: Database["public"]["Tables"]["outlets"]["Update"] = {
      name: text(form, "name", { required: true, label: "the venue name", max: 120 }),
      tagline: text(form, "tagline", { max: 160, label: "the tagline" }),
      google_review_url: reviewUrl(form),
    };
    const newSlug = text(form, "slug", { max: 60 });
    if (session.user.isStaff && newSlug && newSlug !== outlet.slug) changes.slug = slug(newSlug);
    check(await session.db.from("outlets").update(changes).eq("id", outlet.id).eq("account_id", session.account.id));
    invalidateOutlets(changes.slug ? [outlet.slug, changes.slug] : [outlet.slug]);
    return changes.slug ? `Saved. The venue's address is now /${changes.slug}/. Printed QR codes keep working.` : "Saved.";
  });
}

// ---- Staff: team --------------------------------------------------------------

export async function inviteMember(accountId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    await authoriseStaff();
    const session = await authoriseAccount(accountId);
    const email = text(form, "email", { required: true, label: "an email address", max: 200 }).toLowerCase();
    const role = oneOf(form, "role", ROLES, "a role");
    const invited = await addMember(session.account.id, email, role);
    refresh();
    return invited ? `Invitation sent to ${email}. The link works for one hour.` : `${email} already had a login and can now manage this account.`;
  });
}

export async function removeMember(accountId: string, userId: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await authoriseStaff();
    if (!isUuid(userId)) throw new AdminError("This person could not be found.");
    check(await db.from("memberships").delete().eq("account_id", accountId).eq("user_id", userId));
    refresh();
    return "Access removed.";
  });
}

export async function sendReset(accountId: string, email: string, _state: ActionState, _form: FormData): Promise<ActionState> {
  return attempt(async () => {
    await authoriseStaff();
    await authoriseAccount(accountId);
    const { error } = await serviceClient().auth.resetPasswordForEmail(email);
    if (error) {
      console.error("reset email failed", error.status, error.message);
      throw new AdminError(error.status === 429 ? "The email limit was reached. Please try again later." : "The email could not be sent.");
    }
    return `Password link sent to ${email}.`;
  });
}
