"use client";
import { useEffect, useRef, useState } from "react";
import { canAfford3d, whenIdle } from "../../lib/can-3d";
import { formatPrice } from "../../lib/guest-menu.mjs";
import { getOrderStatus, type OrderView } from "../../lib/order-action";
import { ORDER_STATUS, ORDER_STEPS, isFinished } from "../../lib/order.mjs";

const CHECK_EVERY = 8000;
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
  return <main className="guest order-page">
    <Token status={order.status} />
    <div className="order-card">
      <p className="order-outlet">{order.outlet_name}{order.table_label && <> <span className="order-table">{order.table_label}</span></>}</p>
      <h1>Order {order.number}</h1>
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
        <li><strong>Total</strong><strong>{price(order.total)}</strong></li>
      </ul>
      {order.note && <p className="order-meta">Note for the kitchen: {order.note}</p>}
      <p className="order-meta">
        Ordered at {time(order.created_at)}. Pay at the counter.
        {!isFinished(order.status) && " This page updates on its own."}
        {offline && " We couldn't check for updates; we'll keep trying."}
      </p>
      <a className="guest-button" href={menuLink}>Back to the menu</a>
    </div>
  </main>;
}
