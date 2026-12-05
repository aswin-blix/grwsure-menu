"use client";
import { useEffect, useRef, useState } from "react";

const steps = [
  { id: "scan", name: "Scan", title: "The menu arrives before the waiter.",
    body: "One scan opens your menu on the guest's own phone: dishes, prices, photos and today's special. There is no app to install and no menu card to wait for.",
    points: ["Photos and prices", "Today's special on top", "English, Tamil, Malayalam, Hindi"] },
  { id: "order", name: "Order", title: "They order from the table. You see it at once.",
    body: "Guests add dishes and send the order themselves. It shows on your order screen with the table name, and their phone follows it from accepted to served. They pay at your counter as usual.",
    points: ["Order from the table", "Live status for the guest", "Pause orders with one tap"], note: "Ordering is part of Standard and Premium." },
  { id: "rate", name: "Rate", title: "Every dish has a story. Let guests add theirs.",
    body: "After the meal, guests rate what they ate and tell you what could be better. Happy guests get a button to share it on Google.",
    points: ["Ratings per dish", "Private feedback to you", "Google review button"], note: "Reviews are part of Standard and Premium." },
  { id: "thanks", name: "Return", title: "The meal ends. The connection doesn't.",
    body: "A WhatsApp thank-you keeps the visit warm, and guests who agree stay on your list for festival offers.",
    points: ["WhatsApp thank-you", "Opted-in guest list", "A reason to come back"], note: "WhatsApp messages are coming soon." },
] as const;
type StepId = typeof steps[number]["id"];

function Diet({ veg }: { veg?: boolean }) { return <i className={"diet" + (veg ? " veg" : "")} aria-hidden="true" />; }

/** A small, static copy of one guest screen, drawn in HTML so it stays sharp and weighs nothing. */
function Screen({ id }: { id: StepId }) {
  if (id === "scan") return <div className="mini mini-menu">
    <small>Table 5</small><b className="mini-title">Kaveri Kitchen</b>
    <div className="mini-chips"><span data-on>Biryani</span><span>Meals</span><span>Starters</span></div>
    {[["Chicken Biryani", "₹220", false], ["Veg Biryani", "₹160", true], ["Egg Biryani", "₹180", false]].map(([name, price, veg]) =>
      <div className="mini-dish" key={String(name)}><div><span><Diet veg={Boolean(veg)} />{name}</span><em>{price}</em></div><i className="mini-photo" /></div>)}
  </div>;
  if (id === "order") return <div className="mini mini-order">
    <small>Order 12, Table 5</small><b className="mini-title">Being prepared</b>
    <ol><li data-done>Order placed<span>2 dishes, ₹380</span></li><li data-done>Accepted<span>The restaurant has your order</span></li><li data-now>Served<span>Coming to your table</span></li></ol>
    <div className="mini-bar">You pay at the counter</div>
  </div>;
  if (id === "rate") return <div className="mini mini-rate">
    <small>Kaveri Kitchen</small><b className="mini-title">How was your meal?</b>
    {[["Chicken Biryani", 5], ["Veg Biryani", 4]].map(([name, stars]) =>
      <div className="mini-stars" key={String(name)}><span>{name}</span><em aria-label={`${stars} of 5 stars`}>{"★".repeat(Number(stars))}<i>{"★".repeat(5 - Number(stars))}</i></em></div>)}
    <div className="mini-note">The biryani was perfect. A little less spice next time.</div>
    <div className="mini-bar" data-solid>Send feedback</div>
  </div>;
  return <div className="mini mini-thanks">
    <small>WhatsApp</small><b className="mini-title">Kaveri Kitchen</b>
    <div className="mini-bubble">Thank you for visiting Kaveri Kitchen! We're glad you enjoyed the biryani. See you again soon.</div>
    <div className="mini-bubble" data-offer>This Pongal: a free sweet with every meals order.</div>
  </div>;
}

/**
 * The guest's visit in four steps. On phones each step carries its own screen. On wider
 * screens one phone stays in view and its screen changes with the step being read; GSAP
 * (loaded on demand, desktop only) ties that change to the scroll position.
 */
export default function Journey() {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const articles = useRef<(HTMLElement | null)[]>([]);

  // Without GSAP (phones, reduced motion, or before it loads) the step nearest the middle wins.
  useEffect(() => {
    const watch = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
    }, { rootMargin: "-45% 0px -45% 0px" });
    articles.current.forEach(article => article && watch.observe(article));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const wide = window.matchMedia("(min-width: 901px) and (prefers-reduced-motion: no-preference)");
    if (!wide.matches) return;
    let revert: (() => void) | undefined;
    let cancelled = false;
    // Fetch GSAP only when the section is near, so it never competes with the first paint.
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([{ gsap }, { ScrollTrigger }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);
        const context = gsap.context(() => {
          const screens = gsap.utils.toArray<HTMLElement>(".journey-phone .mini");
          gsap.set(screens.slice(1), { yPercent: 14, autoAlpha: 0 });
          element.dataset.scrub = "true";
          const timeline = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: ".journey-steps", start: "top 55%", end: "bottom 60%", scrub: 0.5 },
          });
          timeline.fromTo(".journey-rail i", { scaleY: 0.02 }, { scaleY: 1, duration: screens.length - 1 }, 0);
          screens.slice(1).forEach((screen, index) => {
            timeline.to(screens[index], { yPercent: -14, autoAlpha: 0, duration: 0.4 }, index + 0.3);
            timeline.to(screen, { yPercent: 0, autoAlpha: 1, duration: 0.4 }, index + 0.3);
          });
        }, element);
        revert = () => { context.revert(); delete element.dataset.scrub; };
      }).catch(() => { /* the step observer above still works */ });
    }, { rootMargin: "600px 0px" });
    near.observe(element);
    return () => { cancelled = true; near.disconnect(); revert?.(); };
  }, []);

  return <div className="journey" ref={root}>
    <div className="journey-visual" aria-hidden="true">
      <div className="journey-rail"><i /></div>
      <div className="phone journey-phone" data-active={steps[active].id}>
        <div className="phone-screen">{steps.map(step => <Screen id={step.id} key={step.id} />)}</div>
      </div>
    </div>
    <ol className="journey-steps">{steps.map((step, index) =>
      <li key={step.id} className="journey-step" data-index={index} data-current={active === index} ref={element => { articles.current[index] = element; }}>
        <p className="journey-count"><span>{index + 1}</span>{step.name}</p>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <ul>{step.points.map(point => <li key={point}>{point}</li>)}</ul>
        {"note" in step && <p className="journey-note">{step.note}</p>}
        <div className="phone journey-inline" aria-hidden="true"><div className="phone-screen"><Screen id={step.id} /></div></div>
      </li>)}
    </ol>
  </div>;
}
