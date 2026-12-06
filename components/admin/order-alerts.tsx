"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type WaitingOrder = { id: string; number: number; table: string; items: string; at: string };
type Permission = "unsupported" | "default" | "granted" | "denied";
type Live = { count: number; permission: Permission; enable: () => void };

const LiveOrders = createContext<Live | null>(null);
/** The number of orders waiting to be accepted, kept current on every admin page. */
export const useLiveOrders = () => useContext(LiveOrders);

const VISIBLE_SECONDS = 10;
const HIDDEN_SECONDS = 20;

/**
 * New-order alerts on every page of one restaurant's admin, while it is open in a tab:
 * checks for waiting orders every few seconds, keeps the count beside Orders and in the tab
 * title current, and when an order arrives plays a chime, shows a banner and (once allowed)
 * a system notification. Orders already seen in this tab are remembered across reloads, so
 * nothing is announced twice. Browsers only allow sound after the screen has been touched.
 */
export function OrderAlerts({ accountId, initialCount, children }: { accountId: string; initialCount: number; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const ordersPath = `/admin/${accountId}/orders/`;
  const onOrders = pathname.startsWith(ordersPath);
  const [count, setCount] = useState(initialCount);
  const [banner, setBanner] = useState<WaitingOrder[]>([]);
  const [permission, setPermission] = useState<Permission>("unsupported");
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const latest = useRef({ onOrders, router });
  latest.current = { onOrders, router };

  // The server's count wins whenever the layout renders again (an action, the Orders screen refreshing).
  useEffect(() => setCount(initialCount), [initialCount]);

  useEffect(() => {
    setPermission("Notification" in window ? Notification.permission : "unsupported");
    if ("Notification" in window && Notification.permission === "granted") registerWorker();
    const wake = () => {
      audio.current ??= new AudioContext();
      if (audio.current.state === "suspended") void audio.current.resume();
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); };
  }, []);

  useEffect(() => {
    const key = `grwsure-seen-orders:${accountId}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function check() {
      let orders: WaitingOrder[];
      try {
        const response = await fetch(`/admin/${accountId}/orders/feed/`, { cache: "no-store", headers: { accept: "application/json" } });
        if (!response.ok || !response.headers.get("content-type")?.includes("json")) return;
        orders = (await response.json()).orders;
      } catch { return; }
      if (stopped || !Array.isArray(orders)) return;
      setCount(orders.length);
      if (!seen.current) {
        const stored = readSeen(key);
        // First check in this tab: what is already waiting is not news.
        if (!stored) { seen.current = new Set(orders.map(o => o.id)); writeSeen(key, seen.current); return; }
        seen.current = stored;
      }
      const fresh = orders.filter(o => !seen.current!.has(o.id));
      if (fresh.length === 0) return;
      for (const o of fresh) seen.current.add(o.id);
      writeSeen(key, seen.current);
      chime(audio.current);
      setBanner(shown => [...shown.filter(o => orders.some(w => w.id === o.id)), ...fresh]);
      void notify(fresh, orders.length, accountId);
      if (latest.current.onOrders) latest.current.router.refresh();
    }

    function schedule() {
      if (stopped) return;
      timer = setTimeout(async () => { await check(); schedule(); }, (document.visibilityState === "visible" ? VISIBLE_SECONDS : HIDDEN_SECONDS) * 1000);
    }
    // Back in the tab: check at once instead of waiting for the next turn.
    const back = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void check().then(schedule); } };
    void check().then(schedule);
    document.addEventListener("visibilitychange", back);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [accountId]);

  // The title carries the count, so it shows on a background tab. Pages set their own title
  // after moving, so set it again then.
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\) /, "");
      document.title = count > 0 ? `(${count}) ${base}` : base;
    };
    apply();
    const again = setTimeout(apply, 300);
    return () => clearTimeout(again);
  }, [count, pathname]);

  // Orders accepted elsewhere leave the banner.
  useEffect(() => { if (count === 0) setBanner([]); }, [count]);

  const enable = useCallback(async () => {
    if (!("Notification" in window)) return;
    audio.current ??= new AudioContext();
    const answer = await Notification.requestPermission();
    setPermission(answer);
    if (answer === "granted") registerWorker();
  }, []);

  const top = banner.at(-1);
  return <LiveOrders.Provider value={{ count, permission, enable }}>
    {children}
    {top && <div className="admin-alert" role="alert">
      <span className="admin-alert-dot" aria-hidden="true" />
      <div className="admin-alert-text">
        <strong>New order #{top.number}{top.table ? ` · ${top.table}` : ""}</strong>
        <span>{top.items}</span>
        {banner.length > 1 && <small>+{banner.length - 1} more new</small>}
      </div>
      <div className="admin-alert-actions">
        {!onOrders && <Link className="admin-button small" href={ordersPath} onClick={() => setBanner([])}>Open orders</Link>}
        <button type="button" className="admin-alert-close" aria-label="Dismiss" onClick={() => setBanner([])}>×</button>
      </div>
    </div>}
  </LiveOrders.Provider>;
}

/** Asks once for system notifications, where the browser offers them and they are not decided yet. */
export function OrderAlertsPrompt() {
  const live = useLiveOrders();
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(localStorage.getItem("grwsure-alerts-prompt") === "no"), []);
  if (!live || live.permission !== "default" || hidden) return null;
  return <div className="admin-alerts-prompt">
    <p><strong>Get a notification for each new order</strong> while this admin is open, even in another tab.</p>
    <div>
      <button type="button" className="admin-button small" onClick={live.enable}>Turn on</button>
      <button type="button" className="admin-button secondary small" onClick={() => { localStorage.setItem("grwsure-alerts-prompt", "no"); setHidden(true); }}>Not now</button>
    </div>
  </div>;
}

function readSeen(key: string): Set<string> | null {
  try { const raw = sessionStorage.getItem(key); return raw ? new Set(JSON.parse(raw) as string[]) : null; } catch { return null; }
}

function writeSeen(key: string, ids: Set<string>) {
  // A day's service is well under 300 orders; keep the newest.
  try { sessionStorage.setItem(key, JSON.stringify([...ids].slice(-300))); } catch { /* private mode: alerts still work in this page */ }
}

function registerWorker() {
  navigator.serviceWorker?.register("/admin-sw.js", { scope: "/admin/" }).catch(() => {});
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

/** A system notification when the admin isn't in front; the banner covers the rest. */
async function notify(fresh: WaitingOrder[], waiting: number, accountId: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  const o = fresh.at(-1)!;
  const title = fresh.length > 1 ? `${fresh.length} new orders` : `New order #${o.number}${o.table ? ` · ${o.table}` : ""}`;
  const options: NotificationOptions = {
    body: fresh.length > 1 ? `${waiting} waiting. Latest: ${o.items}` : o.items,
    tag: `grwsure-order-${o.id}`, icon: "/icon.png", data: { url: `/admin/${accountId}/orders/` },
  };
  try {
    const worker = await navigator.serviceWorker?.getRegistration("/admin/");
    if (worker) { await worker.showNotification(title, options); return; }
    const shown = new Notification(title, options);
    shown.onclick = () => { window.focus(); location.assign(`/admin/${accountId}/orders/`); shown.close(); };
  } catch { /* the banner and chime still announce it */ }
}
