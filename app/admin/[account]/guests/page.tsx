import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { deleteGuest, unsubscribeGuest } from "../../../../lib/admin/guest-actions";

export const metadata: Metadata = { title: "Guest list" };

type Params = Promise<{ account: string }>;

const day = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value));

export default async function GuestsPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, user, account } = await requireAccount(accountId);
  if (!planAllows(account, "guest_list") && !user.isStaff) {
    return <Notice><p>The opt-in guest list is part of the Standard and Premium plans. Ask the GRWSURE team to change your plan.</p></Notice>;
  }
  const { data: guests, error } = await db.from("guest_contacts")
    .select("id, name, phone, consented_at, unsubscribed_at").eq("account_id", account.id).order("consented_at", { ascending: false }).limit(1000);
  if (error) throw new Error(`Could not load the guest list: ${error.message}`);
  const reachable = guests.filter(g => !g.unsubscribed_at).length;

  return <>
    <div className="admin-stat">
      <div><strong>{reachable}</strong><span>guests you may contact</span></div>
      <div><strong>{guests.length - reachable}</strong><span>asked not to be contacted</span></div>
    </div>
    <Notice><p>Every guest here ticked a box agreeing to hear from {account.name}, and their consent is on record. Only contact people marked "may contact", and remove anyone who asks.</p></Notice>
    {guests.length > 0 && <p className="admin-actions"><a className="admin-button secondary" href={`/admin/${account.id}/guests/export/`} download>Download spreadsheet (CSV)</a></p>}
    {guests.length === 0 && <p className="admin-empty">No guests yet. Guests can leave their number when they give feedback.</p>}
    <ul className="admin-list">
      {guests.map(g => <li key={g.id} className="admin-card">
        <div className="admin-row">
          <span className="grow"><strong>{g.name || "No name given"}</strong><br /><a href={`tel:${g.phone}`}>{g.phone}</a></span>
          {g.unsubscribed_at ? <Pill tone="off">Do not contact</Pill> : <Pill tone="live">May contact</Pill>}
        </div>
        <p className="admin-muted" style={{ margin: "6px 0" }}>Agreed {day(g.consented_at)}{g.unsubscribed_at && ` · opted out ${day(g.unsubscribed_at)}`}</p>
        <div className="admin-actions">
          {!g.unsubscribed_at && <ActionForm action={unsubscribeGuest.bind(null, account.id, g.id)} className="admin-inline">
            <Submit className="admin-button secondary small" pendingText="…">Mark do not contact</Submit>
          </ActionForm>}
          <ActionForm action={deleteGuest.bind(null, account.id, g.id)} className="admin-inline" confirm={`Delete ${g.name || g.phone} completely? Use this when a guest asks to be forgotten.`}>
            <Submit className="admin-button danger small" pendingText="Deleting…">Delete</Submit>
          </ActionForm>
        </div>
      </li>)}
    </ul>
  </>;
}
