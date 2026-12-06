"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { canAfford3d, whenIdle } from "../../lib/can-3d";
import { formatPrice } from "../../lib/guest-menu.mjs";
import { cancelMyOrder, getOrderStatus, type OrderView } from "../../lib/order-action";
import { ORDER_STATUS, ORDER_STEPS, basketFromOrder, editingKey, isFinished } from "../../lib/order.mjs";

const CHECK_EVERY = 8000;
/** What a discount's state means to the guest. */
const DISCOUNT_STATUS = {
  none: () => "",
  pending: (hint: string) => `Staff confirm your number${hint ? ` (${hint})` : ""} when you pay`,
  applied: () => "Applied",
  removed: () => "Not applied by the restaurant",
} as const;
const time = (value: string) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(new Date(value));

/**
 * The picture at the top of the page: a drawn serving dish, replaced on capable devices by a
 * 3D one that turns when the status changes and lifts its lid when the order is served.
 */
function Token({ status }: { status: OrderView["status"] }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ update(served: boolean): void; dispose(): void }>(undefined);
  const [live, setLive] = useState(false);
  const latest = useRef(status);
  latest.current = status;

  useEffect(() => {
    if (!canAfford3d()) return;
    let cancelled = false;
    const cancelIdle = whenIdle(() => {
      import("./order-token").then(({ mountOrderToken }) => {
        if (cancelled || !canvas.current || !box.current) return;
        try {
          scene.current = mountOrderToken(canvas.current, box.current);
          scene.current.update(latest.current === "served");
          setLive(true);
        } catch { /* no WebGL: the drawing stays */ }
      }).catch(() => { /* offline or blocked: the drawing stays */ });
    });
    return () => { cancelled = true; cancelIdle(); scene.current?.dispose(); scene.current = undefined; };
  }, []);
  useEffect(() => { scene.current?.update(status === "served"); }, [status]);

  return <div className="order-stage" ref={box} data-live={live} data-status={status} aria-hidden="true">
    <svg className="order-stage-drawing" viewBox="0 0 120 90" fill="none">
      <g className="order-stage-lid"><path d="M24 62a36 36 0 0 1 72 0Z" fill="#f28c1b" /><circle cx="60" cy="22" r="5" fill="#dfe5ee" /></g>
      <rect x="10" y="62" width="100" height="8" rx="4" fill="#dfe5ee" />
    </svg>
    <canvas ref={canvas} />
  </div>;
}

/**
 * Change and Cancel, while the restaurant hasn't accepted the order. Cancelling asks once more
 * on the page; changing reopens the menu with the order as the basket.
 */
function GuestActions({ token, order, onChange }: { token: string; order: OrderView; onChange: (next: OrderView) => void }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  // Next keeps this page alive, hidden, while the guest is on the menu; come back without
  // a question still open.
  useLayoutEffect(() => () => { setConfirming(false); setError(""); }, []);
  const open = order.can_cancel || order.can_change;
  // A refusal (say, accepted a moment ago) stays in view after the buttons go.
  if (!open && !error) return null;

  function change() {
    const { basket, missing } = basketFromOrder(order.items);
    const editing = { token, number: order.number, menu: order.menu_slug, basket, missing, name: order.guest_name ?? "", note: order.note ?? "" };
    try { window.sessionStorage.setItem(editingKey(order.outlet_slug), JSON.stringify(editing)); }
    catch { setError("Your browser blocked this. Please ask the staff to change your order."); return; }
    router.push(`/${order.outlet_slug}/${order.menu_slug}/`);
  }
  function cancel() {
    setError("");
    startTransition(async () => {
      try {
        const result = await cancelMyOrder(token);
        if (result.ok) onChange(result.order);
        else { setError(result.error); if (result.order) onChange(result.order); }
        setConfirming(false);
      } catch {
        setError("We couldn't reach the restaurant. Please check your connection and try again.");
      }
    });
  }

  return <div className="order-actions">
    {!open ? null : confirming
      ? <div className="order-confirm" role="group" aria-labelledby="order-confirm-text">
          <p id="order-confirm-text"><strong>Cancel order {order.number}?</strong> The restaurant will see that you cancelled it.</p>
          <div>
            <button type="button" className="order-danger" onClick={cancel} disabled={pending}>{pending ? "Cancelling…" : "Yes, cancel order"}</button>
            <button type="button" className="order-secondary" onClick={() => setConfirming(false)} disabled={pending}>Keep my order</button>
          </div>
        </div>
      : <>
          <p className="order-meta">You can change or cancel this order until the restaurant accepts it.</p>
          <div className="order-action-buttons">
            {order.can_change && order.menu_slug && <button type="button" className="order-outline" onClick={change}>Change order</button>}
            {order.can_cancel && <button type="button" className="order-outline order-outline-danger" onClick={() => { setError(""); setConfirming(true); }}>Cancel order</button>}
          </div>
        </>}
    {error && <p className="feedback-error" role="alert">{error}</p>}
  </div>;
}

/**
 * The table's bill so far, and an invite for friends to order on it from their own phones.
 * The invite goes once the bill is settled.
 */
