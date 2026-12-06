import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../components/admin/action-form";
import { AdminShell, Field, Notice, Pill } from "../../../components/admin/shell";
import { requireStaff } from "../../../lib/admin/auth";
import { createPlan, updatePlan } from "../../../lib/admin/plan-actions";

export const metadata: Metadata = { title: "Plans" };

export default function PlansPage() {
  return <AdminShell><Plans /></AdminShell>;
}

const list = (value: unknown) => Array.isArray(value) ? value.map(String).join("\n") : "";

async function Plans() {
  const { db } = await requireStaff();
  const { data: plans, error } = await db.from("plans").select("*").order("sort_order").order("name");
  if (error) throw new Error(`Could not load plans: ${error.message}`);
  return <>
    <p className="admin-crumb"><Link href="/admin/">← Customers</Link></p>
    <h1>Plans and prices</h1>
    <Notice><p>Prices are placeholders until GRWSURE confirms real pricing. Keep "Show as illustrative" ticked until then. Feature switches take effect for every customer on the plan straight away.</p></Notice>
    {plans.map(plan => <details key={plan.id} className="admin-card">
      <summary><h2 style={{ margin: 0, flex: 1 }}>{plan.name}</h2>
        {plan.is_active ? <Pill tone="live">offered</Pill> : <Pill tone="off">hidden</Pill>}
        {plan.is_placeholder && <Pill tone="warn">illustrative</Pill>}
      </summary>
      <ActionForm action={updatePlan.bind(null, plan.id)}>
        <p className="admin-muted">Code: {plan.code}</p>
        <div className="admin-grid two">
          <Field label="Name"><input name="name" defaultValue={plan.name} required /></Field>
          <Field label="Order on the page"><input name="sort_order" type="number" min={0} defaultValue={plan.sort_order} /></Field>
        </div>
        <Field label="Short description"><input name="description" defaultValue={plan.description} /></Field>
        <div className="admin-grid three">
          <Field label="Monthly price (₹)"><input name="monthly_price" inputMode="decimal" defaultValue={plan.monthly_price} required /></Field>
          <Field label="Setup fee (₹)"><input name="setup_fee" inputMode="decimal" defaultValue={plan.setup_fee} /></Field>
          <Field label="Months charged per year"><input name="annual_months_charged" type="number" min={1} max={12} defaultValue={plan.annual_months_charged} /></Field>
        </div>
        <Field label="Included (one per line)"><textarea name="features" defaultValue={list(plan.features)} rows={5} /></Field>
        <Field label="Not included (one per line)"><textarea name="excluded" defaultValue={list(plan.excluded)} rows={3} /></Field>
        <h3 style={{ margin: "8px 0 10px" }}>What the plan switches on</h3>
        <label className="admin-check"><input type="checkbox" name="allows_feedback" defaultChecked={plan.allows_feedback} /> Guest feedback and dish ratings</label>
        <label className="admin-check"><input type="checkbox" name="allows_guest_list" defaultChecked={plan.allows_guest_list} /> Opt-in guest list</label>
        <label className="admin-check"><input type="checkbox" name="allows_monthly_report" defaultChecked={plan.allows_monthly_report} /> Monthly top-dishes report</label>
        <label className="admin-check"><input type="checkbox" name="allows_ordering" defaultChecked={plan.allows_ordering} /> Ordering from the table</label>
        <label className="admin-check"><input type="checkbox" name="allows_discounts" defaultChecked={plan.allows_discounts} /> Guest discounts (welcome offer and coupons, on table orders)</label>
        <div className="admin-grid three">
          <Field label="Team changes a month"><input name="team_changes_per_month" type="number" min={0} defaultValue={plan.team_changes_per_month} /></Field>
          <Field label="WhatsApp messages a month" hint="Release 2"><input name="whatsapp_messages_per_month" type="number" min={0} defaultValue={plan.whatsapp_messages_per_month} /></Field>
          <Field label="Broadcasts a month" hint="Release 2"><input name="whatsapp_broadcasts_per_month" type="number" min={0} defaultValue={plan.whatsapp_broadcasts_per_month} /></Field>
        </div>
        <Field label="Venue limit" hint="Blank for no limit"><input name="max_outlets" type="number" min={1} defaultValue={plan.max_outlets ?? ""} /></Field>
        <label className="admin-check"><input type="checkbox" name="is_active" defaultChecked={plan.is_active} /> Offered to customers</label>
        <label className="admin-check"><input type="checkbox" name="is_featured" defaultChecked={plan.is_featured} /> Highlight as most popular</label>
        <label className="admin-check"><input type="checkbox" name="is_placeholder" defaultChecked={plan.is_placeholder} /> Show as illustrative (placeholder) pricing</label>
        <Submit>Save {plan.name}</Submit>
      </ActionForm>
    </details>)}
    <div className="admin-card">
      <h2>Add a plan</h2>
      <ActionForm action={createPlan} resetOnSuccess>
        <div className="admin-grid three">
          <Field label="Code" hint="For example: hotel"><input name="code" required pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" /></Field>
          <Field label="Name"><input name="name" required /></Field>
          <Field label="Monthly price (₹)"><input name="monthly_price" inputMode="decimal" required /></Field>
        </div>
        <Submit>Add plan</Submit>
      </ActionForm>
    </div>
  </>;
}
