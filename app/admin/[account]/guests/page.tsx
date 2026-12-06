import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { deleteGuest, unsubscribeGuest } from "../../../../lib/admin/guest-actions";
import { loadGuests } from "../../../../lib/admin/guests";
import { GUEST_SEGMENTS, inSegment, segmentFrom, type GuestSegment } from "../../../../lib/admin-fields.mjs";
import { formatPrice } from "../../../../lib/guest-menu.mjs";

export const metadata: Metadata = { title: "Guest list" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ show?: string }>;

const day = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value));

export default async function GuestsPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { show }] = await Promise.all([params, searchParams]);
  const segment = segmentFrom(show);
  const { db, user, account } = await requireAccount(accountId);
  if (!planAllows(account, "guest_list") && !user.isStaff) {
    return <Notice><p>The opt-in guest list is part of the Standard and Premium plans. Ask the GRWSURE team to change your plan.</p></Notice>;
  }
  const { guests: everyone, error } = await loadGuests(db, account.id);
  if (error) throw new Error(`Could not load the guest list: ${error}`);
  const reachable = everyone.filter(g => !g.unsubscribed_at).length;
  const now = Date.now();
  const guests = everyone.filter(g => inSegment(g, segment, now));
  const price = (amount: number) => formatPrice(amount, account.outlets[0]?.currency ?? "INR");
  const base = `/admin/${account.id}/guests/`;
  const withShow = (path: string, s: GuestSegment) => s === "all" ? path : `${path}?show=${s}`;

  return <>
    <div className="admin-stat">
      <div><strong>{reachable}</strong><span>guests you may contact</span></div>
      <div><strong>{guests.length - reachable}</strong><span>asked not to be contacted</span></div>
    </div>
    <Notice><p>Every guest here ticked a box agreeing to hear from {account.name}, and their consent is on record. Only contact people marked "may contact", and remove anyone who asks. Orders are counted from those placed with the guest's number.</p></Notice>
    <nav className="admin-filters" aria-label="Groups of guests">
      {(Object.keys(GUEST_SEGMENTS) as GuestSegment[]).map(s => <a key={s} href={withShow(base, s)} aria-current={s === segment ? "true" : undefined}
        title={GUEST_SEGMENTS[s].hint || undefined}>{GUEST_SEGMENTS[s].label}</a>)}
    </nav>
    {segment !== "all" && <p className="admin-muted">{guests.length} {guests.length === 1 ? "guest" : "guests"} you may contact: {GUEST_SEGMENTS[segment].hint}.</p>}
    {guests.length > 0 && <p className="admin-actions"><a className="admin-button secondary" href={withShow(`${base}export/`, segment)} download>Download {segment === "all" ? "spreadsheet" : "this group"} (CSV)</a></p>}
    {everyone.length === 0 && <p className="admin-empty">No guests yet. Guests can join your offers list when they order or give feedback.</p>}
    {everyone.length > 0 && guests.length === 0 && <p className="admin-empty">No guests in this group yet.</p>}
    <ul className="admin-list">
      {guests.map(g => <li key={g.id} className="admin-card">
        <div className="admin-row">
          <span className="grow"><strong>{g.name || "No name given"}</strong><br /><a href={`tel:${g.phone}`}>{g.phone}</a></span>
          {g.unsubscribed_at ? <Pill tone="off">Do not contact</Pill> : <Pill tone="live">May contact</Pill>}
        </div>
        <p className="admin-guest-stats">
          {g.orders > 0
            ? <><span><strong>{g.orders}</strong> {g.orders === 1 ? "order" : "orders"}</span><span><strong>{price(g.spent)}</strong> spent</span>
                {g.last_order_at && <span>last {day(g.last_order_at)}</span>}{g.favourite && <span>favourite: {g.favourite}</span>}</>
            : <span>No orders with this number yet</span>}
        </p>
        <p className="admin-muted" style={{ margin: "6px 0" }}>Joined from {g.source === "order" ? "an order" : "feedback"}, agreed {day(g.consented_at)}{g.unsubscribed_at && ` · opted out ${day(g.unsubscribed_at)}`}</p>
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
