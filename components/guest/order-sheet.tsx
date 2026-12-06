"use client";
import { domMax, LazyMotion, m, MotionConfig, useDragControls } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatPrice, normalisePhone } from "../../lib/guest-menu.mjs";
import { basketLines, basketTotal, offerTerms, previewDiscount, toOrderItems, type CouponOffer } from "../../lib/order.mjs";
import { changeMyOrder, checkCoupon, getOrderOffers, placeOrder, sendPhoneCode, verifyPhoneCode, type OrderOffers } from "../../lib/order-action";
import { rememberOrder, Stepper, useOrder } from "./order";

/**
 * The order sheet: the basket, an optional name and note, and Place order (or Update order,
 * while the guest is changing an order they placed). It rises from the
 * bottom of the screen and can be dragged down by its handle to close. A native <dialog>
 * keeps focus inside it and closes on Escape.
 */
export default function OrderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const order = useOrder();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useDragControls();
  const [leaving, setLeaving] = useState(false);
  const editing = order.editing;
  const [name, setName] = useState(editing?.name ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState("");
  const [demoDone, setDemoDone] = useState(false);
  const [pending, startTransition] = useTransition();
  // Offers: loaded when the sheet first mounts (after the first Add), so the menu stays light.
  const [offers, setOffers] = useState<OrderOffers | null>(null);
  const [phone, setPhone] = useState("");
  // A number checked by a code sent by text: the token, and which number it is for.
  const [checked, setChecked] = useState<{ phone: string; token: string } | null>(null);
  const [joinList, setJoinList] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<CouponOffer | null>(null);
  const [couponError, setCouponError] = useState("");
  const [checking, startChecking] = useTransition();
  // How many at the table: asked on a bill's first order, so staff can seat and serve well.
  const [guests, setGuests] = useState<number | null>(null);
  const [moreGuests, setMoreGuests] = useState(false);
  const askGuests = !editing && !order.party;
  useEffect(() => {
    if (editing) return;
    let live = true;
    getOrderOffers(order.outlet).then(found => { if (live) setOffers(found); }).catch(() => { /* offers are optional */ });
    return () => { live = false; };
  }, [editing, order.outlet]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) { setError(""); setLeaving(false); element.showModal(); }
    if (!open && element.open) element.close();
  }, [open]);

  const lines = basketLines(order.basket, order.dishes);
  const subtotal = basketTotal(lines);
  const hasPhone = normalisePhone(phone) !== null;
  const phoneChecked = checked !== null && checked.phone === normalisePhone(phone);
  const discount = editing ? null : previewDiscount({ welcome: offers?.welcome ?? null, coupon, hasPhone, subtotal });
  const total = subtotal - (discount?.amount ?? 0);
  const askPhone = Boolean(offers?.welcome || coupon?.needs_phone);
  // Dishes of the placed order that can't be sent again: deleted, sold out or off the menu.
  const leftOut = editing ? editing.missing + Object.keys(order.basket).length - lines.length : 0;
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
      if (editing) {
        try {
          const result = await changeMyOrder(editing.token, { items: toOrderItems(lines), name, note });
          if (!result.ok) {
            // Accepted or cancelled meanwhile: nothing more to change here, so say so and stop.
            setError(result.order && !result.order.can_change ? `${result.error} Tap "Stop changing" to see your order.` : result.error);
            return;
          }
          order.stopEditing();
          dialog.current?.close();
          onClose();
          router.push(`/order/${editing.token}/`);
        } catch {
          setError("We couldn't send your changes. Please check your connection and try again.");
        }
        return;
      }
      try {
        const result = await placeOrder({
          outlet: order.outlet, menu: order.menu, table: order.table, items: toOrderItems(lines), name, note,
          phone: phone.trim(), coupon: coupon?.code ?? "", offers: hasPhone && joinList,
          phoneToken: phoneChecked ? checked!.token : null,
          party: order.party?.token ?? null, guests: askGuests ? guests : null,
        });
        if (!result.ok) { setError(result.error); return; }
        order.clear();
        setNote(""); setPhone(""); setChecked(null); setJoinList(false); setCoupon(null); setCode(""); setCouponOpen(false); setGuests(null); setMoreGuests(false);
        if (result.demo) { setDemoDone(true); return; }
        order.keepParty(result.party);
        rememberOrder({ token: result.token, number: result.number, outlet: order.outlet, at: Date.now() });
        dialog.current?.close();
        onClose();
        router.push(`/order/${result.token}/`);
      } catch {
        setError("We couldn't send your order. Please check your connection and try again.");
      }
    });
  }

  function applyCoupon() {
    setCouponError("");
    startChecking(async () => {
      try {
        const result = await checkCoupon(order.outlet, code);
        if (result.ok) { setCoupon(result.coupon); setCouponOpen(false); }
        else setCouponError(result.error);
      } catch { setCouponError("We couldn't check the code. Please check your connection."); }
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
            <h2 id="order-sheet-title">{editing ? `Change order ${editing.number}` : "Your order"}</h2>
            <button type="button" className="order-close" onClick={leave} aria-label="Close">×</button>
          </div>
          {leftOut > 0 && <p className="order-left-out" role="status">
            {leftOut === 1 ? "One dish from your order is" : `${leftOut} dishes from your order are`} no longer available and {leftOut === 1 ? "was" : "were"} left out.
          </p>}
          {lines.length === 0 ? <p>{editing ? "Your order is empty. To cancel it instead, tap \"Stop changing\" and then Cancel order." : "Your order is empty."}</p> : <ul className="order-lines">
            {lines.map(line => {
              const label = line.option ? `${line.name} (${line.option})` : line.name;
              return <li key={line.key}>
                <span className="order-line-name">{label}<small>{price(line.price)} each</small></span>
                <Stepper name={label} quantity={line.quantity} onChange={n => order.change(line.key, n)} />
                <strong className="order-line-total">{price(line.lineTotal)}</strong>
              </li>;
            })}
          </ul>}
          {offers && <div className="order-offers">
            {offers.welcome && <p className="order-offer-banner"><strong>{offers.welcome.name}:</strong> {offerTerms(offers.welcome, price)} on your first order here. Add your mobile number below{offers.verifyByText ? " and confirm it with a code by text, or staff confirm it when you pay" : "; staff confirm it when you pay"}.</p>}
            {offers.coupons && (coupon
              ? <p className="order-coupon-applied"><span><strong>{coupon.code}</strong> · {coupon.name}: {offerTerms(coupon, price)}{coupon.needs_phone && ", with your mobile number"}</span>
                  <button type="button" className="order-link" onClick={() => setCoupon(null)}>Remove</button></p>
              : couponOpen
                ? <div className="order-coupon">
                    <label className="feedback-field">Coupon code
                      <span className="order-coupon-row">
                        <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } }} />
                        <button type="button" className="order-outline" onClick={applyCoupon} disabled={checking || code.trim().length < 3}>{checking ? "…" : "Apply"}</button>
                      </span>
                    </label>
                    {couponError && <p className="feedback-error" role="alert">{couponError}</p>}
                  </div>
                : <button type="button" className="order-link" onClick={() => setCouponOpen(true)}>Have a coupon code?</button>)}
            {askPhone && <label className="feedback-field">Mobile number <span>Optional{offers.welcome ? ", for the offer" : ""}. {offers.verifyByText ? "Confirm it with a code by text, or staff confirm it at the counter" : "Staff confirm it at the counter"}; it's removed from your order after 30 days.</span>
              <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="98765 43210" maxLength={20} />
            </label>}
            {askPhone && hasPhone && offers.verifyByText && <PhoneCode outlet={order.outlet} phone={phone} checked={phoneChecked}
              onChecked={token => setChecked({ phone: normalisePhone(phone)!, token })} />}
            {askPhone && hasPhone && offers.guestList && <label className="feedback-consent">
              <input type="checkbox" checked={joinList} onChange={e => setJoinList(e.target.checked)} /> <span>{offers.consent} <em>(Optional. You get the discount either way.)</em></span>
            </label>}
          </div>}
          {discount && <>
            <p className="order-subtotal"><span>Subtotal</span><span>{price(subtotal)}</span></p>
            <p className="order-discount"><span>{discount.label}{discount.pending && <small>{phoneChecked ? "Number confirmed by text" : "Staff confirm your number when you pay"}</small>}</span><strong>− {price(discount.amount)}</strong></p>
          </>}
          {editing && <p className="order-pay-note">Any discount on this order is worked out again for the new dishes.</p>}
          <p className="order-total"><span>Total</span><strong>{price(total)}</strong></p>
          {askGuests && <fieldset className="order-guests">
            <legend>How many of you? <span>Optional, so staff can seat and serve you</span></legend>
            <div className="order-guest-choices">
              {[1, 2, 3, 4, 5, 6].map(n => <button key={n} type="button" aria-pressed={!moreGuests && guests === n}
                onClick={() => { setMoreGuests(false); setGuests(guests === n && !moreGuests ? null : n); }}>{n}</button>)}
              <button type="button" aria-pressed={moreGuests} onClick={() => { setMoreGuests(!moreGuests); setGuests(moreGuests ? null : 7); }}>7+</button>
            </div>
            {moreGuests && <label className="feedback-field">Number of guests
              <input type="number" inputMode="numeric" min={1} max={50} value={guests ?? ""} onChange={e => setGuests(e.target.value ? Number(e.target.value) : null)} />
            </label>}
          </fieldset>}
          {!editing && order.invite && <p className="order-pay-note">Added to {order.invite.host ? `${order.invite.host}'s` : "your friend's"} bill. <button type="button" className="order-link" onClick={order.leaveParty}>Use my own bill</button></p>}
          <label className="feedback-field">Your name <span>Optional, so the staff can call you</span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="given-name" />
          </label>
          <label className="feedback-field">Anything the kitchen should know? <span>Optional, for example: less spicy, no onion</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} rows={2} />
          </label>
          <p className="order-pay-note">{editing
            ? "Your changes replace the order you sent. You can change it until the restaurant accepts it."
            : "You pay at the counter. You'll see when the restaurant accepts your order."}</p>
          {error && <p className="feedback-error" role="alert">{error}</p>}
          <button type="submit" className="order-primary" disabled={pending || lines.length === 0}>
            {pending ? "Sending…" : `${editing ? "Update order" : "Place order"} · ${price(total)}`}
          </button>
          <button type="button" className="order-secondary" onClick={leave}>{editing ? "Keep changing" : "Keep browsing"}</button>
        </form>}
      </m.div>
    </LazyMotion></MotionConfig>
  </dialog>;
}

