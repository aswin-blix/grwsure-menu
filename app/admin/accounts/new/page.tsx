import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { AdminShell, Field } from "../../../../components/admin/shell";
import { createAccount } from "../../../../lib/admin/account-actions";
import { requireStaff } from "../../../../lib/admin/auth";

export const metadata: Metadata = { title: "Add a customer" };

export default function NewAccountPage() {
  return <AdminShell><NewAccount /></AdminShell>;
}

async function NewAccount() {
  const { db } = await requireStaff();
  const { data: plans, error } = await db.from("plans").select("id, name, monthly_price, is_active, is_featured").order("sort_order");
  if (error) throw new Error(`Could not load plans: ${error.message}`);
  const preselected = plans.find(p => p.is_active && p.is_featured) ?? plans.find(p => p.is_active);
  return <>
    <p className="admin-crumb"><Link href="/admin/">← Customers</Link></p>
    <h1>Add a customer</h1>
    <p className="admin-lede">Creates the account, its first venue with an empty menu and a QR code, and invites the owner by email.</p>
    <div className="admin-card">
      <ActionForm action={createAccount}>
        <Field label="Restaurant or hotel name"><input name="name" required maxLength={120} /></Field>
        <div className="admin-grid two">
          <Field label="Type"><select name="kind" defaultValue="restaurant"><option value="restaurant">Restaurant</option><option value="hotel">Hotel</option></select></Field>
          <Field label="Plan"><select name="plan" defaultValue={preselected?.id}>{plans.map(p =>
            <option key={p.id} value={p.id}>{p.name} (₹{p.monthly_price}/month){p.is_active ? "" : " · not offered"}</option>)}</select></Field>
        </div>
        <Field label="First venue name" hint="Leave blank to use the name above. A hotel can add more venues later.">
          <input name="outlet_name" maxLength={120} />
        </Field>
        <Field label="Web address" hint="Lowercase letters, numbers and hyphens. Leave blank to make one from the venue name. It is printed in QR codes, so choose carefully.">
          <input name="slug" maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="kaveri-kitchen" autoCapitalize="off" />
        </Field>
        <Field label="Owner's email" hint="Optional. They get an email to choose a password.">
          <input name="owner_email" type="email" autoComplete="off" />
        </Field>
        <Submit pendingText="Creating…">Create customer</Submit>
      </ActionForm>
    </div>
  </>;
}
