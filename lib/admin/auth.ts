import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { sessionClient } from "../supabase/session";

// The admin's data access layer. Every admin page and server action starts here, so the
// signed-in user is verified on the server each time (proxy.ts is only an early redirect).
// Results are per request (React cache), never stored across users.

export type AdminUser = {
  id: string;
  email: string;
  isStaff: boolean;
  /** Signed in with a temporary password from staff: must choose their own before anything else. */
  mustChangePassword: boolean;
  accounts: { id: string; name: string; role: string }[];
};

export type AdminPlan = {
  id: string; code: string; name: string;
  allows_feedback: boolean; allows_guest_list: boolean; allows_monthly_report: boolean; allows_ordering: boolean; allows_discounts: boolean;
};

export type AdminAccount = {
  id: string; name: string; kind: string; status: string; plan: AdminPlan | null;
  paid_until: string | null; billing_note: string;
  outlets: {
    id: string; slug: string; name: string; tagline: string; google_review_url: string | null; is_demo: boolean;
    currency: string; timezone: string; logo_path: string | null; price_note: string; ordering_paused: boolean;
  }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Thrown inside server actions; the message is safe to show to the signed-in user. */
export class AdminError extends Error {}

async function loadUser() {
  const db = await sessionClient();
  const { data } = await db.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const [staff, memberships] = await Promise.all([
    db.from("staff").select("user_id").eq("user_id", claims.sub).maybeSingle(),
    db.from("memberships").select("role, accounts!inner(id, name, deleted_at)").eq("user_id", claims.sub),
  ]);
  if (staff.error) throw new Error(`Could not check staff access: ${staff.error.message}`);
  if (memberships.error) throw new Error(`Could not load your restaurants: ${memberships.error.message}`);
  const user: AdminUser = {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    isStaff: Boolean(staff.data),
    // app_metadata is written only by the server, so a user can't clear this themselves.
    mustChangePassword: (claims.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password === true,
    accounts: memberships.data
      .filter(m => !m.accounts.deleted_at)
      .map(m => ({ id: m.accounts.id, name: m.accounts.name, role: m.role }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
  return { db, user };
}

const currentSession = cache(loadUser);

const PASSWORD_PAGE = "/admin/password/";

/**
 * For pages: the signed-in user and their database client, or a redirect to sign in. Someone
 * holding a temporary password is sent to choose their own first (the password page itself
 * passes `choosingPassword`).
 */
export async function requireUser({ choosingPassword = false } = {}) {
  const session = await currentSession();
  if (!session) redirect("/admin/login/");
  if (session.user.mustChangePassword && !choosingPassword) redirect(PASSWORD_PAGE);
  return session;
}

/** For pages: staff only; anyone else sees "not found". */
export async function requireStaff() {
  const session = await requireUser();
  if (!session.user.isStaff) notFound();
  return session;
}

async function loadAccount(accountId: string) {
  const session = await currentSession();
  if (!session) return null;
  if (!isUuid(accountId)) return { ...session, account: null };
  // Row-level security returns the account only to its members and to staff.
  const { data, error } = await session.db.from("accounts")
    .select("id, name, kind, status, paid_until, billing_note, plans(id, code, name, allows_feedback, allows_guest_list, allows_monthly_report, allows_ordering, allows_discounts), outlets(id, slug, name, tagline, google_review_url, is_demo, currency, timezone, logo_path, price_note, ordering_paused, deleted_at)")
    .eq("id", accountId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error(`Could not load the restaurant: ${error.message}`);
  if (!data) return { ...session, account: null };
  const account: AdminAccount = {
    id: data.id, name: data.name, kind: data.kind, status: data.status, plan: data.plans,
    paid_until: data.paid_until, billing_note: data.billing_note,
    outlets: data.outlets.filter(o => !o.deleted_at).sort((a, b) => a.name.localeCompare(b.name))
      .map(({ deleted_at: _deleted, ...outlet }) => outlet),
  };
  return { ...session, account };
}

const accountFor = cache(loadAccount);

/** For pages: an account the user may manage, or "not found" (which also hides that it exists). */
export async function requireAccount(accountId: string) {
  const session = await accountFor(accountId);
  if (!session) redirect("/admin/login/");
  if (session.user.mustChangePassword) redirect(PASSWORD_PAGE);
  if (!session.account) notFound();
  return { db: session.db, user: session.user, account: session.account };
}

/** For server actions: like requireAccount, but throws an AdminError the form can show. */
export async function authoriseAccount(accountId: unknown) {
  const session = await accountFor(String(accountId));
  if (!session) throw new AdminError("Your session has ended. Please sign in again.");
  if (session.user.mustChangePassword) throw new AdminError("Please choose your own password first.");
  if (!session.account) throw new AdminError("You don't have access to this restaurant.");
  return { db: session.db, user: session.user, account: session.account };
}

/** For server actions: any signed-in user. */
export async function authoriseUser() {
  const session = await currentSession();
  if (!session) throw new AdminError("Your session has ended. Please sign in again.");
  if (session.user.mustChangePassword) throw new AdminError("Please choose your own password first.");
  return session;
}

/** For server actions: staff only. */
export async function authoriseStaff() {
  const session = await currentSession();
  if (!session) throw new AdminError("Your session has ended. Please sign in again.");
  if (session.user.mustChangePassword) throw new AdminError("Please choose your own password first.");
  if (!session.user.isStaff) throw new AdminError("Only the GRWSURE team can do this.");
  return session;
}

/** Whether the account's plan includes a feature. Staff always see the data. */
export function planAllows(account: AdminAccount, feature: "feedback" | "guest_list" | "monthly_report" | "ordering" | "discounts") {
  if (account.status === "suspended" || account.status === "cancelled" || !account.plan) return false;
  return feature === "feedback" ? account.plan.allows_feedback
    : feature === "guest_list" ? account.plan.allows_guest_list
    : feature === "ordering" ? account.plan.allows_ordering
    : feature === "discounts" ? account.plan.allows_discounts
    : account.plan.allows_monthly_report;
}
