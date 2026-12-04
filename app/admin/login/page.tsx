import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Submit } from "../../../components/admin/action-form";
import { Field, Notice } from "../../../components/admin/shell";
import { signIn } from "../../../lib/admin/session-actions";

export const metadata: Metadata = { title: "Sign in" };

type Search = Promise<{ error?: string }>;

export default function LoginPage({ searchParams }: { searchParams: Search }) {
  return <main className="admin-main admin-login" id="main">
    <p className="admin-crumb">GRWSURE</p>
    <h1>Sign in to your menu admin</h1>
    <p className="admin-lede">For restaurant owners and the GRWSURE team. Accounts are by invitation.</p>
    <Suspense fallback={null}><LinkProblem searchParams={searchParams} /></Suspense>
    <div className="admin-card">
      <ActionForm action={signIn}>
        <Field label="Email"><input name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
        <Submit pendingText="Signing in…">Sign in</Submit>
      </ActionForm>
    </div>
    <p><Link href="/admin/forgot/">Forgot your password?</Link></p>
  </main>;
}

async function LinkProblem({ searchParams }: { searchParams: Search }) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return <Notice><p>That link has expired or was already used. Sign in, or ask for a new password link below.</p></Notice>;
}
