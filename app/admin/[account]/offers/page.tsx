import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Field, Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { createCoupon, deleteCoupon, saveWelcomeOffer, updateCoupon } from "../../../../lib/admin/offer-actions";
import { formatPrice } from "../../../../lib/guest-menu.mjs";
import { offerTerms } from "../../../../lib/order.mjs";

export const metadata: Metadata = { title: "Offers" };

type Params = Promise<{ account: string }>;
type Offer = {
  id: string; kind: "welcome" | "coupon"; name: string; code: string | null; value_type: "percent" | "amount"; value: number;
  max_discount: number | null; min_order: number; starts_on: string | null; ends_on: string | null;
  needs_phone: boolean; once_per_phone: boolean; max_uses: number | null; is_active: boolean;
};
type Result = { discount_id: string; uses: number; discount_given: number; sales: number };

const day = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value + "T00:00:00Z"));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** Live, off, ended or not started yet, for the list. */
function state(offer: Offer): { tone: "live" | "warn" | "off"; label: string } {
  if (!offer.is_active) return { tone: "off", label: "Off" };
  if (offer.ends_on && offer.ends_on < today()) return { tone: "off", label: "Ended" };
  if (offer.starts_on && offer.starts_on > today()) return { tone: "warn", label: `Starts ${day(offer.starts_on)}` };
  return { tone: "live", label: "Live" };
}

/** Discount, cap and minimum: the same for the welcome offer and coupons. */
function TermFields({ offer, money }: { offer?: Offer; money: string }) {
  return <div className="admin-grid three">
    <Field label="Discount" hint={`A percentage, or an amount in ${money}`}>
      <span className="admin-offer-value">
        <input name="value" inputMode="decimal" required defaultValue={offer?.value ?? ""} placeholder="10" />
        <select name="value_type" defaultValue={offer?.value_type ?? "percent"} aria-label="Percent or amount">
          <option value="percent">% off</option><option value="amount">{money} off</option>
        </select>
      </span>
    </Field>
    <Field label="Maximum discount" hint="For a percentage. Blank: no limit"><input name="max_discount" inputMode="decimal" defaultValue={offer?.max_discount ?? ""} placeholder="100" /></Field>
    <Field label="Minimum order" hint="Blank: any order"><input name="min_order" inputMode="decimal" defaultValue={offer && offer.min_order > 0 ? offer.min_order : ""} placeholder="300" /></Field>
  </div>;
}

function CouponFields({ coupon, money }: { coupon?: Offer; money: string }) {
  return <>
    <div className="admin-grid two">
      <Field label="Code" hint="What guests type, for example DIWALI20"><input name="code" required maxLength={20} defaultValue={coupon?.code ?? ""} autoCapitalize="characters" pattern="[A-Za-z0-9]{3,20}" /></Field>
      <Field label="Name" hint="Shown to guests and on the order, for example Diwali special"><input name="name" required maxLength={60} defaultValue={coupon?.name ?? ""} /></Field>
    </div>
    <TermFields offer={coupon} money={money} />
    <div className="admin-grid three">
      <Field label="First day" hint="Blank: from now"><input type="date" name="starts_on" defaultValue={coupon?.starts_on ?? ""} /></Field>
      <Field label="Last day" hint="Blank: no end"><input type="date" name="ends_on" defaultValue={coupon?.ends_on ?? ""} /></Field>
      <Field label="Uses in all" hint="Blank: no limit"><input name="max_uses" type="number" min={1} defaultValue={coupon?.max_uses ?? ""} /></Field>
    </div>
    <label className="admin-check"><input type="checkbox" name="once_per_phone" defaultChecked={coupon?.once_per_phone} /> Once per mobile number (the guest gives their number; staff confirm it when they pay)</label>
    <label className="admin-check"><input type="checkbox" name="needs_phone" defaultChecked={coupon?.needs_phone} /> Needs a mobile number</label>
    <label className="admin-check"><input type="checkbox" name="is_active" defaultChecked={coupon?.is_active ?? true} /> Guests can use it</label>
  </>;
}

