"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps the Orders screen current: reloads its data every few seconds while visible. The
 * chime, banner, notification and count for new orders come from OrderAlerts, which runs
 * on every admin page.
 */
export function OrdersLive({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
