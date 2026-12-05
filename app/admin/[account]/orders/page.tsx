import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { OrdersLive } from "../../../../components/admin/orders-live";
import { Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { setOrderStatus, setOrderingPaused } from "../../../../lib/admin/order-actions";
import { formatPrice } from "../../../../lib/guest-menu.mjs";
import { ORDER_STATUS, type OrderStatus } from "../../../../lib/order.mjs";

export const metadata: Metadata = { title: "Orders" };

type Params = Promise<{ account: string }>;
type Item = { position: number; name: string; option_label: string; quantity: number; unit_price: number };
type Order = {
  id: string; outlet_id: string; number: number; table_label: string; guest_name: string; note: string;
  status: OrderStatus; total: number; created_at: string; order_items: Item[];
};

// What staff can do next with an order in each state.
const NEXT: Record<OrderStatus, { status: OrderStatus; label: string; tone: "main" | "secondary" | "danger" }[]> = {
  new: [{ status: "accepted", label: "Accept", tone: "main" }, { status: "cancelled", label: "Cancel", tone: "danger" }],
  accepted: [{ status: "served", label: "Served", tone: "main" }, { status: "cancelled", label: "Cancel", tone: "danger" }],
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
    db.from("orders").select("id, outlet_id, number, table_label, guest_name, note, status, total, created_at, order_items(position, name, option_label, quantity, unit_price)")
      .eq("account_id", account.id).gte("created_at", since).order("created_at", { ascending: true }).limit(300),
    db.from("qr_links").select("label").eq("account_id", account.id).eq("is_active", true),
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

  return <>
    <OrdersLive newCount={waiting.length} />
    {!allowed && <Notice><p>This plan doesn't include ordering, so guests can't order. You see this because you're GRWSURE staff.</p></Notice>}
    <p className="admin-muted">Keep this screen open at the counter: it updates every 10 seconds and beeps for new orders once you've tapped it. Guests pay at the counter.</p>

    {account.outlets.map(outlet => <div key={outlet.id} className="admin-card admin-row">
      <p className="grow" style={{ margin: 0 }}>
        <strong>{outlet.name}</strong>{" "}
        {outlet.ordering_paused ? <Pill tone="off">Paused</Pill> : <Pill tone="live">Taking orders</Pill>}
      </p>
      <ActionForm action={setOrderingPaused.bind(null, account.id, outlet.id)} className="admin-inline"
        confirm={outlet.ordering_paused ? undefined : `Stop taking orders at ${outlet.name}? Guests can still read the menu.`}>
        <input type="hidden" name="paused" value={outlet.ordering_paused ? "no" : "yes"} />
        <Submit className="admin-button secondary small" pendingText="…">{outlet.ordering_paused ? "Start taking orders" : "Pause orders"}</Submit>
      </ActionForm>
    </div>)}

    {unlabelled > 0 && <Notice><p>{unlabelled} active {unlabelled === 1 ? "QR code has" : "QR codes have"} no label, so orders from {unlabelled === 1 ? "it" : "them"} won't show a table. Give each table its own code and name it, for example "Table 4", under <Link href={`/admin/${account.id}/qr/`}>QR codes</Link>.</p></Notice>}

    <section aria-labelledby="orders-new">
      <h2 id="orders-new">New <span className="admin-count">{waiting.length}</span></h2>
      {waiting.length === 0 ? <p className="admin-muted">No new orders.</p>
        : <div className="admin-orders">{waiting.map(o => <OrderCard key={o.id} order={o} accountId={account.id} venue={venueName(o.outlet_id)} currency={currency(o.outlet_id)} />)}</div>}
    </section>
    <section aria-labelledby="orders-preparing">
      <h2 id="orders-preparing">Preparing <span className="admin-count">{preparing.length}</span></h2>
      {preparing.length === 0 ? <p className="admin-muted">Nothing being prepared.</p>
        : <div className="admin-orders">{preparing.map(o => <OrderCard key={o.id} order={o} accountId={account.id} venue={venueName(o.outlet_id)} currency={currency(o.outlet_id)} />)}</div>}
    </section>
    <details className="admin-card" style={{ marginTop: 16 }}>
      <summary><h2 style={{ margin: 0 }}>Served and cancelled <span className="admin-count">{done.length}</span></h2></summary>
      {done.length === 0 ? <p className="admin-muted">None yet today.</p>
        : <div className="admin-orders">{done.map(o => <OrderCard key={o.id} order={o} accountId={account.id} venue={venueName(o.outlet_id)} currency={currency(o.outlet_id)} />)}</div>}
    </details>
  </>;
}

function OrderCard({ order, accountId, venue, currency }: { order: Order; accountId: string; venue: string; currency: string }) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(order.created_at).getTime()) / 60000));
  const at = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(order.created_at));
  const items = [...order.order_items].sort((a, b) => a.position - b.position);
  return <article className={`admin-order is-${order.status}`} aria-labelledby={`order-${order.id}`}>
    <header className="admin-order-head">
      <h3 id={`order-${order.id}`}>#{order.number} · {order.table_label || "No table"}</h3>
      <span className="admin-muted">{at}{order.status === "new" || order.status === "accepted" ? ` · ${minutes} min ago` : ""}</span>
    </header>
    {(venue || order.guest_name) && <p className="admin-muted" style={{ margin: "0 0 6px" }}>{[venue, order.guest_name].filter(Boolean).join(" · ")}</p>}
    {order.status !== "new" && order.status !== "accepted" && <Pill tone={order.status === "served" ? "live" : "off"}>{ORDER_STATUS[order.status].staff}</Pill>}
    <ul className="admin-order-items">
      {items.map(i => <li key={i.position}><strong>{i.quantity} ×</strong> {i.name}{i.option_label && ` (${i.option_label})`}</li>)}
    </ul>
    {order.note && <p className="admin-order-note">Note: {order.note}</p>}
    <p className="admin-order-total">{formatPrice(Number(order.total), currency)}</p>
    <div className="admin-actions">
      {NEXT[order.status].map(next => <ActionForm key={next.status} action={setOrderStatus.bind(null, accountId, order.id)} className="admin-inline"
        confirm={next.status === "cancelled" ? `Cancel order #${order.number}? The guest is asked to speak to the staff.` : undefined}>
        <input type="hidden" name="status" value={next.status} />
        <Submit className={`admin-button small${next.tone === "main" ? "" : ` ${next.tone}`}`} pendingText="…">{next.label}</Submit>
      </ActionForm>)}
    </div>
  </article>;
}
