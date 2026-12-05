"use client";
import { domMax, LazyMotion, m, MotionConfig, useDragControls } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatPrice } from "../../lib/guest-menu.mjs";
import { basketLines, basketTotal, toOrderItems } from "../../lib/order.mjs";
import { placeOrder } from "../../lib/order-action";
import { rememberOrder, Stepper, useOrder } from "./order";

/**
 * The order sheet: the basket, an optional name and note, and Place order. It rises from the
 * bottom of the screen and can be dragged down by its handle to close. A native <dialog>
 * keeps focus inside it and closes on Escape.
 */
export default function OrderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const order = useOrder();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useDragControls();
  const [leaving, setLeaving] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [demoDone, setDemoDone] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) { setError(""); setLeaving(false); element.showModal(); }
    if (!open && element.open) element.close();
  }, [open]);

  const lines = basketLines(order.basket, order.dishes);
  const total = basketTotal(lines);
  const price = (amount: number) => formatPrice(amount, order.currency);
  // Slide down first, then close. The timer closes it even if no animation runs (reduced motion).
  const fallback = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finishLeaving = () => { clearTimeout(fallback.current); setLeaving(false); setDemoDone(false); onClose(); };
  const leave = () => { setLeaving(true); clearTimeout(fallback.current); fallback.current = setTimeout(finishLeaving, 320); };
  // A modal dialog blocks the page behind it for as long as it is open, even after this menu is
  // hidden by a move to another page. So it is closed whenever the sheet goes away.
  useEffect(() => {
    const element = dialog.current;
    return () => { clearTimeout(fallback.current); if (element?.open) element.close(); };
  }, []);

  function send(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      try {
        const result = await placeOrder({ outlet: order.outlet, menu: order.menu, table: order.table, items: toOrderItems(lines), name, note });
        if (!result.ok) { setError(result.error); return; }
        order.clear();
        setNote("");
        if (result.demo) { setDemoDone(true); return; }
        rememberOrder({ token: result.token, number: result.number, outlet: order.outlet, at: Date.now() });
        dialog.current?.close();
        onClose();
        router.push(`/order/${result.token}/`);
      } catch {
        setError("We couldn't send your order. Please check your connection and try again.");
      }
    });
  }

  return <dialog ref={dialog} className="order-sheet" aria-labelledby="order-sheet-title"
    onCancel={event => { event.preventDefault(); leave(); }} onClick={event => { if (event.target === dialog.current) leave(); }}>
    <MotionConfig reducedMotion="user"><LazyMotion features={domMax} strict>
      <m.div className="order-sheet-panel" initial={{ y: "100%" }} animate={{ y: leaving ? "100%" : 0 }}
        transition={leaving ? { duration: 0.22, ease: "easeIn" } : { type: "spring", stiffness: 380, damping: 34 }}
        onAnimationComplete={() => { if (leaving) finishLeaving(); }}
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 650) leave(); }}>
        <div className="order-sheet-handle" onPointerDown={event => drag.start(event)} aria-hidden="true"><i /></div>
        {demoDone ? <div className="order-sheet-body">
          <p className="order-sheet-label">Demo order</p>
          <h2 id="order-sheet-title">That's how ordering works.</h2>
          <p>In a live restaurant this order goes straight to the restaurant's order screen, and the guest follows its status on their phone. Nothing was sent or saved.</p>
          <button type="button" className="order-primary" onClick={leave}>Back to the menu</button>
        </div> : <form className="order-sheet-body" onSubmit={send}>
          <div className="order-sheet-head">
            <h2 id="order-sheet-title">Your order</h2>
            <button type="button" className="order-close" onClick={leave} aria-label="Close">×</button>
          </div>
          {lines.length === 0 ? <p>Your order is empty.</p> : <ul className="order-lines">
            {lines.map(line => {
              const label = line.option ? `${line.name} (${line.option})` : line.name;
              return <li key={line.key}>
                <span className="order-line-name">{label}<small>{price(line.price)} each</small></span>
                <Stepper name={label} quantity={line.quantity} onChange={n => order.change(line.key, n)} />
                <strong className="order-line-total">{price(line.lineTotal)}</strong>
              </li>;
            })}
          </ul>}
          <p className="order-total"><span>Total</span><strong>{price(total)}</strong></p>
          <label className="feedback-field">Your name <span>Optional, so the staff can call you</span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="given-name" />
          </label>
          <label className="feedback-field">Anything the kitchen should know? <span>Optional, for example: less spicy, no onion</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} rows={2} />
          </label>
          <p className="order-pay-note">You pay at the counter. You'll see when the restaurant accepts your order.</p>
          {error && <p className="feedback-error" role="alert">{error}</p>}
          <button type="submit" className="order-primary" disabled={pending || lines.length === 0}>
            {pending ? "Sending…" : `Place order · ${price(total)}`}
          </button>
          <button type="button" className="order-secondary" onClick={leave}>Keep browsing</button>
        </form>}
      </m.div>
    </LazyMotion></MotionConfig>
  </dialog>;
}
