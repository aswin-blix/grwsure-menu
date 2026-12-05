"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { assetPath } from "../../lib/assets";
import { specials } from "../../lib/demo-menu.mjs";
import { eventMenus } from "../../lib/event-menus.mjs";
import { demoLink, filterMenu, planFee, plans, pricingNote, thankYou } from "../../lib/content.mjs";
import DishImage from "../dish-image";
import EventMotif from "../event-motif";
import Journey from "./journey";
import QrStage from "./qr-stage";

const displays = [
  { id: "easel", type: "QR card on mini easel", name: "The table companion", description: "A small wooden easel with a branded QR card. A natural fit for café tables and family restaurants." },
  { id: "tent", type: "Table tent card", name: "Seen from both sides", description: "A freestanding folded card. Easy to place, easy to spot, easy to replace." },
  { id: "entrance", type: "Entrance A-frame", name: "Start at the door", description: "Introduce your digital menu before guests even take their seats." },
  { id: "counter", type: "Counter display frame", name: "Make waiting worth a look", description: "Show specials and your menu at the billing counter or waiting area." },
];
const questions = [
  ["Do guests need an app?", "No. A phone camera and browser are enough to open the QR menu."],
  ["Who changes our menu?", "You can edit dishes, prices and sold-out items yourself from your phone, or send changes to the GRWSURE team on WhatsApp. Every plan includes 10 changes by our team per month."],
  ["Does this take orders or payments?", "Guests on Standard and Premium can order from their table and follow the order's status, and your team accepts each order on its own screen. Guests pay at your counter as they do today. Online payments and billing software integrations are not included."],
  ["How do reviews and WhatsApp work?", "Standard and Premium include dish reviews and a Google review button. WhatsApp thank-you messages are coming soon. Guests choose whether to share their details and agree to messages. Marketing messages go only to guests who opted in."],
  ["Are the QR codes on this page live?", "Yes. The code at the top opens our working demo menu, and each festival menu below has its own code. Your restaurant gets its own codes during setup."],
  ["What should we send you?", "A photo of your menu, your table count, WhatsApp number and Google review link. Your logo and dish photos help if you have them."],
];
const categories = ["Biryani", "Meals", "Starters"];
type DemoOrder = { id: number; table: string; items: string; total: number; column: "new" | "preparing" | "served" };
const firstOrders: DemoOrder[] = [
  { id: 14, table: "Table 4", items: "1 × Chicken Biryani, 1 × Gobi 65", total: 350, column: "new" },
  { id: 13, table: "Table 9", items: "2 × South Indian Meals", total: 280, column: "new" },
  { id: 12, table: "Table 2", items: "1 × Mutton Chukka Biryani", total: 280, column: "preparing" },
  { id: 11, table: "Table 7", items: "3 × Veg Biryani", total: 480, column: "served" },
];
const columns = [["new", "New"], ["preparing", "Preparing"], ["served", "Served"]] as const;

