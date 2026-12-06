"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePushDevice, type PushDevice } from "./push-device";

export type WaitingOrder = { id: string; account: string; restaurant: string; number: number; table: string; items: string; at: string; changed: string | null };
/** An order to announce: new, or changed by the guest since it was last seen. */
type Announced = WaitingOrder & { event: "new" | "changed" };
/** What "seen" remembers: the order, and each change the guest made to it. */
const seenKeys = (o: WaitingOrder) => o.changed ? [o.id, `${o.id}@${o.changed}`] : [o.id];
type Live = { count: number; push: PushDevice };

const LiveOrders = createContext<Live | null>(null);
/** The number of orders waiting to be accepted, kept current on every admin page. */
export const useLiveOrders = () => useContext(LiveOrders);

const VISIBLE_SECONDS = 10;
const HIDDEN_SECONDS = 20;

const SEEN_KEY = "grwsure-seen-orders";
const ordersPath = (account: string) => `/admin/${account}/orders/`;

/**
 * New-order alerts on every signed-in admin page. Two layers:
 * - On the device, whether or not the admin is open: Web Push (push-device.tsx, lib/push.ts),
 *   sent by the server when the order is placed, once notifications are turned on.
 * - On screen: every few seconds (and at once when a push arrives) it fetches the waiting
 *   orders of all restaurants the user manages (staff: every customer); for a new one it
 *   plays a chime and shows a banner; likewise when a guest changes a waiting order. Inside one restaurant (`accountId`) it also keeps that restaurant's count
 * beside Orders and in the tab title current, and names the restaurant only for orders
 * from another one. Orders already seen in this tab are remembered across reloads and
 * pages, so nothing is announced twice. Browsers only allow sound after a tap.
 */
export function OrderAlerts({ accountId, initialCount = 0, pushKey, children }: { accountId?: string; initialCount?: number; pushKey: string | null; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [count, setCount] = useState(initialCount);
  const [banner, setBanner] = useState<Announced[]>([]);
  const push = usePushDevice(pushKey);
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const latest = useRef({ pathname, router });
  latest.current = { pathname, router };

  // The server's count wins whenever the layout renders again (an action, the Orders screen refreshing).
  useEffect(() => setCount(initialCount), [initialCount]);

  useEffect(() => {
    const wake = () => {
      audio.current ??= new AudioContext();
      if (audio.current.state === "suspended") void audio.current.resume();
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); };
  }, []);

  useEffect(() => {
    const key = SEEN_KEY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function check() {
      let orders: WaitingOrder[];
      try {
        // A check that gets no answer gives up, so the next one still runs.
        const response = await fetch("/admin/new-orders/", { cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
        if (!response.ok || !response.headers.get("content-type")?.includes("json")) return;
        orders = (await response.json()).orders;
      } catch { return; }
      if (stopped || !Array.isArray(orders)) return;
      if (accountId) setCount(orders.filter(o => o.account === accountId).length);
      // Orders accepted or cancelled since leave the banner.
      const waiting = new Set(orders.map(o => o.id));
      setBanner(shown => shown.every(o => waiting.has(o.id)) ? shown : shown.filter(o => waiting.has(o.id)));
      if (!seen.current) {
        const stored = readSeen(key);
        // First check in this tab: what is already waiting is not news.
        if (!stored) { seen.current = new Set(orders.flatMap(seenKeys)); writeSeen(key, seen.current); return; }
        seen.current = stored;
      }
      const fresh: Announced[] = orders.filter(o => seenKeys(o).some(k => !seen.current!.has(k)))
        .map(o => ({ ...o, event: seen.current!.has(o.id) ? "changed" : "new" }));
      if (fresh.length === 0) return;
      for (const o of fresh) for (const k of seenKeys(o)) seen.current.add(k);
      writeSeen(key, seen.current);
      chime(audio.current);
      // A changed order replaces its earlier banner entry.
      const freshIds = new Set(fresh.map(o => o.id));
      setBanner(shown => [...shown.filter(o => waiting.has(o.id) && !freshIds.has(o.id)), ...fresh]);
      // Already on the Orders screen of one of them: show the new cards at once.
      if (fresh.some(o => latest.current.pathname.startsWith(ordersPath(o.account)))) latest.current.router.refresh();
    }

    // One loop of checks: a check asked for while another runs (back in the tab, a push)
    // happens right after it, never alongside it.
    let running = false, again = false;
    async function run() {
      if (running) { again = true; return; }
      running = true;
      clearTimeout(timer);
      try { await check(); } finally { running = false; }
      if (stopped) return;
      if (again) { again = false; void run(); return; }
      timer = setTimeout(run, (document.visibilityState === "visible" ? VISIBLE_SECONDS : HIDDEN_SECONDS) * 1000);
    }
    // Back in the tab, or a push for a new order: check now rather than at the next turn.
    const back = () => { if (document.visibilityState === "visible") void run(); };
    const pushed = (event: MessageEvent) => { if (event.data?.type === "new-order") void run(); };
    void run();
    document.addEventListener("visibilitychange", back);
    navigator.serviceWorker?.addEventListener("message", pushed);
    return () => {
      stopped = true; clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      navigator.serviceWorker?.removeEventListener("message", pushed);
    };
  }, [accountId]);

  // The title carries the count, so it shows on a background tab. Pages set their own title
  // after moving, so set it again then. Outside one restaurant it counts the waiting orders
  // the banner has announced.
  const titleCount = accountId ? count : banner.length;
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\) /, "");
      document.title = titleCount > 0 ? `(${titleCount}) ${base}` : base;
    };
    apply();
    const again = setTimeout(apply, 300);
    return () => clearTimeout(again);
  }, [titleCount, pathname]);


  const top = banner.at(-1);
  const topOrders = top ? ordersPath(top.account) : "";
  return <LiveOrders.Provider value={{ count, push }}>
    {children}
    {top && <div className="admin-alert" role="alert">
      <span className="admin-alert-dot" aria-hidden="true" />
      <div className="admin-alert-text">
        {top.account !== accountId && top.restaurant && <b className="admin-alert-place">{top.restaurant}</b>}
        <strong>{top.event === "changed" ? "Order changed" : "New order"} #{top.number}{top.table ? ` · ${top.table}` : ""}</strong>
        <span>{top.items}</span>
        {banner.length > 1 && <small>+{banner.length - 1} more</small>}
      </div>
      <div className="admin-alert-actions">
        {!pathname.startsWith(topOrders) && <Link className="admin-button small" href={topOrders} onClick={() => setBanner([])}>Open orders</Link>}
        <button type="button" className="admin-alert-close" aria-label="Dismiss" onClick={() => setBanner([])}>×</button>
      </div>
    </div>}
  </LiveOrders.Provider>;
}

