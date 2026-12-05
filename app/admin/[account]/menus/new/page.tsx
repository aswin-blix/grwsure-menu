import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../../components/admin/action-form";
import { Field } from "../../../../../components/admin/shell";
import { requireAccount } from "../../../../../lib/admin/auth";
import { createMenu } from "../../../../../lib/admin/menu-actions";

export const metadata: Metadata = { title: "New menu" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ outlet?: string }>;

export default async function NewMenuPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { outlet }] = await Promise.all([params, searchParams]);
  const { account } = await requireAccount(accountId);
  const chosen = account.outlets.find(o => o.id === outlet) ?? account.outlets[0];
  if (!chosen) return <p className="admin-empty">Add a venue first (Settings).</p>;
  return <>
    <p className="admin-crumb"><Link href={`/admin/${account.id}/`}>← All menus</Link></p>
    <h2 style={{ fontSize: 30 }}>New menu</h2>
    <div className="admin-card">
      <ActionForm action={createMenu.bind(null, account.id)}>
        {account.outlets.length > 1
          ? <Field label="Venue"><select name="outlet" defaultValue={chosen.id}>{account.outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
          : <input type="hidden" name="outlet" value={chosen.id} />}
        <Field label="Menu name" hint="For example: Lunch, Christmas Eve buffet, Diwali specials"><input name="title" required maxLength={120} /></Field>
        <fieldset className="admin-choice">
          <legend>What kind of menu is it?</legend>
          <label><input type="radio" name="kind" value="standard" />
            <span><strong>Everyday menu</strong>Dishes with their own prices, today's special and an offer.</span></label>
          <label><input type="radio" name="kind" value="event" defaultChecked />
            <span><strong>Event or festival menu</strong>A set menu for one occasion, such as a buffet with a price per person.</span></label>
        </fieldset>
        <Field label="Look" hint="The colours and decoration guests see. You can change it later."><select name="theme" defaultValue="classic">
          <option value="classic">Classic</option><option value="christmas">Christmas</option>
          <option value="indian">Indian special</option><option value="diwali">Diwali</option>
        </select></Field>
        <details className="admin-subsection">
          <summary>More options: dates and web address</summary>
          <p className="admin-muted">All optional. You can set these later under Menu details.</p>
          <div className="admin-grid two">
            <Field label="Shown from" hint="Before this day the menu stays off the venue's list."><input type="date" name="starts_on" /></Field>
            <Field label="Shown until" hint="After this day it leaves the list."><input type="date" name="ends_on" /></Field>
          </div>
          <Field label="Web address" hint={`Made from the name if blank: /${chosen.slug}/your-menu-name/`}>
            <input name="slug" maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" />
          </Field>
        </details>
        <p className="admin-muted">Next you'll add the categories and dishes. Guests see nothing until you publish.</p>
        <Submit pendingText="Creating…">Create menu</Submit>
      </ActionForm>
    </div>
  </>;
}
