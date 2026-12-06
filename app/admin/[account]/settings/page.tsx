import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { NotificationSettings } from "../../../../components/admin/order-alerts";
import { Field, Notice } from "../../../../components/admin/shell";
import { PhotoField } from "../../../../components/admin/photo-field";
import { createOutlet, deleteAccount, updateAccount, updateOutlet } from "../../../../lib/admin/account-actions";
import { requireAccount } from "../../../../lib/admin/auth";
import { removeLogo, uploadLogo } from "../../../../lib/admin/photo-actions";
import { photoUrl } from "../../../../lib/guest-menu.mjs";
import { photoBase } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ created?: string }>;

export default async function SettingsPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { created }] = await Promise.all([params, searchParams]);
  const { db, user, account } = await requireAccount(accountId);
  const plans = user.isStaff ? await db.from("plans").select("id, name, is_active").order("sort_order") : null;
  if (plans?.error) throw new Error(`Could not load plans: ${plans.error.message}`);
  const photos = photoBase();

  return <>
    {created === "partial" && <Notice><p>The customer was created, but a later step failed (often the invitation email). Check the details below and the Team tab.</p></Notice>}
    <NotificationSettings />
    {account.outlets.map(outlet => <section key={outlet.id} className="admin-card" aria-label={outlet.name}>
      <h2>{outlet.name}</h2>
      <ActionForm action={updateOutlet.bind(null, account.id, outlet.id)}>
        <Field label="Venue name"><input name="name" defaultValue={outlet.name} required maxLength={120} /></Field>
        <Field label="Tagline" hint="A short line under the name on the menu list"><input name="tagline" defaultValue={outlet.tagline} maxLength={160} /></Field>
        <Field label="Price note" hint='Shown above the dishes, for example "Prices exclude 5% GST" or "Prices include all taxes. Service charge 10%."'>
          <input name="price_note" defaultValue={outlet.price_note} maxLength={200} />
        </Field>
        <Field label="Google review link" hint="Guests see a 'Share on Google' button after leaving feedback. In Google Business Profile, choose 'Ask for reviews' and paste the link here.">
          <input name="google_review_url" type="url" inputMode="url" defaultValue={outlet.google_review_url ?? ""} placeholder="https://g.page/r/…" />
        </Field>
        <Field label="Web address" hint={user.isStaff ? "Changing it breaks links people saved. Printed QR codes keep working." : "Ask the GRWSURE team to change it."}>
          <input name="slug" defaultValue={outlet.slug} readOnly={!user.isStaff} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" />
        </Field>
        <Submit>Save venue</Submit>
      </ActionForm>
      <h3 style={{ margin: "18px 0 6px" }}>Logo</h3>
      <PhotoField logo action={uploadLogo.bind(null, account.id, outlet.id)} dishName={outlet.name}
        currentUrl={photoUrl(outlet.logo_path, photos)} currentAlt={`${outlet.name} logo`} />
      {outlet.logo_path && <ActionForm action={removeLogo.bind(null, account.id, outlet.id)} className="admin-inline" confirm={`Remove the logo of ${outlet.name}?`}>
        <Submit className="admin-button secondary small" pendingText="Removing…">Remove logo</Submit>
      </ActionForm>}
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
              <option value="cancelled">Cancelled (offline)</option>
            </select></Field>
          </div>
          <p className="admin-muted">Suspended: menus stay online, without feedback, the guest list and the report. Cancelled: guests see "Menu not available"; everything is kept, so the customer can come back.</p>
          <div className="admin-grid two">
            <Field label="Paid until" hint="The last day their payment covers. Blank: not tracked."><input type="date" name="paid_until" defaultValue={account.paid_until ?? ""} /></Field>
            <Field label="Billing note" hint="For the GRWSURE team only, for example: Annual, paid by UPI on 5 Dec."><input name="billing_note" defaultValue={account.billing_note} maxLength={500} /></Field>
          </div>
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
      {!account.outlets.some(o => o.is_demo) && <section className="admin-card admin-danger" aria-labelledby="delete-heading">
        <h2 id="delete-heading">Delete this customer (staff only)</h2>
        {account.status !== "cancelled"
          ? <p className="admin-muted">To delete a customer, first set the status to Cancelled and save. Cancelling alone takes them offline and keeps everything.</p>
          : <>
            <p className="admin-muted">Deletes the account, its venues, menus, QR codes, feedback, guest list and photos for good. Printed QR codes stop working. This can't be undone.</p>
            <ActionForm action={deleteAccount.bind(null, account.id)} confirm={`Delete ${account.name} and all its data for good?`}>
              <Field label={`Type "${account.name}" to confirm`}><input name="confirm_name" required autoComplete="off" /></Field>
              <Submit className="admin-button danger" pendingText="Deleting…">Delete for good</Submit>
            </ActionForm>
          </>}
      </section>}
    </>}
  </>;
}
