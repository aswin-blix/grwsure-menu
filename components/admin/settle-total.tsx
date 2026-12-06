"use client";
import { useEffect, useRef, useState } from "react";
import { formatPrice } from "../../lib/guest-menu.mjs";

/**
 * The Bill settled button's words, following the ticked orders of its form: two parties at one
 * table can pay separately. Without JavaScript it keeps the whole bill's words.
 */
export function SettleTotal({ total, count, currency }: { total: number; count: number; currency: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [ticked, setTicked] = useState({ total, count });
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const update = () => {
      const boxes = [...form.querySelectorAll<HTMLInputElement>('input[name="order"]:checked')];
      setTicked({ total: boxes.reduce((sum, box) => sum + Number(box.dataset.amount), 0), count: boxes.length });
    };
    update();
    form.addEventListener("change", update);
    return () => form.removeEventListener("change", update);
    // Again when the board refreshes with orders added or settled.
  }, [total, count]);
  const words = ticked.count === 0 ? "Tick the orders being paid"
    : ticked.count === count ? `Bill settled · ${formatPrice(ticked.total, currency)}`
    : `Settle ${ticked.count} of ${count} · ${formatPrice(ticked.total, currency)}`;
  return <span ref={ref}>{words}</span>;
}
