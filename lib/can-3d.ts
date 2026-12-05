type Capable = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };

/**
 * True when a 3D scene is worth its download on this device: motion is welcome, data saver
 * is off, and the device has the memory and cores to draw it smoothly. Browser only.
 */
export function canAfford3d() {
  const nav = navigator as Capable;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency < 4) return false;
  return true;
}

/** Runs the task once the page has finished loading and the browser is idle. Returns a cancel function. */
export function whenIdle(task: () => void) {
  let cancelled = false;
  const run = () => { if (!cancelled) task(); };
  const schedule = () => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 600);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => { cancelled = true; window.removeEventListener("load", schedule); };
}
