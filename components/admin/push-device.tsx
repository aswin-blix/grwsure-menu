"use client";
import { useCallback, useEffect, useState } from "react";
import { removePushSubscription, savePushSubscription, sendTestPush } from "../../lib/admin/push-actions";

/**
 * Where this browser stands with new-order notifications:
 * - unsupported: no Web Push here (or the site has no push keys yet)
 * - install: an iPhone or iPad in a browser tab; push works only once added to the Home Screen
 * - blocked: notifications were refused in the browser's settings
 * - off / on: whether this browser receives new orders
 */
export type PushStatus = "checking" | "unsupported" | "install" | "blocked" | "off" | "on";
export type PushDevice = {
  status: PushStatus; busy: boolean; message: string;
  turnOn: () => Promise<void>; turnOff: () => Promise<void>; test: () => Promise<void>;
};

// Set when someone turns notifications off here, so they aren't turned back on by themselves.
const OFF_KEY = "grwsure-push-off";
const WORKER = "/admin-sw.js";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(base64url: string) {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - base64url.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

async function registration() {
  await navigator.serviceWorker.register(WORKER, { scope: "/admin/" });
  return navigator.serviceWorker.ready;
}

/** Subscribes (again, if the site's key changed) and saves the subscription for the signed-in person. */
async function subscribe(publicKey: string) {
  const worker = await registration();
  let subscription = await worker.pushManager.getSubscription();
  const key = keyBytes(publicKey);
  const current = subscription?.options.applicationServerKey;
  if (subscription && current && !sameBytes(new Uint8Array(current), key)) { await subscription.unsubscribe(); subscription = null; }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const saved = await savePushSubscription(subscription.toJSON());
  if (!saved.ok) throw new Error(saved.error);
  return subscription;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export function usePushDevice(publicKey: string | null): PushDevice {
  const [status, setStatus] = useState<PushStatus>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // On every admin load: if this browser already allowed notifications, make sure its
  // subscription is saved for whoever is signed in now.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!publicKey || !supported()) return setStatus(isIos() && !isInstalled() && publicKey ? "install" : "unsupported");
      if (Notification.permission === "denied") return setStatus("blocked");
      if (Notification.permission !== "granted" || localStorage.getItem(OFF_KEY) === "1") return setStatus("off");
      try { await subscribe(publicKey); if (!cancelled) setStatus("on"); } catch { if (!cancelled) setStatus("off"); }
    })();
    return () => { cancelled = true; };
  }, [publicKey]);

  const turnOn = useCallback(async () => {
    if (!publicKey) return;
    setBusy(true); setMessage("");
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") { setStatus(answer === "denied" ? "blocked" : "off"); return; }
      await subscribe(publicKey);
      localStorage.removeItem(OFF_KEY);
      setStatus("on");
      setMessage("Notifications are on for this device.");
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "Notifications couldn't be turned on. Please try again.");
    } finally { setBusy(false); }
  }, [publicKey]);

  const turnOff = useCallback(async () => {
    setBusy(true); setMessage("");
    try {
      const subscription = await (await registration()).pushManager.getSubscription();
      if (subscription) { await removePushSubscription(subscription.endpoint); await subscription.unsubscribe(); }
      localStorage.setItem(OFF_KEY, "1");
      setStatus("off");
      setMessage("Notifications are off for this device.");
    } catch { setMessage("Notifications couldn't be turned off. Please try again."); } finally { setBusy(false); }
  }, []);

  const test = useCallback(async () => {
    setBusy(true); setMessage("");
    try {
      const subscription = await (await registration()).pushManager.getSubscription();
      const result = await sendTestPush(subscription?.endpoint);
      setMessage(result.ok ? "Test sent. It should appear in a few seconds." : result.error);
    } catch { setMessage("The test couldn't be sent. Please try again."); } finally { setBusy(false); }
  }, []);

  return { status, busy, message, turnOn, turnOff, test };
}