export default async function OffersPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, user, account } = await requireAccount(accountId);
  if (!planAllows(account, "ordering") && !user.isStaff) return <p className="admin-empty">Offers apply to orders from the table, which aren't part of this plan.</p>;
  const allowed = planAllows(account, "discounts");
  if (!allowed && !user.isStaff) return <Notice><p>Guest discounts are switched off for this plan. Please contact the GRWSURE team.</p></Notice>;

  const [offersResult, resultsResult] = await Promise.all([
    db.from("discounts").select("id, kind, name, code, value_type, value, max_discount, min_order, starts_on, ends_on, needs_phone, once_per_phone, max_uses, is_active")
      .eq("account_id", account.id).order("kind", { ascending: false }).order("created_at", { ascending: false }),
    db.rpc("discount_results", { p_account: account.id }),
  ]);
  if (offersResult.error) throw new Error(`Could not load offers: ${offersResult.error.message}`);
  if (resultsResult.error) throw new Error(`Could not load offer results: ${resultsResult.error.message}`);
  const offers = offersResult.data as Offer[];
  const results = new Map((resultsResult.data as Result[]).map(r => [r.discount_id, r]));
  const currency = account.outlets[0]?.currency ?? "INR";
  const price = (amount: number) => formatPrice(Number(amount), currency);
  const symbol = price(0).replace(/[\d.,\s]/g, "") || currency;
  const welcome = offers.find(o => o.kind === "welcome");
  const coupons = offers.filter(o => o.kind === "coupon");
  const resultLine = (offer: Offer) => {
    const r = results.get(offer.id);
    return r ? `Used ${r.uses} ${Number(r.uses) === 1 ? "time" : "times"} · ${price(r.discount_given)} discount · ${price(r.sales)} in orders` : "Not used yet";
  };

  return <>
    {!allowed && <Notice><p>This plan has guest discounts switched off, so guests don't see these offers. You see this page because you're GRWSURE staff.</p></Notice>}
    <div className="admin-page-head">
      <h2>Offers</h2>
      <p className="admin-muted">Discounts on orders from the table. One discount per order: when two apply, the guest gets the larger. Offers that need a mobile number wait for staff to confirm the number when the guest pays.</p>
    </div>

    <section className="admin-card" aria-labelledby="welcome-heading">
      <div className="admin-row">
        <h3 id="welcome-heading" className="grow" style={{ margin: 0 }}>Welcome offer</h3>
        {welcome && <Pill tone={state(welcome).tone}>{state(welcome).label}</Pill>}
      </div>
      <p className="admin-muted">A discount on a guest's first order here, for giving their mobile number. Each number gets it once. Guests may also choose to join your offers list; the number alone is never used for marketing, and it is erased from the order after 30 days.</p>
      {welcome && <p className="admin-offer-result">{offerTerms(welcome, price)} · {resultLine(welcome)}</p>}
      <ActionForm action={saveWelcomeOffer.bind(null, account.id)}>
        <Field label="Name" hint="What guests see"><input name="name" required maxLength={60} defaultValue={welcome?.name ?? "Welcome offer"} /></Field>
        <TermFields offer={welcome} money={symbol} />
        <label className="admin-check"><input type="checkbox" name="is_active" defaultChecked={welcome?.is_active ?? true} /> Offer it to guests</label>
        <Submit>{welcome ? "Save welcome offer" : "Start welcome offer"}</Submit>
      </ActionForm>
    </section>

    <section className="admin-card" aria-labelledby="coupons-heading">
      <h3 id="coupons-heading" style={{ marginTop: 0 }}>Coupon codes</h3>
      <p className="admin-muted">For festivals, seasons and events. Share the code on your poster, social media or WhatsApp; guests type it when they order.</p>
      {coupons.length === 0 ? <p className="admin-empty">No coupons yet.</p> : <ul className="admin-list">
        {coupons.map(c => <li key={c.id} className="admin-card admin-offer">
          <div className="admin-row">
            <span className="grow"><strong className="admin-offer-code">{c.code}</strong> {c.name}</span>
            <Pill tone={state(c).tone}>{state(c).label}</Pill>
          </div>
          <p className="admin-muted" style={{ margin: "4px 0" }}>
            {offerTerms(c, price)}
            {(c.starts_on || c.ends_on) && ` · ${c.starts_on ? day(c.starts_on) : "now"} to ${c.ends_on ? day(c.ends_on) : "no end"}`}
            {c.once_per_phone ? " · once per number" : c.needs_phone ? " · needs a number" : ""}
            {c.max_uses ? ` · ${c.max_uses} uses in all` : ""}
          </p>
          <p className="admin-offer-result">{resultLine(c)}</p>
          <details className="admin-offer-edit">
            <summary>Edit</summary>
            <ActionForm action={updateCoupon.bind(null, account.id, c.id)}>
              <CouponFields coupon={c} money={symbol} />
              <Submit>Save coupon</Submit>
            </ActionForm>
            <ActionForm action={deleteCoupon.bind(null, account.id, c.id)} className="admin-inline" confirm={`Delete coupon ${c.code}? Orders that used it keep their discount.`}>
              <Submit className="admin-button danger small" pendingText="Deleting…">Delete coupon</Submit>
            </ActionForm>
          </details>
        </li>)}
      </ul>}
      <h4 style={{ margin: "18px 0 8px" }}>Add a coupon</h4>
      <ActionForm action={createCoupon.bind(null, account.id)} resetOnSuccess>
        <CouponFields money={symbol} />
        <Submit pendingText="Adding…">Add coupon</Submit>
      </ActionForm>
    </section>
  </>;
}
