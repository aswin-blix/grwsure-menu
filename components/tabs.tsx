"use client";
import { useLayoutEffect, useRef, useState } from "react";

export type TabOption = { value: string; label: React.ReactNode; name?: string; lang?: string };

/**
 * A row of toggle buttons with one highlight that slides to the pressed button. When the
 * row is wider than the screen it scrolls sideways and keeps the pressed button in view.
 */
export default function Tabs({ label, options, value, onChange, className = "" }: {
  label: string; options: TabOption[]; value: string; onChange: (value: string) => void; className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number; top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const button = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
      if (button) setPill({ left: button.offsetLeft, width: button.offsetWidth, top: button.offsetTop, height: button.offsetHeight });
    };
    measure();
    // Sizes change when the web font arrives, the row wraps or the labels are translated.
    const observer = new ResizeObserver(measure);
    if (row.current) { observer.observe(row.current); for (const child of row.current.children) observer.observe(child); }
    return () => observer.disconnect();
  }, [value, options.length]);
  const choose = (next: string, button: HTMLElement) => {
    onChange(next);
    const scroller = row.current;
    if (scroller && scroller.scrollWidth > scroller.clientWidth) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollTo({ left: button.offsetLeft - (scroller.clientWidth - button.offsetWidth) / 2, behavior: calm ? "instant" : "smooth" });
    }
  };
  return <div className={"tabs " + className} role="group" aria-label={label} ref={row}>
    {pill && <span className="tabs-pill" style={pill} aria-hidden="true" />}
    {options.map(option => <button type="button" key={option.value} lang={option.lang} aria-label={option.name} aria-pressed={option.value === value}
      onClick={event => choose(option.value, event.currentTarget)}>{option.label}</button>)}
  </div>;
}
