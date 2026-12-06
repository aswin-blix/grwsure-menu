import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Field, Pill } from "../../../../components/admin/shell";
import { addMemberWithPassword, inviteMember, removeMember, sendReset, setTemporaryPassword } from "../../../../lib/admin/account-actions";
import { requireAccount } from "../../../../lib/admin/auth";
import { serviceClient } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Team" };

type Params = Promise<{ account: string }>;

export default async function TeamPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, user, account } = await requireAccount(accountId);
  if (!user.isStaff) notFound();
  const { data: members, error } = await db.from("memberships").select("user_id, role, created_at").eq("account_id", account.id).order("created_at");
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  // Email addresses live in Supabase Auth; only the server (secret key) can read them.
  const admin = serviceClient();
  const people = await Promise.all(members.map(async m => {
    const { data } = await admin.auth.admin.getUserById(m.user_id);
    return { ...m, email: data.user?.email ?? "(unknown)", joined: Boolean(data.user?.last_sign_in_at) };
  }));

  return <>
    <section className="admin-card" aria-labelledby="team-heading">
      <h2 id="team-heading">Who can manage {account.name}</h2>
      {people.length === 0 ? <p className="admin-muted">Nobody yet. Add the owner below.</p> : <ul className="admin-list">
        {people.map(p => <li key={p.user_id} className="admin-row" style={{ borderTop: "1px solid #eee8da", paddingTop: 10 }}>
          <span className="grow"><strong>{p.email}</strong><br /><span className="admin-muted">{p.role === "owner" ? "Owner" : "Manager"}</span></span>
          {p.joined ? <Pill tone="live">Signed in before</Pill> : <Pill tone="warn">Not signed in yet</Pill>}
          <ActionForm action={setTemporaryPassword.bind(null, account.id, p.user_id, p.email)} className="admin-inline" quiet={false}
            confirm={`Give ${p.email} a new temporary password? Their current password stops working.`}>
            <Submit className="admin-button secondary small" pendingText="Making one…">New temporary password</Submit>
          </ActionForm>
          <ActionForm action={sendReset.bind(null, account.id, p.email)} className="admin-inline" quiet={false}>
            <Submit className="admin-button secondary small" pendingText="Sending…">Email a password link</Submit>
          </ActionForm>
          <ActionForm action={removeMember.bind(null, account.id, p.user_id)} className="admin-inline" confirm={`Remove ${p.email}'s access to ${account.name}?`}>
            <Submit className="admin-button danger small" pendingText="Removing…">Remove</Submit>
          </ActionForm>
        </li>)}
      </ul>}
    </section>
    <section className="admin-card" aria-labelledby="add-heading">
      <h2 id="add-heading">Add someone with a temporary password</h2>
      <p className="admin-muted">No email is sent. You get a temporary password to give them by phone or message; they choose their own when they first sign in. They see only this restaurant (and any others they are added to), including its new-order notifications.</p>
      <ActionForm action={addMemberWithPassword.bind(null, account.id)} resetOnSuccess>
        <div className="admin-grid two">
          <Field label="Email"><input name="email" type="email" required autoComplete="off" /></Field>
          <Field label="Role"><select name="role" defaultValue="manager"><option value="owner">Owner</option><option value="manager">Manager</option></select></Field>
        </div>
        <Submit pendingText="Creating…">Create login</Submit>
      </ActionForm>
    </section>
    <section className="admin-card" aria-labelledby="invite-heading">
      <h2 id="invite-heading">Invite by email</h2>
      <p className="admin-muted">They get an email with a link to choose a password. Works once email sending is set up for the admin. Owners and managers can do the same things today; the role is for your records.</p>
      <ActionForm action={inviteMember.bind(null, account.id)} resetOnSuccess>
        <div className="admin-grid two">
          <Field label="Email"><input name="email" type="email" required autoComplete="off" /></Field>
          <Field label="Role"><select name="role" defaultValue="owner"><option value="owner">Owner</option><option value="manager">Manager</option></select></Field>
        </div>
        <Submit pendingText="Sending…">Send invitation</Submit>
      </ActionForm>
    </section>
  </>;
}
