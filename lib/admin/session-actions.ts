"use server";
import { redirect } from "next/navigation";
import { sessionClient } from "../supabase/session";
import { strongEnough } from "../admin-fields.mjs";
import { serviceClient } from "../supabase/server";
import { attempt, text, type ActionState } from "./form";
import { AdminError } from "./auth";
import { forgetThisBrowser } from "../push";

export async function signIn(_state: ActionState, form: FormData): Promise<ActionState> {
  const result = await attempt(async () => {
    const email = text(form, "email", { required: true, label: "your email", max: 200 });
    const password = String(form.get("password") ?? "");
    if (!password) throw new AdminError("Please enter your password.");
    const db = await sessionClient();
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      // Same words for an unknown email and a wrong password.
      throw new AdminError(error.status === 429
        ? "Too many attempts. Please wait a few minutes and try again."
        : "That email and password don't match. Please try again.");
    }
  });
  if (result?.error) return result;
  redirect("/admin/");
}

export async function signOut(): Promise<void> {
  const db = await sessionClient();
  const { data } = await db.auth.getClaims();
  if (data?.claims?.sub) await forgetThisBrowser(data.claims.sub).catch(() => {});
  await db.auth.signOut();
  redirect("/admin/login/");
}

export async function requestPasswordReset(_state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const email = text(form, "email", { required: true, label: "your email", max: 200 });
    const db = await sessionClient();
    const { error } = await db.auth.resetPasswordForEmail(email);
    if (error && error.status === 429) throw new AdminError("Too many requests. Please wait a few minutes and try again.");
    if (error) console.error("password reset email failed", error.status, error.message);
    // Never say whether the address has an account.
    return "If that email has an admin login, a reset link is on its way. It works for one hour.";
  });
}

export async function setPassword(_state: ActionState, form: FormData): Promise<ActionState> {
  const result = await attempt(async () => {
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    if (!strongEnough(password)) {
      throw new AdminError("Please use at least 10 characters, with letters and at least one number.");
    }
    if (password !== confirm) throw new AdminError("The two passwords don't match.");
    const db = await sessionClient();
    const { data } = await db.auth.getClaims();
    if (!data?.claims) throw new AdminError("Your link has expired. Please ask for a new one.");
    const { error } = await db.auth.updateUser({ password });
    if (error) {
      throw new AdminError(error.code === "same_password"
        ? "Please choose a password different from your current one."
        : error.code === "weak_password" ? "Please choose a stronger password." : "Your password could not be saved. Please try again.");
    }
    // A temporary password from staff has now been replaced: lift the requirement, and renew
    // the session so its token no longer carries it.
    const meta = data.claims.app_metadata as { must_change_password?: boolean } | undefined;
    if (meta?.must_change_password) {
      const cleared = await serviceClient().auth.admin.updateUserById(data.claims.sub, { app_metadata: { must_change_password: false } });
      if (cleared.error) throw new AdminError("Your password is saved, but please sign in again.");
      await db.auth.refreshSession();
    }
  });
  if (result?.error) return result;
  redirect("/admin/?password=saved");
}
