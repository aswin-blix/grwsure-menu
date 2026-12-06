import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../components/admin/action-form";
import { AdminShell, Field } from "../../../components/admin/shell";
import { requireUser } from "../../../lib/admin/auth";
import { setPassword } from "../../../lib/admin/session-actions";

export const metadata: Metadata = { title: "Choose a password" };

export default function PasswordPage() {
  return <AdminShell><PasswordForm /></AdminShell>;
}

async function PasswordForm() {
  const { user } = await requireUser({ choosingPassword: true });
  return <div className="admin-login">
    <h1>Choose your password</h1>
    <p className="admin-lede">{user.mustChangePassword ? "You signed in with a temporary password. Choose your own to continue. " : ""}For {user.email}. Use at least 10 characters, with letters and at least one number.</p>
    <div className="admin-card">
      <ActionForm action={setPassword}>
        {/* Lets password managers save the new password against the right account. */}
        <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
        <Field label="New password"><input name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <Field label="Type it again"><input name="confirm" type="password" autoComplete="new-password" minLength={10} required /></Field>
        <Submit>Save password</Submit>
      </ActionForm>
    </div>
  </div>;
}
