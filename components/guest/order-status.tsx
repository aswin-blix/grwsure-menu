"use client";
import { useEffect, useState } from "react";
import { formatPrice } from "../../lib/guest-menu.mjs";
import { getOrderStatus, type OrderView } from "../../lib/order-action";
import { ORDER_STATUS, ORDER_STEPS, isFinished } from "../../lib/order.mjs";

const CHECK_EVERY = 8000;
const time = (value: string) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(new Date(value));

export default function OrderStatusView({ token, initial }: { token: string; initial: OrderView }) {
  const [order, setOrder] = useState(initial);
  const [offline, setOffline] = useState(false);

  // Check for changes while the page is open and visible, until the order is finished.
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
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [token, order.status]);

  const status = ORDER_STATUS[order.status];
  const step = ORDER_STEPS.indexOf(order.status);
  const price = (amount: number) => formatPrice(Number(amount), order.currency);
  const menuLink = order.menu_slug ? `/${order.outlet_slug}/${order.menu_slug}/` : `/${order.outlet_slug}/`;
  return <main className="order-page">
    <div className="order-card">
      <p className="feedback-eyebrow">{order.outlet_name}</p>
      <h1>Order {order.number}</h1>
      {order.table_label && <p className="order-table">{order.table_label}</p>}
      {order.status !== "cancelled" && <ol className="order-steps" aria-label="Order progress">
        {ORDER_STEPS.map((s, i) => <li key={s} className={i < step || (i === step && s === "served") ? "done" : i === step ? "current" : undefined}
          aria-current={i === step ? "step" : undefined}>{ORDER_STATUS[s].guest}</li>)}
      </ol>}
      <div className={"order-state" + (order.status === "cancelled" ? " cancelled" : "")} role="status" aria-live="polite">
        <strong>{status.guest}</strong><p>{status.detail}</p>
      </div>
      <ul className="order-items">
        {order.items.map((item, i) => <li key={i}>
          <span>{item.quantity} × {item.name}{item.option && ` (${item.option})`}</span>
          <span>{price(item.price * item.quantity)}</span>
        </li>)}
        <li><strong>Total</strong><strong>{price(order.total)}</strong></li>
      </ul>
      {order.note && <p className="order-meta">Note for the kitchen: {order.note}</p>}
      <p className="order-meta">
        Ordered at {time(order.created_at)}. Pay at the counter.
        {!isFinished(order.status) && " This page updates on its own."}
        {offline && " We couldn't check for updates; we'll keep trying."}
      </p>
      <a className="order-back" href={menuLink}>Back to the menu</a>
    </div>
  </main>;
}