function Bill({ order, invite, price }: { order: OrderView; invite?: { url: string; svg: string }; price: (n: number) => string }) {
  const [shared, setShared] = useState("");
  const together = Number(order.party_orders) > 1;
  const canInvite = invite && order.party_open && order.status !== "cancelled";
  if (!together && !canInvite) return null;

  async function share() {
    if (!invite) return;
    try {
      if (navigator.share) { await navigator.share({ title: `Order at ${order.outlet_name}`, url: invite.url }); return; }
      await navigator.clipboard.writeText(invite.url);
      setShared("Link copied. Send it to your friends.");
    } catch { /* closed the share sheet, or copying was blocked: the link is shown below */ }
  }

  return <section className="order-bill" aria-label="Your bill">
    {together && <p className="order-bill-total"><span>Your table's bill so far<small>{order.party_orders} orders{order.party_guests ? ` · ${order.party_guests} guests` : ""}</small></span><strong>{price(order.party_total)}</strong></p>}
    {canInvite && <details className="order-invite">
      <summary>Friends ordering from their own phones?</summary>
      <p>Let them scan this code. Their orders go on this bill, so you pay together at the counter.</p>
      {/* Made on the server from our own address and the bill's token; contains no user input. */}
      <div className="order-invite-qr" role="img" aria-label="Code for friends to join this bill" dangerouslySetInnerHTML={{ __html: invite.svg }} />
      <button type="button" className="order-outline" onClick={share}>Share the link</button>
      <label className="feedback-field">Or copy the link
        <input readOnly value={invite.url} onFocus={e => e.currentTarget.select()} />
      </label>
      {shared && <p className="order-meta" role="status">{shared}</p>}
    </details>}
  </section>;
}

export default function OrderStatusView({ token, initial, invite }: { token: string; initial: OrderView; invite?: { url: string; svg: string } }) {
  const [order, setOrder] = useState(initial);
  const [offline, setOffline] = useState(false);

  const shownBefore = useRef(false);
  // Fresh data from the server (opening the link again) wins.
  useEffect(() => setOrder(initial), [initial]);

  // Check for changes while the page is open and visible, until the order is finished; and at
  // once when the page is shown again, since Next keeps it alive while the guest is on the menu
  // (for example while changing the order).
  useEffect(() => {
    if (isFinished(order.status)) return;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await getOrderStatus(token);
        if (!stopped && next) { setOrder(next); setOffline(false); }
      } catch { if (!stopped) setOffline(true); }
    };
    if (shownBefore.current) void check();
    shownBefore.current = true;
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [token, order.status]);

  const status = order.status === "cancelled" && order.cancelled_by === "guest"
    ? { guest: "Cancelled", detail: "You cancelled this order. Nothing will be prepared." }
    : ORDER_STATUS[order.status];
  const step = ORDER_STEPS.indexOf(order.status);
  const price = (amount: number) => formatPrice(Number(amount), order.currency);
  const menuLink = order.menu_slug ? `/${order.outlet_slug}/${order.menu_slug}/` : `/${order.outlet_slug}/`;
  return <main className="guest order-page">
    <Token status={order.status} />
    <div className="order-card">
      <p className="order-outlet">{order.outlet_name}{order.table_label && <> <span className="order-table">{order.table_label}</span></>}</p>
      <div className="order-title">
        <h1>Order {order.number}</h1>
        {order.reference && <p className="order-ref">Ref <strong>{order.reference}</strong></p>}
      </div>
      <div className={"order-state" + (order.status === "cancelled" ? " cancelled" : "")} role="status" aria-live="polite">
        <strong key={order.status}>{status.guest}</strong><p>{status.detail}</p>
      </div>
      {order.status !== "cancelled" && <ol className="order-steps" aria-label="Order progress">
        {ORDER_STEPS.map((s, i) => <li key={s} className={i < step || (i === step && s === "served") ? "done" : i === step ? "current" : undefined}
          aria-current={i === step ? "step" : undefined}>{ORDER_STATUS[s].guest}</li>)}
      </ol>}
      <ul className="order-items">
        {order.items.map((item, i) => <li key={i}>
          <span>{item.quantity} × {item.name}{item.option && ` (${item.option})`}</span>
          <span>{price(item.price * item.quantity)}</span>
        </li>)}
        {order.discount_status !== "none" && <>
          <li className="order-items-sub"><span>Subtotal</span><span>{price(order.subtotal)}</span></li>
          <li className={"order-items-discount" + (order.discount_status === "removed" ? " is-removed" : "")}>
            <span>{order.discount_label}<small>{order.discount_status === "applied" && order.phone_verified ? "Applied: number confirmed by text" : DISCOUNT_STATUS[order.discount_status](order.phone_hint)}</small></span>
            <span>− {price(order.discount_amount)}</span>
          </li>
        </>}
        <li><strong>Total</strong><strong>{price(order.total)}</strong></li>
      </ul>
      {order.discount_note && <p className="order-meta">{order.discount_note}</p>}
      {order.note && <p className="order-meta">Note for the kitchen: {order.note}</p>}
      {order.guest_changed_at && <p className="order-meta">You changed this order at {time(order.guest_changed_at)}.</p>}
      <Bill order={order} invite={invite} price={price} />
      <GuestActions token={token} order={order} onChange={setOrder} />
      <p className="order-meta">
        Ordered at {time(order.created_at)}.{order.status !== "cancelled" && " Pay at the counter."}
        {!isFinished(order.status) && " This page updates on its own."}
        {offline && " We couldn't check for updates; we'll keep trying."}
      </p>
      <a className="guest-button" href={menuLink}>Back to the menu</a>
    </div>
  </main>;
}
