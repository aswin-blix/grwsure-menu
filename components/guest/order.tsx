"use client";
import dynamic from "next/dynamic";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { formatPrice, type GuestDish, type GuestMenu } from "../../lib/guest-menu.mjs";
import { basketCount, basketLines, basketTotal, cleanBasket, orderableVariants, setQuantity, type Basket } from "../../lib/order.mjs";

// The order sheet (and the animation library it uses) is downloaded when the guest adds a
// first dish, so a guest who only reads the menu never pays for it.
const loadSheet = () => import("./order-sheet");
const OrderSheet = dynamic(loadSheet, { ssr: false });

// Ordering from the table. The table comes from the QR code (?t=code on the first visit,
// then remembered for the browser tab). The basket lives in the tab too, so it survives a
// reload or a look at another menu. The database checks prices and availability again.

type Recent = { token: string; number: number; outlet: string; at: number };
type Order = {
  enabled: boolean; paused: boolean; canOrder: boolean; demo: boolean; currency: string;
  basket: Basket; change: (key: string, quantity: number) => void; clear: () => void;
  table: string | null; outlet: string; menu: string; dishes: GuestDish[];
};
const OrderContext = createContext<Order | null>(null);

const RECENT_KEY = "grwsure-orders";
const RECENT_HOURS = 12;

function store(kind: "session" | "local"): Storage | null {
  try { return kind === "session" ? window.sessionStorage : window.localStorage; } catch { return null; }
}
function readJson(storage: Storage | null, key: string): unknown {
  try { return JSON.parse(storage?.getItem(key) ?? "null"); } catch { return null; }
}
function recentOrders(outlet: string): Recent[] {
  const all = readJson(store("local"), RECENT_KEY);
  const since = Date.now() - RECENT_HOURS * 3600_000;
  return (Array.isArray(all) ? all : []).filter((r): r is Recent =>
    r && typeof r.token === "string" && typeof r.number === "number" && r.outlet === outlet && r.at > since);
}
export function rememberOrder(entry: Recent) {
  const all = readJson(store("local"), RECENT_KEY);
  const since = Date.now() - RECENT_HOURS * 3600_000;
  const kept = (Array.isArray(all) ? all : []).filter((r: Recent) => r && r.at > since).slice(-9);
  try { store("local")?.setItem(RECENT_KEY, JSON.stringify([...kept, entry])); } catch { /* private mode */ }
}

export function OrderProvider({ menu, children }: { menu: GuestMenu; children: ReactNode }) {
  const enabled = menu.ordering.enabled;
  const demo = menu.outlet.isDemo;
  const outlet = menu.outlet.slug;
  const basketKey = `grwsure-basket:${outlet}/${menu.slug}`;
  const [table, setTable] = useState<string | null>(null);
  const [basket, setBasket] = useState<Basket>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const tableKey = `grwsure-table:${outlet}`;
    const fromUrl = new URLSearchParams(window.location.search).get("t");
    if (fromUrl && /^[a-z0-9]{4,16}$/.test(fromUrl)) {
      try { store("session")?.setItem(tableKey, fromUrl); } catch { /* private mode */ }
      setTable(fromUrl);
    } else {
      const saved = store("session")?.getItem(tableKey) ?? null;
      setTable(saved && /^[a-z0-9]{4,16}$/.test(saved) ? saved : null);
    }
    setBasket(cleanBasket(readJson(store("session"), basketKey)));
    setLoaded(true);
  }, [enabled, outlet, basketKey]);

  useEffect(() => {
    if (!loaded) return;
    try { store("session")?.setItem(basketKey, JSON.stringify(basket)); } catch { /* private mode */ }
  }, [basket, basketKey, loaded]);

  const dishes = useMemo(() => menu.categories.flatMap(c => c.dishes), [menu]);
  const value: Order = {
    enabled, paused: menu.ordering.paused, demo, currency: menu.currency, basket, table, outlet, menu: menu.slug, dishes,
    // The demo restaurant lets anyone try it; a real one needs the table's QR code.
    canOrder: enabled && loaded && (demo || table !== null),
    change: (key, quantity) => setBasket(b => setQuantity(b, key, quantity)),
    clear: () => setBasket({}),
  };
  return <OrderContext value={value}>{children}</OrderContext>;
}

