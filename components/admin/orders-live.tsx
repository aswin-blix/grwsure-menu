"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Keeps the Orders screen current: reloads its data every few seconds while visible, shows
 * the number of new orders in the tab title, and beeps when a new one arrives (once the
 * screen has been touched, as browsers only allow sound after that).
 */
export function OrdersLive({ newCount, seconds = 10 }: { newCount: number; seconds?: number }) {
  const router = useRouter();
  const previous = useRef<number | null>(null);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    const wake = () => { audio.current ??= new AudioContext(); };
    window.addEventListener("pointerdown", wake, { once: true });
    return () => { clearInterval(timer); window.removeEventListener("pointerdown", wake); };
  }, [router, seconds]);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = newCount > 0 ? `(${newCount}) ${base}` : base;
    if (previous.current !== null && newCount > previous.current && audio.current) {
      const ctx = audio.current;
      for (const [at, pitch] of [[0, 880], [0.22, 1175]] as const) {
        const tone = ctx.createOscillator(), gain = ctx.createGain();
        tone.frequency.value = pitch;
        gain.gain.setValueAtTime(0.2, ctx.currentTime + at);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.2);
        tone.connect(gain).connect(ctx.destination);
        tone.start(ctx.currentTime + at);
        tone.stop(ctx.currentTime + at + 0.2);
      }
    }
    previous.current = newCount;
  }, [newCount]);

  return null;
}
