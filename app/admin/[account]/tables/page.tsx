import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { OrdersLive } from "../../../../components/admin/orders-live";
import { SettleTotal } from "../../../../components/admin/settle-total";
import { Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { joinTables, separateTables, setPartyGuests, settleTable } from "../../../../lib/admin/table-actions";
import { billName, byLabel, seatsLine } from "../../../../lib/admin-fields.mjs";
import { formatPrice } from "../../../../lib/guest-menu.mjs";
import { MAX_GUESTS, ORDER_STATUS, type OrderStatus } from "../../../../lib/order.mjs";
import { itemsSummary } from "../../../../lib/push-message.mjs";

export const metadata: Metadata = { title: "Tables" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ view?: string; days?: string; table?: string }>;
type Item = { position: number; name: string; option_label: string; quantity: number };
type OpenOrder = {
  id: string; number: number; qr_link_id: string | null; outlet_id: string; party_id: string; table_label: string; guest_name: string; status: OrderStatus;
  total: number; discount_status: string; created_at: string; order_items: Item[];
  // Every order of the bill, paid ones too, so its name stays the same while it is paid in parts.
  party: { guest_count: number | null; orders: { guest_name: string; created_at: string }[] } | null;
};
type Code = { id: string; outlet_id: string; label: string; is_table: boolean; seats: number | null; joined_to: string | null };
/** One party's orders at a table: guests who pay together. */
type Bill = { id: string; name: string; guests: number | null; orders: OpenOrder[]; total: number };

const PERIODS = [7, 30, 90] as const;
const time = (value: string) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const day = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value));

export default async function TablesPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, search] = await Promise.all([params, searchParams]);
  const { db, user, account } = await requireAccount(accountId);
  if (!planAllows(account, "ordering") && !user.isStaff) return <p className="admin-empty">Tables follow orders from the table, which aren't part of this plan.</p>;
  const base = `/admin/${account.id}/tables/`;
  const history = search.view === "history";
  const currency = (outletId: string) => account.outlets.find(o => o.id === outletId)?.currency ?? "INR";

  return <>
    <div className="admin-page-head">
      <h2>Tables</h2>
      <nav className="admin-filters" aria-label="Table views">
        <Link href={base} aria-current={!history ? "true" : undefined}>Live board</Link>
        <Link href={`${base}?view=history`} aria-current={history ? "true" : undefined}>History</Link>
      </nav>
    </div>
    {history
      ? <History db={db} accountId={account.id} base={base} outlets={account.outlets} currency={currency} days={search.days} table={search.table} />
      : <Board db={db} accountId={account.id} outlets={account.outlets} currency={currency} />}
  </>;
}

type Db = Awaited<ReturnType<typeof requireAccount>>["db"];
type Outlets = Awaited<ReturnType<typeof requireAccount>>["account"]["outlets"];

