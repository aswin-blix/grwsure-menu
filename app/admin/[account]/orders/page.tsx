import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { OrderBoard } from "../../../../components/admin/order-board";
import { OrdersLive } from "../../../../components/admin/orders-live";
import { Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { setOrderDiscount } from "../../../../lib/admin/offer-actions";
import { moveOrder } from "../../../../lib/admin/table-actions";
import { byLabel } from "../../../../lib/admin-fields.mjs";
import { setOrderStatus, setOrderingPaused } from "../../../../lib/admin/order-actions";
import { formatPrice } from "../../../../lib/guest-menu.mjs";
import { ORDER_STATUS, type OrderStatus } from "../../../../lib/order.mjs";

export const metadata: Metadata = { title: "Orders" };

type Params = Promise<{ account: string }>;
type Item = { position: number; name: string; option_label: string; quantity: number; unit_price: number };
type Order = {
  id: string; outlet_id: string; qr_link_id: string | null; table_moved_from: string; number: number; reference: string; table_label: string; guest_name: string; note: string;
  cancelled_by: "guest" | "restaurant" | null; guest_changed_at: string | null; status: OrderStatus;
  subtotal: number; discount_label: string; discount_amount: number; discount_note: string; guest_phone: string | null;
  discount_status: "none" | "pending" | "applied" | "removed"; total: number; created_at: string; order_items: Item[];
  phone_verified_at: string | null;
  party: { guest_count: number | null } | null;
};

// What staff can do next with an order in each state.
const NEXT: Record<OrderStatus, { status: OrderStatus; label: string; tone: "main" | "go" | "secondary" | "danger" }[]> = {
  new: [{ status: "accepted", label: "Accept", tone: "main" }, { status: "cancelled", label: "Cancel", tone: "danger" }],
  accepted: [{ status: "served", label: "Served", tone: "go" }, { status: "cancelled", label: "Cancel", tone: "danger" }],
  served: [{ status: "accepted", label: "Back to preparing", tone: "secondary" }],
  cancelled: [{ status: "new", label: "Restore", tone: "secondary" }],
};

export default async function OrdersPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, user, account } = await requireAccount(accountId);
  const allowed = planAllows(account, "ordering");
  if (!allowed && !user.isStaff) return <p className="admin-empty">Ordering from the table isn't part of this plan. Please contact the GRWSURE team.</p>;

  // The last 18 hours cover a day's service, including one that runs past midnight.
  const since = new Date(Date.now() - 18 * 3600_000).toISOString();
  const [ordersResult, codesResult] = await Promise.all([
    db.from("orders").select("id, outlet_id, qr_link_id, table_moved_from, number, reference, table_label, guest_name, note, status, cancelled_by, guest_changed_at, total, subtotal, discount_label, discount_amount, discount_status, discount_note, guest_phone, phone_verified_at, created_at, order_items(position, name, option_label, quantity, unit_price), party:table_parties(guest_count)")
      .eq("account_id", account.id).gte("created_at", since).order("created_at", { ascending: true }).limit(300),
    db.from("qr_links").select("id, outlet_id, label, is_table").eq("account_id", account.id).eq("is_active", true),
  ]);
  if (ordersResult.error) throw new Error(`Could not load orders: ${ordersResult.error.message}`);
  if (codesResult.error) throw new Error(`Could not load QR codes: ${codesResult.error.message}`);
  const orders = ordersResult.data as Order[];
  const unlabelled = codesResult.data.filter(c => !c.label.trim()).length;
  const waiting = orders.filter(o => o.status === "new");
  const preparing = orders.filter(o => o.status === "accepted");
  const done = orders.filter(o => o.status === "served" || o.status === "cancelled").reverse();
  const venueName = (id: string) => account.outlets.length > 1 ? account.outlets.find(o => o.id === id)?.name ?? "" : "";
  const currency = (id: string) => account.outlets.find(o => o.id === id)?.currency ?? "INR";

  const tables = (outletId: string) => codesResult.data.filter(c => c.outlet_id === outletId).sort((a, b) => byLabel(a.label, b.label));
  const card = (o: Order) => <OrderCard key={o.id} order={o} accountId={account.id} venue={venueName(o.outlet_id)} currency={currency(o.outlet_id)} tables={tables(o.outlet_id)} />;
  const columns = [
    { key: "new" as const, label: "New", orders: waiting, empty: "No new orders." },
    { key: "preparing" as const, label: "Preparing", orders: preparing, empty: "Nothing being prepared." },
    { key: "done" as const, label: "Done", orders: done, empty: "None served yet today." },
  ];

  return <>
    <OrdersLive />
    {!allowed && <Notice><p>This plan doesn't include ordering, so guests can't order. You see this because you're GRWSURE staff.</p></Notice>}
    <div className="admin-page-head">
      <h2>Orders</h2>
      <p className="admin-muted">Updates every 10 seconds and beeps for new orders once you've tapped the screen. Guests pay at the counter.</p>
    </div>

    {account.outlets.map(outlet => <div key={outlet.id} className="admin-card admin-venue-row">
      <p><strong>{outlet.name}</strong>{" "}
        {outlet.ordering_paused ? <Pill tone="off">Paused</Pill> : <Pill tone="live">Taking orders</Pill>}</p>
      <ActionForm action={setOrderingPaused.bind(null, account.id, outlet.id)} className="admin-inline"
        confirm={outlet.ordering_paused ? undefined : `Stop taking orders at ${outlet.name}? Guests can still read the menu.`}>
        <input type="hidden" name="paused" value={outlet.ordering_paused ? "no" : "yes"} />
        <Submit className="admin-button secondary small" pendingText="…">{outlet.ordering_paused ? "Start taking orders" : "Pause orders"}</Submit>
      </ActionForm>
    </div>)}

    {unlabelled > 0 && <Notice><p>{unlabelled} active {unlabelled === 1 ? "QR code has" : "QR codes have"} no label, so orders from {unlabelled === 1 ? "it" : "them"} won't show a table. Give each table its own code and name it, for example "Table 4", under <Link href={`/admin/${account.id}/qr/`}>QR codes</Link>.</p></Notice>}

    <OrderBoard columns={columns.map(c => ({ key: c.key, label: c.label, count: c.orders.length }))}>
      {columns.map(c => <section key={c.key} className="admin-column" data-column={c.key} aria-labelledby={`orders-${c.key}`}>
        <h3 id={`orders-${c.key}`}>{c.label} <span className="admin-count">{c.orders.length}</span></h3>
        {c.orders.length === 0 ? <p className="admin-column-empty">{c.empty}</p> : <div className="admin-orders">{c.orders.map(card)}</div>}
      </section>)}
    </OrderBoard>
  </>;
}

type TableOption = { id: string; label: string; is_table: boolean };

function OrderCard({ order, accountId, venue, currency, tables }: { order: Order; accountId: string; venue: string; currency: string; tables: TableOption[] }) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(order.created_at).getTime()) / 60000));
  const time = (value: string) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
  const at = time(order.created_at);
  const byGuest = order.status === "cancelled" && order.cancelled_by === "guest";
  const items = [...order.order_items].sort((a, b) => a.position - b.position);
  // How many are at the table on this order's bill, so the kitchen sends enough plates and cutlery.
  const guests = order.party?.guest_count ?? null;
  return <article className={`admin-order is-${order.status}`} aria-labelledby={`order-${order.id}`}>
    <header className="admin-order-head">
      <h4 id={`order-${order.id}`}>#{order.number} · {order.table_label || "No table"}</h4>
      <span className={"admin-order-age" + ((order.status === "new" || order.status === "accepted") && minutes > 10 ? " is-late" : "")}>{at}{order.status === "new" || order.status === "accepted" ? ` · ${minutes} min` : ""}</span>
    </header>
    <p className="admin-muted admin-order-meta">{[venue, order.guest_name, guests && `${guests} ${guests === 1 ? "guest" : "guests"}`, order.reference && `Ref ${order.reference}`].filter(Boolean).join(" · ")}</p>
    {order.status !== "new" && order.status !== "accepted" && <Pill tone={order.status === "served" ? "live" : "off"}>{byGuest ? "Cancelled by guest" : ORDER_STATUS[order.status].staff}</Pill>}
    {order.guest_changed_at && order.status !== "cancelled" && <p className="admin-order-changed">Changed by guest at {time(order.guest_changed_at)}</p>}
    {order.table_moved_from && <p className="admin-muted" style={{ margin: "0 0 4px" }}>Moved from {order.table_moved_from}</p>}
    <ul className="admin-order-items">
      {items.map(i => <li key={i.position}><strong>{i.quantity} ×</strong> {i.name}{i.option_label && ` (${i.option_label})`}</li>)}
    </ul>
    {order.note && <p className="admin-order-note">Note: {order.note}</p>}
    {order.discount_status !== "none" && <DiscountBox order={order} accountId={accountId} price={amount => formatPrice(Number(amount), currency)} />}
    {order.discount_note && <p className="admin-muted" style={{ margin: "4px 0" }}>{order.discount_note}</p>}
    {order.status !== "cancelled" && tables.some(t => t.id !== order.qr_link_id) && <details className="admin-order-move">
      <summary>Move to another table</summary>
      <ActionForm action={moveOrder.bind(null, accountId, order.id)} className="admin-inline">
        <select name="table" aria-label={`New table for order #${order.number}`} required defaultValue="">
          <option value="" disabled>Choose a table</option>
          {tables.filter(t => t.id !== order.qr_link_id).map(t => <option key={t.id} value={t.id}>{t.label || "No name"}{t.is_table ? "" : " (not a table)"}</option>)}
        </select>
        <Submit className="admin-button secondary small" pendingText="…">Move</Submit>
      </ActionForm>
    </details>}
    <div className="admin-order-foot">
      <p className="admin-order-total">{formatPrice(Number(order.total), currency)}</p>
      {NEXT[order.status].map(next => <ActionForm key={next.status} action={setOrderStatus.bind(null, accountId, order.id)} className="admin-inline"
        confirm={next.status === "cancelled" ? `Cancel order #${order.number}? The guest is asked to speak to the staff.`
          : byGuest && next.status === "new" ? `The guest cancelled order #${order.number}. Restore it anyway?` : undefined}>
        <input type="hidden" name="status" value={next.status} />
        <Submit className={`admin-button small${next.tone === "main" ? "" : ` ${next.tone}`}`} pendingText="…">{next.label}</Submit>
      </ActionForm>)}
    </div>
  </article>;
}

