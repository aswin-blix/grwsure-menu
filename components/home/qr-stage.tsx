"use client";
import { useEffect, useMemo, useRef, useState } from "react";

type Capable = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };

/** True when the 3D scene is worth its download: no data saver, no reduced motion, a capable device. */
function canAfford3d() {
  const nav = navigator as Capable;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency < 4) return false;
  return true;
}

/** One SVG path for every dark module, so the code is sharp and scannable before any script runs. */
export function qrPath(bits: string, size: number) {
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (bits[row * size + column] !== "1") continue;
      let run = 1;
      while (column + run < size && bits[row * size + column + run] === "1") run++;
      path += `M${column} ${row}h${run}v1h-${run}z`;
      column += run - 1;
    }
  }
  return path;
}

/**
 * The hero's QR code. The page ships a plain, scannable SVG. Once the page has loaded and is
 * idle, capable devices swap it for the 3D scene, whose code arrives as a separate download.
 */
export default function QrStage({ bits, size, href }: { bits: string; size: number; href: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const path = useMemo(() => qrPath(bits, size), [bits, size]);

  useEffect(() => {
    if (!canAfford3d()) return;
    let scene: { dispose(): void } | undefined;
    let cancelled = false;
    const start = () => {
      import("./qr-scene").then(({ mountQrScene }) => {
        if (cancelled || !canvas.current || !stage.current) return;
        try {
          scene = mountQrScene(canvas.current, stage.current, bits, size);
          setLive(true);
        } catch { /* no WebGL: the SVG stays */ }
      }).catch(() => { /* offline or blocked: the SVG stays */ });
    };
    const whenIdle = () => {
      if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 2500 });
      else setTimeout(start, 600);
    };
    if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });
    return () => { cancelled = true; window.removeEventListener("load", whenIdle); scene?.dispose(); };
  }, [bits, size]);

  const view = `-3 -3 ${size + 6} ${size + 6}`;
  return <div className="qr-stage" ref={stage} data-live={live}>
    <a className="qr-flat" href={href} aria-label="QR code: open the demo menu">
      <svg viewBox={view} role="img" aria-label="QR code that opens the demo menu" shapeRendering="crispEdges">
        <rect x="-3" y="-3" width={size + 6} height={size + 6} fill="#fff" />
        <path d={path} fill="#14213d" />
      </svg>
    </a>
    <canvas ref={canvas} aria-hidden="true" />
    {/* A phone cannot scan its own screen, so touch devices are told to tap instead. */}
    <p className="qr-stage-tip"><span className="tip-scan"><strong>Point your phone camera here.</strong> It opens the demo menu.</span><span className="tip-tap"><strong>Tap the code</strong> to open the demo menu.</span></p>
  </div>;
}