/** Every table of each venue: free, a new order, or eating with the running bill; settle when they pay. */
async function Board({ db, accountId, outlets, currency }: { db: Db; accountId: string; outlets: Outlets; currency: (id: string) => string }) {
  const since = new Date(Date.now() - 18 * 3600_000).toISOString();
  const [codes, open, paid] = await Promise.all([
    db.from("qr_links").select("id, outlet_id, label, is_table, seats, joined_to").eq("account_id", accountId).eq("is_active", true),
    db.from("orders").select("id, number, qr_link_id, outlet_id, party_id, table_label, guest_name, status, total, discount_status, created_at, order_items(position, name, option_label, quantity), party:table_parties(guest_count, orders(guest_name, created_at))")
      .eq("account_id", accountId).is("settled_at", null).neq("status", "cancelled").gte("created_at", since).order("created_at"),
    // Bills settled in the last 30 minutes, so a free table shows what was just paid.
    db.from("orders").select("qr_link_id, total, settled_at").eq("account_id", accountId).neq("status", "cancelled")
      .gte("settled_at", new Date(Date.now() - 30 * 60_000).toISOString()),
  ]);
  if (codes.error) throw new Error(`Could not load tables: ${codes.error.message}`);
  if (open.error) throw new Error(`Could not load open orders: ${open.error.message}`);
  if (paid.error) throw new Error(`Could not load settled bills: ${paid.error.message}`);
  // One settle stamps all of a table's orders with the same time: the latest time is the last bill.
  const lastBill = new Map<string, Settled>();
  for (const o of paid.data as { qr_link_id: string | null; total: number; settled_at: string }[]) {
    if (!o.qr_link_id) continue;
    const seen = lastBill.get(o.qr_link_id);
    if (!seen || o.settled_at > seen.at) lastBill.set(o.qr_link_id, { at: o.settled_at, total: Number(o.total) });
    else if (o.settled_at === seen.at) seen.total += Number(o.total);
  }
  const orders = open.data as OpenOrder[];
  // How many guests each open bill has (the guest's answer, or staff's correction).
  const guestCount = new Map(orders.map(o => [o.party_id, o.party?.guest_count ?? null]));
  const byTable = new Map<string, OpenOrder[]>();
  for (const o of orders) {
    const key = o.qr_link_id ?? `label:${o.outlet_id}:${o.table_label}`;
    byTable.set(key, [...(byTable.get(key) ?? []), o]);
  }
  const shown = (codes.data as Code[]).filter(c => c.is_table || byTable.has(c.id));
  const busy = [...byTable.values()].filter(list => list.some(o => !o.qr_link_id || !shown.some(c => c.id === o.qr_link_id)));
  // Joined tables: each group shows as one tile, its lead's, with every table's orders.
  const leadOf = (c: Code) => c.joined_to && shown.some(l => l.id === c.joined_to && !l.joined_to) ? c.joined_to : null;
  const members = new Map<string, Code[]>();
  for (const c of shown) {
    const lead = leadOf(c);
    if (lead) members.set(lead, [...(members.get(lead) ?? []), c].sort((a, b) => byLabel(a.label, b.label)));
  }
  const groupOf = (c: Code) => [c, ...(members.get(c.id) ?? [])];
  const groupOrders = (c: Code) => groupOf(c).flatMap(t => byTable.get(t.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const groupSettled = (c: Code) => groupOf(c).map(t => lastBill.get(t.id)).filter((b): b is Settled => !!b)
    .reduce<Settled | undefined>((last, b) => !last || b.at > last.at ? b : last, undefined);
  const groupName = (c: Code) => groupOf(c).map(t => t.label).join(" + ");
  const openCount = shown.filter(c => !leadOf(c) && groupOrders(c).length > 0).length + busy.length;

  return <>
    <OrdersLive />
    <p className="admin-muted">{openCount === 0 ? "All tables are free." : `${openCount} ${openCount === 1 ? "table has" : "tables have"} an open bill.`} Updates every 10 seconds. When guests pay, tap Bill settled to free the table.</p>
    {outlets.map(outlet => {
      const venueTables = shown.filter(c => c.outlet_id === outlet.id && c.is_table).sort((a, b) => byLabel(a.label, b.label));
      const tiles = shown.filter(c => c.outlet_id === outlet.id && !leadOf(c)).sort((a, b) => byLabel(a.label, b.label));
      const loose = busy.filter(list => list[0].outlet_id === outlet.id);
      if (tiles.length === 0 && loose.length === 0) return <section key={outlet.id} className="admin-card">
        <h3 style={{ marginTop: 0 }}>{outlet.name}</h3>
        <p className="admin-empty">No tables yet. Create one code per table under <Link href={`/admin/${accountId}/qr/`}>QR codes</Link>.</p>
      </section>;
      return <section key={outlet.id} aria-labelledby={`venue-${outlet.id}`}>
        {outlets.length > 1 && <h3 id={`venue-${outlet.id}`}>{outlet.name}</h3>}
        <div className="admin-table-board">
          {tiles.map(c => <TableTile key={c.id} accountId={accountId} code={c} group={members.get(c.id) ?? []} orders={groupOrders(c)} guestCount={guestCount}
            settled={groupSettled(c)} money={currency(outlet.id)}
            joinable={venueTables.filter(t => t.id !== c.id && leadOf(t) !== c.id).map(t => ({ id: t.id, label: leadOf(t) ? `${t.label} (joined)` : groupName(t) }))} />)}
          {loose.map(list => <TableTile key={list[0].id} accountId={accountId} code={null} group={[]} orders={list} guestCount={guestCount} money={currency(outlet.id)} joinable={[]} />)}
        </div>
      </section>;
    })}
  </>;
}

type Settled = { at: string; total: number };

/** A table's orders split into bills (parties), first order first. */
function billsOf(orders: OpenOrder[], guestCount: Map<string, number | null>): Bill[] {
  const groups = new Map<string, OpenOrder[]>();
  for (const o of orders) groups.set(o.party_id, [...(groups.get(o.party_id) ?? []), o]);
  return [...groups.entries()].map(([id, list]) => ({
    id, name: billName([...(list[0].party?.orders ?? list)].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(o => o.guest_name), list[0].number), guests: guestCount.get(id) ?? null, orders: list,
    total: list.reduce((sum, o) => sum + Number(o.total), 0),
  }));
}

function TableTile({ accountId, code, group, orders, guestCount, settled, money, joinable }: {
  accountId: string; code: Code | null; group: Code[]; orders: OpenOrder[]; guestCount: Map<string, number | null>; settled?: Settled; money: string;
  joinable: { id: string; label: string }[];
}) {
  const tables = code ? [code, ...group] : [];
  const label = tables.map(t => t.label).join(" + ") || orders[0]?.table_label || "No table";
  const joined = group.length > 0;
  const seatsKnown = tables.filter(t => t.seats !== null);
  const price = (amount: number) => formatPrice(Number(amount), money);
  const bills = billsOf(orders, guestCount);
  const total = bills.reduce((sum, b) => sum + b.total, 0);
  // Free is the normal state: a quiet grey pill, not the red of "off".
  const state = orders.length === 0 ? { tone: undefined, text: "Free" }
    : orders.some(o => o.status === "new") ? { tone: "warn" as const, text: "New order" }
    : orders.every(o => o.status === "served") ? { tone: "live" as const, text: "Served" }
    : { tone: "live" as const, text: "Eating" };
  const pending = orders.filter(o => o.discount_status === "pending").length;
  const ago = (at: string) => Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
  const minutes = orders.length ? ago(orders[0].created_at) : 0;
  const known = bills.filter(b => b.guests !== null);
  const seats = seatsLine(known.length ? known.reduce((n, b) => n + (b.guests ?? 0), 0) : null,
    seatsKnown.length ? seatsKnown.reduce((n, t) => n + (t.seats ?? 0), 0) : null);
  return <article className={`admin-table-tile is-${orders.length ? "open" : "free"}${joined ? " is-joined" : ""}`} aria-label={label}>
    <header><h4>{label}</h4><Pill tone={state.tone}>{state.text}</Pill></header>
    {joined && <p className="admin-table-seats">Joined tables · separate by themselves once paid</p>}
    {seats.text && <p className={seats.over ? "admin-table-warn" : "admin-table-seats"}>{seats.text}{seats.over ? ": more guests than seats" : ""}</p>}
    {orders.length === 0 ? <p className="admin-muted">{settled ? `Bill settled ${price(settled.total)} · ${ago(settled.at)} min ago` : "Ready for guests"}</p> : <>
      <p className="admin-table-bill"><strong>{price(total)}</strong> · {bills.length > 1 ? `${bills.length} bills · ` : ""}{orders.length} {orders.length === 1 ? "order" : "orders"} · {minutes} min</p>
      {pending > 0 && <p className="admin-table-warn">{pending === 1 ? "A discount" : `${pending} discounts`} to confirm</p>}
      <details>
        <summary>{bills.length > 1 ? "Bills and orders" : "Orders and bill"}</summary>
        {bills.map(bill => <BillGroup key={bill.id} accountId={accountId} code={code} label={label} bill={bill} named={bills.length > 1} showTable={joined} price={price} money={money} />)}
        {/* Guests who pay together for the whole table: every bill at once. */}
        {code && bills.length > 1 && <ActionForm action={settleTable.bind(null, accountId, code.id)} className="admin-table-all"
          confirm={`Mark every bill at ${label} as paid (${price(total)})? The table then shows free for the next guests.`}>
          {orders.map(o => <input key={o.id} type="hidden" name="order" value={o.id} />)}
          <Submit className="admin-button small secondary" pendingText="Settling…">Settle whole table · {price(total)}</Submit>
        </ActionForm>}
      </details>
    </>}
    {code?.is_table && <JoinTables accountId={accountId} code={code} label={label} joined={joined} joinable={joinable} />}
  </article>;
}

/** Push tables together for a big group, or separate them again. */
function JoinTables({ accountId, code, label, joined, joinable }: {
  accountId: string; code: Code; label: string; joined: boolean; joinable: { id: string; label: string }[];
}) {
  if (joinable.length === 0 && !joined) return null;
  return <details className="admin-table-join">
    <summary>{joined ? "Join more or separate" : "Join tables"}</summary>
    {joinable.length > 0 && <ActionForm action={joinTables.bind(null, accountId, code.id)}>
      <fieldset>
        <legend>Join with {label}</legend>
        <div className="admin-table-join-list">
          {joinable.map(t => <label key={t.id}><input type="checkbox" name="join" value={t.id} /> {t.label}</label>)}
        </div>
      </fieldset>
      <Submit className="admin-button small secondary" pendingText="Joining…">Join tables</Submit>
    </ActionForm>}
    {joined && <ActionForm action={separateTables.bind(null, accountId, code.id)} confirm={`Separate ${label}? Each table then shows its own orders.`}>
      <Submit className="admin-button small secondary" pendingText="Separating…">Separate tables</Submit>
    </ActionForm>}
  </details>;
}

/** One party's orders: tick the ones being paid, and the number of guests on the bill. */
function BillGroup({ accountId, code, label, bill, named, showTable, price, money }: {
  accountId: string; code: Code | null; label: string; bill: Bill; named: boolean; showTable: boolean; price: (n: number) => string; money: string;
}) {
  const lines = bill.orders.map(o => <span key={o.id}><strong>#{o.number}</strong>{o.guest_name ? ` ${o.guest_name}` : ""}{showTable ? ` · ${o.table_label}` : ""} · {ORDER_STATUS[o.status].staff} · {time(o.created_at)}<br /><small>{itemsSummary(o.order_items)}</small></span>);
  const perGuest = bill.guests ? ` · ${price(bill.total / bill.guests)} each` : "";
  return <section className={named ? "admin-table-party" : undefined} aria-label={named ? bill.name : undefined}>
    {named && <h5>{bill.name} <span>· {price(bill.total)}{bill.guests ? ` · ${bill.guests} ${bill.guests === 1 ? "guest" : "guests"}` : ""}</span></h5>}
    {/* Each order can be paid on its own, too: guests on one bill who still split it. */}
    {code ? <ActionForm action={settleTable.bind(null, accountId, code.id)} confirm={`Mark the ticked orders${named ? ` on ${bill.name}` : ""} at ${label} as paid? When none are left, the table shows free for the next guests.`}>
      <ul className="admin-table-orders">
        {bill.orders.map((o, i) => <li key={o.id}>
          <label className="admin-table-pay">
            <input type="checkbox" name="order" value={o.id} data-amount={Number(o.total)} defaultChecked aria-label={`Order #${o.number}, ${price(o.total)}`} />
            {lines[i]}
          </label>
          <strong>{price(o.total)}</strong>
        </li>)}
      </ul>
      {bill.orders.length > 1 && !named && <p className="admin-muted admin-table-hint">Paying separately? Untick the orders of the guests still eating.</p>}
      <Submit className="admin-button small go" pendingText="Settling…"><SettleTotal total={bill.total} count={bill.orders.length} currency={money} /></Submit>
    </ActionForm> : <ul className="admin-table-orders">
      {bill.orders.map((o, i) => <li key={o.id}>{lines[i]}<strong>{price(o.total)}</strong></li>)}
    </ul>}
    <ActionForm action={setPartyGuests.bind(null, accountId, bill.id)} className="admin-table-guests">
      <label>Guests
        <input name="guests" aria-label={`Guests on ${named ? bill.name : "this bill"}`} type="number" inputMode="numeric" min={1} max={MAX_GUESTS} defaultValue={bill.guests ?? ""} placeholder="?" />
      </label>
      <Submit className="admin-button small secondary" pendingText="Saving…">Save</Submit>
      {perGuest && <small className="admin-muted">{perGuest.slice(3)}</small>}
    </ActionForm>
  </section>;
}

type ReportRow = { qr_link_id: string | null; outlet_id: string; label: string; orders: number; sales: number; average: number; last_order_at: string;
  bills: number; guests: number; per_guest: number | null };

/** Orders and sales by table over a period, and one table's orders. */
async function History({ db, accountId, base, outlets, currency, days: rawDays, table }: {
  db: Db; accountId: string; base: string; outlets: Outlets; currency: (id: string) => string; days?: string; table?: string;
}) {
  const days = PERIODS.find(p => String(p) === rawDays) ?? 30;
  const link = (d: number, t?: string) => `${base}?view=history&days=${d}${t ? `&table=${t}` : ""}`;
  const report = await db.rpc("table_report", { p_account: accountId, p_days: days });
  if (report.error) throw new Error(`Could not load the table report: ${report.error.message}`);
  const rows = (report.data as ReportRow[]).sort((a, b) => Number(b.sales) - Number(a.sales));
  const chosen = table ? rows.find(r => r.qr_link_id === table) : undefined;

  return <>
    <nav className="admin-filters" aria-label="Period">
      {PERIODS.map(p => <Link key={p} href={link(p, table)} aria-current={p === days ? "true" : undefined}>Last {p} days</Link>)}
    </nav>
    {chosen ? <TableOrders db={db} accountId={accountId} row={chosen} days={days} back={link(days)} money={currency(chosen.outlet_id)} />
      : rows.length === 0 ? <p className="admin-empty">No orders in the last {days} days.</p>
      : outlets.map(outlet => {
        const mine = rows.filter(r => r.outlet_id === outlet.id);
        if (mine.length === 0) return null;
        const price = (amount: number) => formatPrice(Number(amount), currency(outlet.id));
        const total = mine.reduce((sum, r) => sum + Number(r.sales), 0);
        return <section key={outlet.id} className="admin-card" aria-label={outlet.name}>
          <h3 style={{ marginTop: 0 }}>{outlets.length > 1 ? `${outlet.name}: ` : ""}{price(total)} from {mine.reduce((n, r) => n + Number(r.orders), 0)} orders</h3>
          <p className="admin-muted">Busiest first. Cancelled orders are left out; amounts are after discounts. A bill is one party's orders; spend per guest counts the bills whose guest count is known.</p>
          <div className="admin-table-scroll">
            <table className="admin-table-report">
              <thead><tr><th scope="col">Table</th><th scope="col">Orders</th><th scope="col">Sales</th><th scope="col">Average order</th><th scope="col">Bills</th><th scope="col">Guests</th><th scope="col">Per guest</th><th scope="col">Last order</th></tr></thead>
              <tbody>{mine.map(r => <tr key={r.qr_link_id ?? r.label}>
                <th scope="row">{r.qr_link_id ? <Link href={link(days, r.qr_link_id)}>{r.label || "No name"}</Link> : <>{r.label || "No table"} <small>(code deleted)</small></>}</th>
                <td>{r.orders}</td><td>{price(r.sales)}</td><td>{price(r.average)}</td><td>{r.bills}</td><td>{Number(r.guests) || "–"}</td>
                <td>{r.per_guest === null ? "–" : price(r.per_guest)}</td><td>{day(r.last_order_at)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </section>;
      })}
  </>;
}

async function TableOrders({ db, accountId, row, days, back, money }: { db: Db; accountId: string; row: ReportRow; days: number; back: string; money: string }) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db.from("orders").select("id, number, status, total, created_at, settled_at, table_moved_from, order_items(position, name, option_label, quantity)")
    .eq("account_id", accountId).eq("qr_link_id", row.qr_link_id!).gte("created_at", since).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`Could not load the table's orders: ${error.message}`);
  const price = (amount: number) => formatPrice(Number(amount), money);
  return <section className="admin-card" aria-labelledby="table-history">
    <p><Link href={back}>← All tables</Link></p>
    <h3 id="table-history" style={{ marginTop: 0 }}>{row.label}: {row.orders} {Number(row.orders) === 1 ? "order" : "orders"}, {price(row.sales)} in the last {days} days</h3>
    {Number(row.guests) > 0 && <p className="admin-muted">{row.bills} {Number(row.bills) === 1 ? "bill" : "bills"} · {row.guests} {Number(row.guests) === 1 ? "guest" : "guests"}{row.per_guest === null ? "" : ` · ${price(row.per_guest)} per guest`}</p>}
    <ul className="admin-table-orders">
      {data.map(o => <li key={o.id}>
        <span><strong>#{o.number}</strong> {day(o.created_at)}, {time(o.created_at)} · {ORDER_STATUS[o.status as OrderStatus].staff}
          {o.settled_at ? " · settled" : ""}{o.table_moved_from ? ` · moved from ${o.table_moved_from}` : ""}<br />
          <small>{itemsSummary(o.order_items)}</small></span>
        <strong className={o.status === "cancelled" ? "admin-struck" : undefined}>{price(o.total)}</strong>
      </li>)}
    </ul>
  </section>;
}