/** The order's discount: what it is, the number to check, and Apply / Remove for staff. */
function DiscountBox({ order, accountId, price }: { order: Order; accountId: string; price: (amount: number) => string }) {
  const phone = order.guest_phone ? order.guest_phone.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2") : "";
  const state = order.discount_status;
  const action = (discount: "applied" | "removed", label: string, tone: string) =>
    <ActionForm action={setOrderDiscount.bind(null, accountId, order.id)} className="admin-inline">
      <input type="hidden" name="discount" value={discount} />
      <Submit className={`admin-button small${tone}`} pendingText="…">{label}</Submit>
    </ActionForm>;
  return <div className={`admin-order-discount is-${state}`}>
    <span><strong>{order.discount_label} −{price(order.discount_amount)}</strong>
      {state === "pending" && <> · check the number{phone && <>: <a href={`tel:${order.guest_phone}`}>{phone}</a></>}</>}
      {state === "applied" && (order.phone_verified_at ? " · number confirmed by text" : " · confirmed")}
      {state === "removed" && " · removed, full price"}
      {" "}(subtotal {price(order.subtotal)})</span>
    {order.status !== "cancelled" && <div className="admin-actions">
      {state === "pending" && action("applied", "Number checked", "")}
      {state !== "removed" && action("removed", "Remove discount", " secondary")}
      {state === "removed" && action("applied", "Apply again", " secondary")}
    </div>}
  </div>;
}
