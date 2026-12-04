import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Field, Notice } from "../../../../components/admin/shell";
import { createOutlet, updateAccount, updateOutlet } from "../../../../lib/admin/account-actions";
import { requireAccount } from "../../../../lib/admin/auth";

export const metadata: Metadata = { title: "Settings" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ created?: string }>;

export default async function SettingsPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { created }] = await Promise.all([params, searchParams]);
  const { db, user, account } = await requireAccount(accountId);
  const plans = user.isStaff ? await db.from("plans").select("id, name, is_active").order("sort_order") : null;
  if (plans?.error) throw new Error(`Could not load plans: ${plans.error.message}`);

  return <>
    {created === "partial" && <Notice><p>The customer was created, but a later step failed (often the invitation email). Check the details below and the Team tab.</p></Notice>}
    {account.outlets.map(outlet => <section key={outlet.id} className="admin-card" aria-label={outlet.name}>
      <h2>{outlet.name}</h2>
      <ActionForm action={updateOutlet.bind(null, account.id, outlet.id)}>
        <Field label="Venue name"><input name="name" defaultValue={outlet.name} required maxLength={120} /></Field>
        <Field label="Tagline" hint="A short line under the name on the menu list"><input name="tagline" defaultValue={outlet.tagline} maxLength={160} /></Field>
        <Field label="Google review link" hint="Guests see a 'Share on Google' button after leaving feedback. In Google Business Profile, choose 'Ask for reviews' and paste the link here.">
          <input name="google_review_url" type="url" inputMode="url" defaultValue={outlet.google_review_url ?? ""} placeholder="https://g.page/r/…" />
        </Field>
        <Field label="Web address" hint={user.isStaff ? "Changing it breaks links people saved. Printed QR codes keep working." : "Ask the GRWSURE team to change it."}>
          <input name="slug" defaultValue={outlet.slug} readOnly={!user.isStaff} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" />
        </Field>
        <Submit>Save venue</Submit>
      </ActionForm>
    </section>)}

    {user.isStaff && plans && <>
      <section className="admin-card" aria-labelledby="account-heading">
        <h2 id="account-heading">Account (staff only)</h2>
        <ActionForm action={updateAccount.bind(null, account.id)}>
          <Field label="Name"><input name="name" defaultValue={account.name} required maxLength={120} /></Field>
          <div className="admin-grid three">
            <Field label="Type"><select name="kind" defaultValue={account.kind}><option value="restaurant">Restaurant</option><option value="hotel">Hotel</option></select></Field>
            <Field label="Plan"><select name="plan" defaultValue={account.plan?.id}>{plans.data.map(p => <option key={p.id} value={p.id}>{p.name}{p.is_active ? "" : " (not offered)"}</option>)}</select></Field>
            <Field label="Status"><select name="status" defaultValue={account.status}>
              <option value="trial">Trial</option><option value="active">Active</option><option value="suspended">Suspended</option>
            </select></Field>
          </div>
          <p className="admin-muted">Suspended accounts keep their menus online but lose feedback, the guest list and the report.</p>
          <Submit>Save account</Submit>
        </ActionForm>
      </section>
      <section className="admin-card" aria-labelledby="venue-heading">
        <h2 id="venue-heading">Add a venue (staff only)</h2>
        <p className="admin-muted">For hotels with more than one restaurant. Each venue gets its own web address, a first menu and a QR code.</p>
        <ActionForm action={createOutlet.bind(null, account.id)} resetOnSuccess>
          <div className="admin-grid two">
            <Field label="Venue name"><input name="name" required maxLength={120} /></Field>
            <Field label="Web address" hint="Blank: made from the name"><input name="slug" maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" /></Field>
          </div>
          <Submit pendingText="Adding…">Add venue</Submit>
        </ActionForm>
      </section>
    </>}
  </>;
}