/** A row of toggle buttons with one highlight that slides to the pressed button. */
function Tabs({ label, options, value, onChange, className = "" }: {
  label: string; options: { value: string; label: React.ReactNode; name?: string }[]; value: string; onChange: (value: string) => void; className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number; top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const button = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
      if (button) setPill({ left: button.offsetLeft, width: button.offsetWidth, top: button.offsetTop, height: button.offsetHeight });
    };
    measure();
    // Sizes change when the web font arrives or the row wraps.
    const observer = new ResizeObserver(measure);
    if (row.current) observer.observe(row.current);
    return () => observer.disconnect();
  }, [value]);
  return <div className={"tabs " + className} role="group" aria-label={label} ref={row}>
    {pill && <span className="tabs-pill" style={pill} aria-hidden="true" />}
    {options.map(option => <button type="button" key={option.value} aria-label={option.name} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

export default function Home({ qr }: { qr: { bits: string; size: number } }) {
  const [category, setCategory] = useState("Biryani");
  const [vegOnly, setVegOnly] = useState(false);
  const [rating, setRating] = useState(0);
  const [preview, setPreview] = useState(false);
  const [annual, setAnnual] = useState(false);
  const [display, setDisplay] = useState(displays[0].id);
  const [orders, setOrders] = useState(firstOrders);
  const [moved, setMoved] = useState(0);
  const dishes = filterMenu(category, vegOnly);
  const message = thankYou(rating);
  const shown = displays.find(item => item.id === display) ?? displays[0];
  const advance = (id: number) => {
    setMoved(id);
    setOrders(list => list.map(order => order.id !== id ? order : { ...order, column: order.column === "new" ? "preparing" : "served" }));
  };

  return <div className="home">
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="top"><nav className="wrap" aria-label="Main navigation">
      <a href="#" className="wordmark" aria-label="GRWSURE home">GRW<span>SURE</span></a>
      <div className="top-links"><a href="#how">How it works</a><a href="#displays">QR displays</a><a href="#pricing">Pricing</a></div>
      <a className="button small" href="#contact">Book a demo</a>
    </nav></header>

    <main id="main">
      <section className="hero">
        <div className="hero-copy">
          <h1><span><b>One little scan.</b></span><span><b>The whole menu.</b></span><span><b>Orders too.</b></span></h1>
          <p className="hero-lede">Guests scan the code on their table, browse your dishes and order from their phone. You see every order the moment it's placed.</p>
          <p className="hero-tamil" lang="ta">மெனு கார்டு வேண்டாம், போனிலேயே பாருங்க!</p>
          <div className="hero-actions"><a className="button" href="#contact">Book a free demo</a><a className="button ghost" href={assetPath("/demo/")}>Open the demo menu</a></div>
          <p className="hero-meta">For restaurants and hotels. No app to download.</p>
        </div>
        <QrStage bits={qr.bits} size={qr.size} href={assetPath("/demo/")} />
      </section>

      <section className="section wrap" id="how" aria-labelledby="how-heading">
        <div className="heading"><h2 id="how-heading">One guest, from the first scan to the next hello</h2><p>Follow a visit through the four moments your guests will notice.</p></div>
        <Journey />
      </section>

      <section className="section wrap try" id="demo" aria-labelledby="demo-heading">
        <div className="try-copy">
          <h2 id="demo-heading">Don't picture it. Try it.</h2>
          <p>Pick a category, rate the meal and preview the thank-you. This is the menu your guests would hold.</p>
          <p className="fine">A sample only. Dishes, prices and ratings are examples. Nothing is ordered, saved or sent.</p>
          <a className="button ghost" href={assetPath("/demo/")}>Open the full demo menu</a>
        </div>
        <div className="demo-window">
          <div className="demo-top"><span className="monogram" aria-hidden="true">K</span><div><strong>Kaveri Kitchen</strong><small>Table 5, sample menu</small></div><span className="demo-tag">Demo</span></div>
          <div className="special-banner"><span>Today's special</span><strong>{specials[0]?.name || "Discover our menu"}</strong><small>{specials[0] ? "Only today, ₹" + specials[0].price : "Sample menu"}</small></div>
          <div className="menu-controls">
            <Tabs label="Menu categories" options={categories.map(value => ({ value, label: value }))} value={category} onChange={setCategory} />
            <label className="veg-toggle"><input type="checkbox" checked={vegOnly} onChange={event => setVegOnly(event.target.checked)} /> Veg only</label>
          </div>
          <div className="dish-list" aria-live="polite" key={category + vegOnly}>
            {dishes.map(dish => <div className="dish" key={dish.id}>
              <div className={"dish-art" + (dish.veg ? " veg" : "")}><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name} /></div>
              <div className="dish-content"><h4><i className={"diet" + (dish.veg ? " veg" : "")} role="img" aria-label={dish.veg ? "Vegetarian" : "Non-vegetarian"} />{dish.name}</h4><p>{dish.detail}</p><small>★ {dish.rating} sample rating</small></div>
              <strong className="dish-price">₹{dish.price}</strong>
            </div>)}
            {dishes.length === 0 && <p className="dish-empty">No vegetarian dishes in this sample category.</p>}
          </div>
          <div className="demo-review">
            <div><strong>How was your meal?</strong><small>Choose a sample rating.</small></div>
            <div className="rating-stars" role="group" aria-label="Rate the sample meal">{[1, 2, 3, 4, 5].map(value =>
              <button type="button" key={value} className={value <= rating ? "selected" : ""} aria-pressed={value === rating} aria-label={`${value} ${value === 1 ? "star" : "stars"}`} onClick={() => { setRating(value); setPreview(false); }}>★</button>)}</div>
          </div>
          <button className="button full" type="button" onClick={() => setPreview(true)}>Preview the thank-you</button>
          {preview && <div className="thankyou-preview" role="status">
            <span>{message ? "WhatsApp message preview" : "One small step first"}</span>
            <p>{message ?? "Choose a star rating above to preview the thank-you message."}</p>
            {message && <small>Preview only. No message was sent.</small>}
          </div>}
        </div>
      </section>

      <section className="counter" id="owners" aria-labelledby="owners-heading"><div className="wrap">
        <div className="heading on-dark"><h2 id="owners-heading">Meanwhile, behind the counter</h2><p>Your team keeps serving. The order screen keeps up. Try accepting an order.</p></div>
        <div className="board" aria-label="Sample order screen">
          <div className="board-top"><strong>Orders</strong><span className="board-live">Taking orders</span></div>
          <div className="board-columns">{columns.map(([key, name]) => {
            const mine = orders.filter(order => order.column === key);
            return <div className="board-column" key={key}>
              <h3>{name}<span>{mine.length}</span></h3>
              {mine.map(order => <article className={"board-order" + (key === "new" ? " is-new" : "") + (order.id === moved ? " is-moved" : "")} key={order.id}>
                <header><strong>#{order.id} {order.table}</strong><span>₹{order.total}</span></header>
                <p>{order.items}</p>
                {key !== "served" && <button type="button" className="button small" onClick={() => advance(order.id)}>{key === "new" ? "Accept" : "Served"}<span className="sr-only"> order {order.id}</span></button>}
              </article>)}
            </div>;
          })}</div>
          {orders.every(order => order.column === "served") && <button type="button" className="button small ghost-dark" onClick={() => { setOrders(firstOrders); setMoved(0); }}>Start the sample again</button>}
        </div>
        <div className="benefits">
          <div><h3>New price? Change it in a minute.</h3><p>Edit a dish from your phone, or message our team on WhatsApp. Nothing is reprinted.</p></div>
          <div><h3>Sold out? Say so with one tap.</h3><p>Mark a dish sold out and guests see it at once, before they set their heart on it.</p></div>
          <div><h3>Know what guests love.</h3><p>Dish ratings show your favourites. Premium adds a monthly report on top dishes.</p></div>
        </div>
      </div></section>

      <section className="section wrap" id="event-menus" aria-labelledby="event-heading">
        <div className="heading"><h2 id="event-heading">A menu for every celebration</h2><p>Christmas, Diwali or a weekend special: each occasion gets its own menu, its own look and its own QR code.</p></div>
        <div className="event-card-grid">{eventMenus.map(menu => <article className={`event-qr-card event-card-${menu.theme}`} key={menu.slug}>
          <div className="event-card-cover"><EventMotif theme={menu.theme} /><h3>{menu.title}</h3><p>{menu.subtitle}</p></div>
          <div className="event-card-body">
            <a href={assetPath(`/menus/${menu.slug}/`)} aria-label={`Open ${menu.title} menu`}><img src={assetPath(`/images/${menu.slug}-qr.svg`)} alt={`Scan to open the ${menu.title} demo menu`} width="220" height="220" loading="lazy" /></a>
            <a className="button" href={assetPath(`/menus/${menu.slug}/`)}>Explore {menu.title}</a>
            <a className="link" href={assetPath(`/images/${menu.slug}-qr.png`)} download={`${menu.slug}-qr.png`}>Download the QR code</a>
          </div>
        </article>)}</div>
      </section>

      <section className="displays" id="displays" aria-labelledby="displays-heading"><div className="wrap">
        <div className="heading"><h2 id="displays-heading">Small displays, a clear invitation</h2><p>From the entrance to the table, make your menu easy to find. These display designs come from our catalog.</p></div>
        <div className="display-showcase">
          <div className="display-image"><img key={shown.id} src={assetPath(`/images/${shown.id}.webp`)} alt={shown.type + " design from the catalog"} width="925" height="845" loading="lazy" /></div>
          <div className="display-copy">
            <Tabs className="tabs-wrap" label="Display options" options={displays.map(item => ({ value: item.id, label: item.type }))} value={display} onChange={setDisplay} />
            <h3>{shown.name}</h3><p>{shown.description}</p>
            <p className="fine">Classic green, colourful, dark bold or vintage. Materials and display style are agreed during setup, and other formats are available on request.</p>
          </div>
        </div>
      </div></section>

      <section className="section wrap" id="pricing" aria-labelledby="pricing-heading">
        <div className="heading centered"><h2 id="pricing-heading">One setup, your choice of plan</h2><p>Start with a digital menu. Add ordering, feedback and guest follow-up when you're ready.</p>
          <p className="pricing-placeholder">{pricingNote}</p>
          <Tabs label="Billing period" className="billing" value={annual ? "year" : "month"} onChange={value => setAnnual(value === "year")}
            options={[{ value: "month", label: "Monthly" }, { value: "year", label: <>Yearly <small>2 months free</small></>, name: "Yearly, 2 months free" }]} />
        </div>
        <div className="setup-bar"><div><strong>One-time setup</strong><p>Menu design and entry, your QR link, and table QR stickers or stands for up to 10 tables.</p></div><b>₹4,999</b></div>
        <div className="plans">{plans.map(plan => <article className={"plan" + (plan.name === "Standard" ? " featured" : "")} key={plan.name}>
          {plan.name === "Standard" && <span className="popular">Most popular</span>}
          <h3>{plan.name}</h3><p>{plan.description}</p>
          <div className="plan-price" aria-live="polite">₹{planFee(plan.monthly, annual).toLocaleString("en-IN")}<span>/{annual ? "year" : "month"}</span></div>
          <small>{annual ? "Pay for 10 months, get 12" : "Monthly plan fee"}</small>
          <ul>{plan.features.map(feature => <li key={feature}>{feature}{plan.soon.includes(feature) && <span className="soon-badge">Coming soon</span>}</li>)}
            {plan.excluded.map(feature => <li className="excluded" key={feature}>{feature} <span className="sr-only">(not included)</span></li>)}</ul>
          <a className={"button" + (plan.name === "Standard" ? "" : " ghost")} href={demoLink(plan.name + " QR Menu plan")}>Let's talk {plan.name}</a>
        </article>)}</div>
        <div className="pricing-notes">
          <div><strong>First month free</strong><p>Try it with real guests before paying monthly. Setup is charged separately.</p></div>
          <div><strong>Extra tables?</strong><p>More than 10 tables: additional QR stands are quoted separately.</p></div>
          <div><strong>Clear allowances</strong><p>WhatsApp thank-you and festival messages are coming soon, with monthly limits. All prices exclude GST.</p></div>
        </div>
      </section>

      <section className="section wrap faq" id="faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">A few good questions</h2>
        <div className="faq-list">{questions.map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true" /></summary><p>{answer}</p></details>)}</div>
      </section>

      <section className="contact" id="contact" aria-labelledby="contact-heading"><div className="wrap">
        <div className="contact-lead"><h2 id="contact-heading">Let's bring your menu to life</h2><p>Book a free demo at your restaurant. We'll show your own menu on a phone.</p><a className="button saffron" href={demoLink()}>Book your free demo</a></div>
        <ol className="onboarding">{[["Share your menu", "A photo of your current menu is enough to begin."], ["Tell us your details", "Table count, WhatsApp number and Google review link."], ["We take it from here", "Menu design, QR displays and staff training before you go live."]].map(([title, body], index) =>
          <li key={title}><span>{index + 1}</span><h3>{title}</h3><p>{body}</p></li>)}</ol>
        <div className="contact-links"><a href="tel:+916380111799">+91 6380 111799</a><a href="mailto:ho@grwsureinfotech.in">ho@grwsureinfotech.in</a><a href="https://www.grwsureinfotech.in">grwsureinfotech.in</a></div>
      </div></section>
    </main>
    <footer className="foot wrap"><span>Grwsure Education and Consulting Private Limited</span><a href="#">Back to top</a></footer>
  </div>;
}