/** Confirm the number with a 6-digit code by text message, so the discount needs no counter check. */
function PhoneCode({ outlet, phone, checked, onChecked }: { outlet: string; phone: string; checked: boolean; onChecked: (token: string) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, start] = useTransition();
  const number = normalisePhone(phone);
  if (checked) return <p className="order-phone-checked" role="status">Number confirmed. Your discount applies without a check at the counter.</p>;
  const sent = sentTo !== null && sentTo === number;
  const send = () => start(async () => {
    setMessage("");
    try {
      const result = await sendPhoneCode(outlet, phone);
      if (!result.ok) { setMessage(result.error); return; }
      setSentTo(number); setCode("");
    } catch { setMessage("We couldn't send a code. Please check your connection and try again."); }
  });
  const confirm = () => start(async () => {
    setMessage("");
    try {
      const result = await verifyPhoneCode(outlet, phone, code);
      if (!result.ok) { setMessage(result.error); return; }
      onChecked(result.token);
    } catch { setMessage("We couldn't check the code. Please check your connection and try again."); }
  });
  return <div className="order-phone-code">
    {!sent ? <button type="button" className="order-outline" onClick={send} disabled={busy}>{busy ? "Sending…" : "Confirm by text message"}</button> : <>
      <label className="feedback-field">Code from the text message <span>Sent to {phone.trim()}. It expires in 10 minutes.</span>
        <span className="order-coupon-row">
          <input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={6}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); confirm(); } }} />
          <button type="button" className="order-outline" onClick={confirm} disabled={busy || code.length !== 6}>{busy ? "…" : "Confirm"}</button>
        </span>
      </label>
      <button type="button" className="order-link" onClick={send} disabled={busy}>Send a new code</button>
    </>}
    {message && <p className="feedback-error" role="alert">{message}</p>}
  </div>;
}
