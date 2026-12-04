import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../components/admin/action-form";
import { Field } from "../../../components/admin/shell";
import { requestPasswordReset } from "../../../lib/admin/session-actions";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return <main className="admin-main admin-login" id="main">
    <p className="admin-crumb"><Link href="/admin/login/">← Sign in</Link></p>
    <h1>Reset your password</h1>
    <p className="admin-lede">Enter the email you sign in with. We'll send a link to choose a new password.</p>
    <div className="admin-card">
      <ActionForm action={requestPasswordReset}>
        <Field label="Email"><input name="email" type="email" autoComplete="username" required /></Field>
        <Submit pendingText="Sending…">Send the link</Submit>
      </ActionForm>
    </div>
  </main>;
}