/**
 * Offers new-order notifications on this device until they are on or declined. On an iPhone
 * or iPad in a browser tab it explains adding the admin to the Home Screen, which Apple
 * requires for notifications.
 */
export function OrderAlertsPrompt() {
  const live = useLiveOrders();
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(localStorage.getItem("grwsure-alerts-prompt") === "no"), []);
  const status = live?.push.status;
  if (!live || hidden || (status !== "off" && status !== "install")) return null;
  const later = () => { localStorage.setItem("grwsure-alerts-prompt", "no"); setHidden(true); };
  return <div className="admin-alerts-prompt">
    {status === "install"
      ? <p><strong>Get new orders as notifications on this iPhone or iPad:</strong> tap Share, then Add to Home Screen, and open the admin from there.</p>
      : <p><strong>Get a notification for each new order</strong> on this device, even when the admin is closed or the screen is locked.</p>}
    <div>
      {status === "off" && <button type="button" className="admin-button small" disabled={live.push.busy} onClick={live.push.turnOn}>Turn on</button>}
      <button type="button" className="admin-button secondary small" onClick={later}>{status === "off" ? "Not now" : "Got it"}</button>
    </div>
    {live.push.message && <p className="admin-alerts-message" role="status">{live.push.message}</p>}
  </div>;
}

/** Settings: new-order notifications on this device, with a test. */
export function NotificationSettings() {
  const live = useLiveOrders();
  if (!live) return null;
  const { status, busy, message, turnOn, turnOff, test } = live.push;
  const text: Record<typeof status, string> = {
    checking: "Checking this device…",
    on: "On. This device gets a notification for each new order, even when the admin is closed or the screen is locked.",
    off: "Off on this device.",
    blocked: "Blocked in this browser's settings. Allow notifications for this site there, then come back.",
    install: "On an iPhone or iPad, notifications work once the admin is on the Home Screen: tap Share, then Add to Home Screen, and open it from there.",
    unsupported: "This browser can't show notifications. New orders still appear here with a sound.",
  };
  return <section className="admin-card" aria-labelledby="notifications-heading">
    <h2 id="notifications-heading">New-order notifications</h2>
    <p className="admin-muted">{text[status]}</p>
    <p className="admin-muted">Each person turns them on for each phone, tablet or computer they use. Managers get their own restaurants' orders only.</p>
    <div className="admin-actions">
      {status === "off" && <button type="button" className="admin-button" disabled={busy} onClick={turnOn}>Turn on for this device</button>}
      {status === "on" && <>
        <button type="button" className="admin-button" disabled={busy} onClick={test}>Send a test</button>
        <button type="button" className="admin-button secondary" disabled={busy} onClick={turnOff}>Turn off for this device</button>
      </>}
    </div>
    {message && <p className="admin-alerts-message" role="status">{message}</p>}
  </section>;
}

function readSeen(key: string): Set<string> | null {
  try { const raw = sessionStorage.getItem(key); return raw ? new Set(JSON.parse(raw) as string[]) : null; } catch { return null; }
}

function writeSeen(key: string, ids: Set<string>) {
  // A day's service is well under 300 orders; keep the newest.
  try { sessionStorage.setItem(key, JSON.stringify([...ids].slice(-300))); } catch { /* private mode: alerts still work in this page */ }
}

function chime(ctx: AudioContext | null) {
  if (!ctx || ctx.state !== "running") return;
  for (const [at, pitch] of [[0, 880], [0.22, 1175], [0.6, 880], [0.82, 1175]] as const) {
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.frequency.value = pitch;
    gain.gain.setValueAtTime(0.25, ctx.currentTime + at);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.2);
    tone.connect(gain).connect(ctx.destination);
    tone.start(ctx.currentTime + at);
    tone.stop(ctx.currentTime + at + 0.2);
  }
}