export function useOrder() {
  const order = use(OrderContext);
  if (!order) throw new Error("useOrder needs an OrderProvider");
  return order;
}

export function Stepper({ name, quantity, onChange }: { name: string; quantity: number; onChange: (n: number) => void }) {
  return <span className="order-stepper">
    <button type="button" onClick={() => onChange(quantity - 1)} aria-label={`One less ${name}`}>−</button>
    {/* Keyed by the number so it pops each time it changes. */}
    <output key={quantity} aria-live="polite" aria-label={`${name} quantity`}>{quantity}</output>
    <button type="button" onClick={() => onChange(quantity + 1)} disabled={quantity >= 20} aria-label={`One more ${name}`}>+</button>
  </span>;
}

/** Add buttons for one dish: one per size, or a single Add. Nothing when it can't be ordered. */
export function DishOrderButtons({ dish }: { dish: GuestDish }) {
  const order = useOrder();
  if (!order.canOrder) return null;
  const variants = orderableVariants(dish);
  if (variants.length === 0) return null;
  return <div className={"order-add" + (variants.length > 1 || variants[0].option ? " order-add-sizes" : "")}>
    {variants.map(v => {
      const quantity = order.basket[v.key] ?? 0;
      const name = v.option ? `${dish.name} (${v.option})` : dish.name;
      return <div className="order-variant" key={v.key}>
        {v.option && <span className="order-variant-label">{v.option} · {formatPrice(v.price, order.currency)}</span>}
        {quantity === 0
          ? <button type="button" className="order-add-button" onClick={() => { void loadSheet(); order.change(v.key, 1); }} aria-label={`Add ${name}`}>Add</button>
          : <Stepper name={name} quantity={quantity} onChange={n => order.change(v.key, n)} />}
      </div>;
    })}
  </div>;
}

/** At the top of the menu while the restaurant has paused ordering from the table. */
export function OrderPausedNotice() {
  const order = useOrder();
  if (!order.paused) return null;
  return <p className="order-hint order-hint-paused" role="status">
    <strong>Ordering from the table is paused right now.</strong> Please order with our staff.
  </p>;
}

/** Shown on a real restaurant's menu opened without a table code. */
export function OrderHint() {
  const order = useOrder();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready || !order.enabled || order.canOrder || order.demo) return null;
  return <p className="order-hint">To order, scan the QR code on your table.</p>;
}

/** The basket bar at the bottom of the screen, and the order sheet it opens. */
export function OrderBar() {
  const order = useOrder();
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false); // the sheet is mounted once the basket has had a dish
  const [recent, setRecent] = useState<Recent | null>(null);
  const shown = order.enabled || order.paused;
  useEffect(() => { if (shown) setRecent(recentOrders(order.outlet).at(-1) ?? null); }, [shown, order.outlet]);

  // While paused, the basket waits in the tab; only the link to an earlier order shows.
  const lines = order.enabled ? basketLines(order.basket, order.dishes) : [];
  const count = basketCount(lines);
  const total = basketTotal(lines);
  useEffect(() => { if (count > 0) setWanted(true); }, [count]);

  if (!shown) return null;
  return <>
    {(count > 0 || recent) && <div className="order-bar-space" />}
    {count > 0
      ? <button type="button" className="order-bar" onClick={() => setOpen(true)}>
          <span><b key={count}>{count}</b> {count === 1 ? "item" : "items"} · {formatPrice(total, order.currency)}</span><strong>View order ›</strong>
        </button>
      : recent && !open && <a className="order-bar order-bar-recent" href={`/order/${recent.token}/`}>
          <span>Your order {recent.number}</span><strong>See status ›</strong>
        </a>}
    {wanted && <OrderSheet open={open} onClose={() => setOpen(false)} />}
  </>;
}
